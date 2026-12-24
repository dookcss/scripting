import { CookieJar } from "./cookie"
import { QualityKey, SongItem, coverUrl, fetchLyric, fetchPlayUrl, invalidatePlayUrlCache, qualitySpec } from "./api"
import { activateAudioSession, invalidateAudioSession } from "./audio"
import { Runtime } from "./runtime"
import { acquireRemoteImage } from "./image"
import { PlayerSource } from "./player-source"
import { PlaybackTrace } from "./playback-log"
import { isLoginExpiredError } from "./music-rpc"
import {
  ensureDislikeLoaded,
  hasDislikeSnapshot,
  isDislikeInCooldown,
  isDisliked,
  subscribeDislike,
  subscribeDislikeMutation,
} from "./dislike"
import {
  type NextSongReason,
  type PlayQueueOptions,
  type PlaybackMode,
  findNextPlayableIndex,
  findPreviousPlayableIndex,
  hasPlayableNext,
  hasPlayablePrevious,
  pickInitialQueueIndex,
} from "./queue-navigation"
import {
  DEFAULT_QUALITY,
  DEFAULT_VOLUME,
  LOGIN_EXPIRED_PROMPT,
  MAX_CONSECUTIVE_FAILURES,
  STORAGE_KEY_LAST_SONG,
  STORAGE_KEY_PLAYBACK_MODE,
  STORAGE_KEY_QUALITY,
  STORAGE_KEY_VOLUME,
} from "./config"
import { createLogger } from "./logger"

const log = createLogger("player")

const SEEK_SETTLE_TOLERANCE_SECONDS = 1.5
const SEEK_HOLD_MAX_MS = 2_500

const VOLUME_EPSILON = 1e-5

const DISLIKE_WAIT_TIMEOUT_MS = 1_500

export interface PlaybackState {
  currentSong: SongItem | null
  isPlaying: boolean
  isBuffering: boolean
  statusText: string
  error: string | null

  hasPrevious: boolean
  hasNext: boolean

  actualQuality: QualityKey | null

  qualityDegraded: boolean

  qualityNote: string
}

export interface PlaybackProgress {
  currentTime: number
  duration: number
}

export type { PlayQueueOptions, PlaybackMode }

const PLAYBACK_MODES: PlaybackMode[] = ["sequence", "repeatAll", "shuffle", "repeatOne"]

export function nextPlaybackMode(mode: PlaybackMode): PlaybackMode {
  const at = PLAYBACK_MODES.indexOf(mode)
  return PLAYBACK_MODES[(at + 1) % PLAYBACK_MODES.length]
}

export function readPlaybackMode(): PlaybackMode {
  const raw = Storage.get<string>(STORAGE_KEY_PLAYBACK_MODE)
  return PLAYBACK_MODES.includes(raw as PlaybackMode) ? (raw as PlaybackMode) : "sequence"
}

type Listener = (state: PlaybackState) => void

export function readQuality(): QualityKey {
  const raw = Storage.get<string>(STORAGE_KEY_QUALITY)
  if (!raw) return DEFAULT_QUALITY as QualityKey

  try {
    return qualitySpec(raw as QualityKey).key
  } catch (_) {
    return DEFAULT_QUALITY as QualityKey
  }
}

export function saveQuality(key: QualityKey): void {
  Storage.set(STORAGE_KEY_QUALITY, key)
  log.info(`音质已设为 ${key}`)
}

export function normalizeVolume(value: unknown, fallback = DEFAULT_VOLUME): number {
  if (typeof value !== "number" || !Number.isFinite(value)) return fallback
  const clamped = Math.max(0, Math.min(1, value))
  const rounded = Math.round(clamped * 10_000) / 10_000
  return rounded === 0 ? 0 : rounded
}

function readStoredVolume(): number | null {
  try {
    const raw = Storage.get<number>(STORAGE_KEY_VOLUME)
    if (typeof raw !== "number" || !Number.isFinite(raw)) return null
    return normalizeVolume(raw)
  } catch (error) {
    log.warn(`读取音量偏好失败，已回退默认值：${String(error)}`)
    return null
  }
}

export function readVolume(): number {
  return readStoredVolume() ?? DEFAULT_VOLUME
}

function writeStoredVolume(volume: number): boolean {
  try {
    return Storage.set(STORAGE_KEY_VOLUME, volume)
  } catch (error) {
    log.warn(`保存音量偏好失败 value=${volume}：${String(error)}`)
    return false
  }
}

class MusicPlayerManager {
  private static instance: MusicPlayerManager | null = null
  private source: PlayerSource | null = null
  private get player(): AVPlayer | null {
    return this.source?.player ?? null
  }

  private wantsPlayback = false

  private audioReady = false

  private lastStoredVolume: number | null = readStoredVolume()

  private volume = this.lastStoredVolume ?? DEFAULT_VOLUME
  private listeners = new Set<Listener>()
  private modeListeners = new Set<(mode: PlaybackMode) => void>()
  private volumeListeners = new Set<(volume: number) => void>()

  private trace: PlaybackTrace | null = null
  private playToken = 0

  private navToken = 0
  private interruptionBound = false
  private audioInterrupted = false
  private unsubscribeLease: (() => void) | null = null

  private failedForToken = -1

  private consecutiveFailures = 0
  private prefetchedForToken = -1
  private prefetchTimer: ReturnType<typeof setTimeout> | null = null
  private lastPrefetchKey = ""

  private pendingSeek: {
    source: PlayerSource | null
    target: number
    preSeekTime: number
    startedAt: number
  } | null = null

  private queue: SongItem[] = []
  private queueIndex = -1

  private shuffleHistory: number[] = []

  private mode: PlaybackMode = readPlaybackMode()

  private state: PlaybackState = {
    currentSong: null,
    isPlaying: false,
    isBuffering: false,
    statusText: "未播放",
    error: null,
    hasPrevious: false,
    hasNext: false,
    actualQuality: null,
    qualityDegraded: false,
    qualityNote: "",
  }

  private constructor() {
    subscribeDislike(() => {
      this.syncLoopCount()
      this.notifyQueueFlags()
    })
    subscribeDislikeMutation((songId, disliked) => {
      if (disliked) {
        this.handleSongDisliked(songId)
      } else {
        this.syncLoopCount()
        this.notifyQueueFlags()
      }
    })
  }

  private syncLoopCount(): void {
    if (!this.player) return
    try {
      this.player.numberOfLoops = this.loopCount()
    } catch (error) {
      log.warn(`同步循环次数失败：${String(error)}`)
    }
  }

  static shared(): MusicPlayerManager {
    if (!MusicPlayerManager.instance) {
      MusicPlayerManager.instance = new MusicPlayerManager()
    }
    return MusicPlayerManager.instance
  }

  restoreLastSong(): SongItem | null {
    const raw = Storage.get<string>(STORAGE_KEY_LAST_SONG)
    if (!raw) return null

    let song: SongItem | null = null
    try {
      const parsed = JSON.parse(raw) as SongItem
      if (parsed?.mid && parsed?.name) song = parsed
    } catch (error) {
      log.warn(`上次播放记录解析失败：${String(error)}`)
    }

    if (!song) {
      Storage.remove(STORAGE_KEY_LAST_SONG)
      return null
    }

    if (this.state.currentSong) return this.state.currentSong

    this.notify({ currentSong: song, statusText: "上次播放" })
    return song
  }

  getState(): PlaybackState {
    return { ...this.state, currentSong: this.state.currentSong ? { ...this.state.currentSong } : null }
  }

  get isSourceLoaded(): boolean {
    return this.source?.loaded === true
  }

  getMode(): PlaybackMode {
    return this.mode
  }

  subscribeMode(listener: (mode: PlaybackMode) => void): () => void {
    this.modeListeners.add(listener)
    listener(this.mode)
    return () => {
      this.modeListeners.delete(listener)
    }
  }

  cycleMode(): PlaybackMode {
    this.setMode(nextPlaybackMode(this.mode))
    return this.mode
  }

  setMode(mode: PlaybackMode): void {
    if (this.mode === mode) return
    this.mode = mode

    this.shuffleHistory = []
    try {
      Storage.set(STORAGE_KEY_PLAYBACK_MODE, mode)
    } catch (error) {
      log.warn(`保存播放模式失败：${String(error)}`)
    }

    if (this.player) {
      try {
        this.player.numberOfLoops = this.loopCount()
      } catch (error) {
        log.warn(`切换循环次数失败：${String(error)}`)
      }
    }

    log.info(`播放模式已设为 ${mode}`)
    for (const listener of this.modeListeners) {
      try {
        listener(mode)
      } catch (error) {
        log.warn(`播放模式回调异常：${String(error)}`)
      }
    }
    this.notifyQueueFlags()
  }

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener)
    try { listener(this.getState()) } catch (error) { log.warn(`播放状态回调异常：${String(error)}`) }
    return () => {
      this.listeners.delete(listener)
    }
  }

  private stateEquals(next: PlaybackState): boolean {
    const prev = this.state
    return (
      prev.currentSong?.mid === next.currentSong?.mid &&
      prev.currentSong?.name === next.currentSong?.name &&
      prev.currentSong?.singer === next.currentSong?.singer &&
      prev.currentSong?.albumMid === next.currentSong?.albumMid &&
      prev.isPlaying === next.isPlaying &&
      prev.isBuffering === next.isBuffering &&
      prev.statusText === next.statusText &&
      prev.error === next.error &&
      prev.hasPrevious === next.hasPrevious &&
      prev.hasNext === next.hasNext &&
      prev.actualQuality === next.actualQuality &&
      prev.qualityDegraded === next.qualityDegraded &&
      prev.qualityNote === next.qualityNote
    )
  }

  private notify(patch: Partial<PlaybackState>) {
    const next: PlaybackState = { ...this.state, ...patch }
    if (this.stateEquals(next)) return
    this.state = next
    if (!this.listeners.size) return
    const snapshot = this.getState()
    for (const listener of this.listeners) {
      try { listener(snapshot) } catch (error) { log.warn(`播放状态回调异常：${String(error)}`) }
    }
  }

  private notifyQueueFlags(extra: Partial<PlaybackState> = {}) {
    this.notify({
      ...extra,
      hasPrevious: this.hasPreviousIndex(),
      hasNext: this.hasNextIndex(),
    })
  }

  private hasPreviousIndex(): boolean {
    return hasPlayablePrevious(
      this.queue,
      this.queueIndex,
      this.mode,
      this.shuffleHistory,
      song => isDisliked(song.songId),
    )
  }

  private hasNextIndex(): boolean {
    return hasPlayableNext(
      this.queue,
      this.queueIndex,
      this.mode,
      song => isDisliked(song.songId),
    )
  }

  private pushShuffleHistory(index: number): void {
    if (index < 0) return
    this.shuffleHistory.push(index)

    if (this.shuffleHistory.length > 100) this.shuffleHistory.shift()
  }

  private needsDislikeSync(): boolean {
    return !hasDislikeSnapshot() && !isDislikeInCooldown() && CookieJar.load().hasLogin()
  }

  private async waitForDislikeReady(timeoutMs = DISLIKE_WAIT_TIMEOUT_MS): Promise<void> {
    if (!this.needsDislikeSync()) return
    let timer: ReturnType<typeof setTimeout> | null = null
    try {
      await Promise.race([
        ensureDislikeLoaded().catch(() => {}),
        new Promise<void>(resolve => {
          timer = setTimeout(resolve, timeoutMs)
        }),
      ])
    } finally {
      if (timer !== null) {
        clearTimeout(timer)
        timer = null
      }
    }
  }

  getProgress(): PlaybackProgress {
    if (!this.player) {
      this.pendingSeek = null
      return { currentTime: 0, duration: 0 }
    }
    const duration = Number(this.player.duration) || 0
    const rawTime = Number(this.player.currentTime) || 0
    const clampedRaw = Math.max(0, duration > 0 ? Math.min(rawTime, duration) : rawTime)

    const pending = this.pendingSeek
    if (pending) {
      if (pending.source !== this.source) {
        this.pendingSeek = null
        return { currentTime: clampedRaw, duration }
      }
      const elapsed = Date.now() - pending.startedAt
      const clampedTarget = Math.max(0, duration > 0 ? Math.min(pending.target, duration) : pending.target)

      const isPaused = !this.wantsPlayback && !this.state.isPlaying
      const nearTarget = Math.abs(clampedRaw - clampedTarget) <= SEEK_SETTLE_TOLERANCE_SECONDS
      const farFromPreSeek = Math.abs(clampedTarget - pending.preSeekTime) > SEEK_SETTLE_TOLERANCE_SECONDS
      const smallSeekReached = !farFromPreSeek && (
        elapsed >= (isPaused ? 220 : 350) ||
        (clampedTarget >= pending.preSeekTime
          ? clampedRaw >= clampedTarget - 0.1
          : clampedRaw <= clampedTarget + 0.1)
      )

      const wrappedNearEnd = duration > 5 && clampedTarget >= duration - 2 && clampedRaw < 2 && elapsed >= 400
      const holdMaxMs = isPaused ? 600 : SEEK_HOLD_MAX_MS

      if ((nearTarget && (farFromPreSeek || smallSeekReached)) || wrappedNearEnd || elapsed >= holdMaxMs) {
        this.pendingSeek = null
        return { currentTime: clampedRaw, duration }
      }
      return { currentTime: clampedTarget, duration }
    }

    return {
      currentTime: clampedRaw,
      duration,
    }
  }

  seek(seconds: number): void {
    if (!this.player || !this.source?.loaded) return
    const duration = Number(this.player.duration) || 0
    if (duration <= 0) return
    const rawTime = Number(this.player.currentTime) || 0
    const preSeekTime = Math.max(0, Math.min(rawTime, duration))
    const safeSeconds = Number.isFinite(seconds) ? seconds : 0
    const target = Math.max(0, Math.min(safeSeconds, duration))
    this.pendingSeek = {
      source: this.source,
      target,
      preSeekTime,
      startedAt: Date.now(),
    }
    try {
      this.player.currentTime = target
    } catch (error) {
      this.pendingSeek = null
      log.warn(`跳转失败 target=${target}：${String(error)}`)
    }
  }

  private syncVolumeFromStorage(): number {
    const stored = readStoredVolume()
    if (stored === null) return this.volume

    const changedExternally =
      this.lastStoredVolume === null ||
      Math.abs(stored - this.lastStoredVolume) >= VOLUME_EPSILON
    if (!changedExternally) return this.volume

    this.lastStoredVolume = stored
    if (Math.abs(stored - this.volume) >= VOLUME_EPSILON) {
      this.volume = stored
      if (this.player) {
        try {
          this.player.volume = stored
        } catch (error) {
          log.warn(`同步音量失败 value=${stored}：${String(error)}`)
        }
      }
      this.notifyVolume(stored)
    }
    return this.volume
  }

  private notifyVolume(volume: number): void {
    for (const listener of this.volumeListeners) {
      try {
        listener(volume)
      } catch (error) {
        log.warn(`音量回调异常：${String(error)}`)
      }
    }
  }

  subscribeVolume(listener: (volume: number) => void): () => void {
    this.volumeListeners.add(listener)
    try {
      listener(this.getVolume())
    } catch (error) {
      log.warn(`音量回调异常：${String(error)}`)
    }
    return () => {
      this.volumeListeners.delete(listener)
    }
  }

  getVolume(): number {
    return this.syncVolumeFromStorage()
  }

  setVolume(value: number): void {
    const next = normalizeVolume(value, this.volume)
    const changed = Math.abs(next - this.volume) >= VOLUME_EPSILON
    this.volume = next

    if (this.player) {
      try {
        this.player.volume = next
      } catch (error) {
        log.warn(`设置音量失败 value=${next}：${String(error)}`)
      }
    }

    const needsPersist =
      this.lastStoredVolume === null ||
      Math.abs(next - this.lastStoredVolume) >= VOLUME_EPSILON
    if (needsPersist && writeStoredVolume(next)) {
      this.lastStoredVolume = next
    }

    if (changed) {
      this.notifyVolume(next)
    }
  }

  async playQueue(songs: SongItem[], startIndex = 0, options?: PlayQueueOptions): Promise<void> {
    if (!songs.length) return
    const navToken = ++this.navToken

    if (options?.skipDisliked && this.needsDislikeSync()) {
      await this.waitForDislikeReady()
      if (navToken !== this.navToken) return
    }

    const index = pickInitialQueueIndex(
      songs,
      startIndex,
      options,
      song => isDisliked(song.songId),
    )
    if (index < 0) {
      log.info("所选列表中的歌曲均已标记不喜欢，已取消起播")
      this.pausePlayback("当前列表的歌曲均已标记不喜欢", false)
      this.notify({ error: "当前列表的歌曲均已标记不喜欢" })
      return
    }

    this.queue = [...songs]
    this.queueIndex = index

    this.shuffleHistory = []

    this.consecutiveFailures = 0
    await this.playSong(songs[index])
  }

  getQueue(): { songs: SongItem[]; index: number } {
    return { songs: [...this.queue], index: this.queueIndex }
  }

  playAt(index: number): void {
    if (index < 0 || index >= this.queue.length) return
    this.navToken++
    this.queueIndex = index
    this.consecutiveFailures = 0
    void this.playSong(this.queue[index])
  }

  previous(): void {
    if (this.queueIndex < 0) return
    const navToken = ++this.navToken
    if (!this.needsDislikeSync()) {
      this.executePrevious()
      return
    }
    void this.waitForDislikeReady().then(() => {
      if (navToken !== this.navToken) return
      this.executePrevious()
    })
  }

  private executePrevious(): void {
    if (this.queueIndex < 0) return
    const { index, nextShuffleHistory } = findPreviousPlayableIndex(
      this.queue,
      this.queueIndex,
      this.mode,
      this.shuffleHistory,
      song => isDisliked(song.songId),
    )
    this.shuffleHistory = nextShuffleHistory
    if (index < 0) {
      this.notifyQueueFlags()
      return
    }
    this.queueIndex = index
    void this.playSong(this.queue[index])
  }

  next(): void {
    if (this.queueIndex < 0) return
    const navToken = ++this.navToken
    if (!this.needsDislikeSync()) {
      this.executeNext("manual")
      return
    }
    void this.waitForDislikeReady().then(() => {
      if (navToken !== this.navToken) return
      this.executeNext("manual")
    })
  }

  private nextSkippingDisliked(): void {
    const navToken = ++this.navToken
    if (!this.needsDislikeSync()) {
      this.executeAutoAdvance()
      return
    }
    void this.waitForDislikeReady().then(() => {
      if (navToken !== this.navToken || !this.wantsPlayback || !Runtime.isPlaybackOwner) return
      this.executeAutoAdvance()
    })
  }

  private executeAutoAdvance(): void {
    if (this.mode === "repeatOne") {
      const current = this.queue[this.queueIndex]
      if (current && !isDisliked(current.songId)) {
        void this.loadSong(current, "automatic")
        return
      }
    }

    const target = findNextPlayableIndex(
      this.queue,
      this.queueIndex,
      this.mode,
      "auto",
      song => isDisliked(song.songId),
    )
    if (target < 0) {
      const allRemainingDisliked =
        this.mode === "sequence"
          ? this.queueIndex < this.queue.length - 1
          : this.queue.length > 0
      if (allRemainingDisliked) {
        this.trace?.event("info", "play.all_disliked")
        log.info("剩下的歌都被标记为不喜欢，停止自动播放")
        this.pausePlayback("剩下的歌都已标记不喜欢", false)
      } else {
        this.pausePlayback("播放结束", false)
      }
      return
    }

    if (this.mode === "shuffle" && this.queueIndex >= 0) {
      this.pushShuffleHistory(this.queueIndex)
    }
    this.queueIndex = target
    const candidate = this.queue[target]
    if (!candidate) return
    this.trace?.event("info", "play.skip_disliked", { to: target })
    void this.loadSong(candidate, "automatic")
  }

  private executeNext(reason: Extract<NextSongReason, "manual" | "disliked">): void {
    if (this.queueIndex < 0) return
    const target = findNextPlayableIndex(
      this.queue,
      this.queueIndex,
      this.mode,
      reason,
      song => isDisliked(song.songId),
    )
    if (target < 0) {
      if (reason === "disliked") {
        this.trace?.event("info", "play.disliked_current_stopped")
        log.info("当前歌曲已标记不喜欢且队列中无其他可播曲目，已停止播放")
        this.pausePlayback("已跳过不喜欢的歌曲", false)
      } else {
        this.notifyQueueFlags()
      }
      return
    }

    if (this.mode === "shuffle" && this.queueIndex >= 0) {
      this.pushShuffleHistory(this.queueIndex)
    }
    this.queueIndex = target
    const nextSong = this.queue[target]
    if (!nextSong) return
    if (reason === "disliked") {
      this.trace?.event("info", "play.skip_disliked_current", { to: target })
      void this.loadSong(nextSong, "automatic")
      return
    }
    void this.playSong(nextSong)
  }

  private handleSongDisliked(songId: string): void {
    this.syncLoopCount()
    this.notifyQueueFlags()
    const current = this.state.currentSong
    if (!current?.songId || String(current.songId) !== songId) return
    if (!this.wantsPlayback || !Runtime.isPlaybackOwner) return
    this.navToken++
    this.executeNext("disliked")
  }

  private rememberSong(song: SongItem): void {
    try {
      Storage.set(STORAGE_KEY_LAST_SONG, JSON.stringify(song))
    } catch (error) {
      log.warn(`保存播放记录失败：${String(error)}`)
    }
  }

  private loopCount(): number {
    const current = this.queue[this.queueIndex] ?? this.state.currentSong
    if (current && isDisliked(current.songId)) return 0
    return this.mode === "repeatOne" || (this.mode === "repeatAll" && this.queue.length === 1) ? -1 : 0
  }

  private releaseSource(): void {
    this.pendingSeek = null
    const source = this.source
    this.source = null
    source?.dispose()
  }

  private isCurrentAttempt(token: number): boolean {
    return token === this.playToken && this.wantsPlayback && this.failedForToken !== token
  }

  private canContinue(token: number): boolean {
    if (!this.isCurrentAttempt(token)) return false
    if (Runtime.isPlaybackOwner) return true
    this.pausePlayback("播放权已转交其他窗口")
    return false
  }

  private continueTrace(token: number, trace: PlaybackTrace): boolean {
    const accepted = this.canContinue(token)
    if (!accepted) trace.event("debug", "play.discarded", { reason: "播放意图或播放权已变化" })
    return accepted
  }

  private acceptsSource(source: PlayerSource): boolean {
    return this.source === source && this.canContinue(this.playToken)
  }

  private createSource(): PlayerSource {
    return new PlayerSource({
      ready: source => {
        if (!this.acceptsSource(source)) return
        this.trace?.event("debug", "play.source_ready")
        this.startSource(source)
      },
      status: (source, status) => this.updateNativeStatus(source, status),
      ended: source => {
        if (!this.acceptsSource(source)) return
        this.trace?.event("info", "play.ended")

        this.nextSkippingDisliked()
      },
      error: (source, message) => {
        if (this.acceptsSource(source)) this.handlePlayFailure(this.playToken, "播放出错", message)
      },
    })
  }

  private clearPrefetchTimer(): void {
    if (this.prefetchTimer !== null) {
      clearTimeout(this.prefetchTimer)
      this.prefetchTimer = null
    }
  }

  private scheduleNextPrefetch(token: number): void {
    if (this.prefetchedForToken === token) return
    this.prefetchedForToken = token
    this.clearPrefetchTimer()
    this.prefetchTimer = setTimeout(() => {
      this.prefetchTimer = null
      if (!this.canContinue(token)) return
      if (this.mode === "repeatOne" || this.mode === "shuffle") return
      const nextIndex = findNextPlayableIndex(
        this.queue,
        this.queueIndex,
        this.mode,
        "auto",
        song => isDisliked(song.songId),
      )
      if (nextIndex < 0 || nextIndex === this.queueIndex) return
      const nextSong = this.queue[nextIndex]
      if (!nextSong?.mid) return
      const quality = readQuality()
      const prefetchKey = `${nextSong.mid}:${quality}`
      if (this.lastPrefetchKey === prefetchKey) return
      this.lastPrefetchKey = prefetchKey
      const jar = CookieJar.load()
      if (!jar.hasLogin()) return
      void fetchPlayUrl(nextSong, quality, jar, true).catch(() => {})
      void fetchLyric(nextSong.mid).catch(() => {})
      if (nextSong.albumMid) {
        const handle = acquireRemoteImage(coverUrl(nextSong.albumMid))
        void handle.promise.catch(() => {})
      }
    }, 1_800)
  }

  private updateNativeStatus(source: PlayerSource, status: TimeControlStatus): void {
    if (!this.acceptsSource(source) || !this.audioReady) return
    this.trace?.nativeStatus(status)
    const playing = status === TimeControlStatus.playing

    if (playing) {
      this.consecutiveFailures = 0
      this.scheduleNextPrefetch(this.playToken)
    }
    this.notify({
      isPlaying: playing,
      isBuffering: !playing && this.wantsPlayback,
      statusText: playing ? "正在播放" : "缓冲中…",
      error: null,
    })
  }

  private startSource(source: PlayerSource): void {
    if (!this.acceptsSource(source) || !this.audioReady || !source.ready) return
    const token = this.playToken
    const trace = this.trace
    try {
      trace?.enter("native_play")
      const ok = source.player.play()

      if (this.source !== source || !this.canContinue(token)) return
      if (!ok) {
        this.handlePlayFailure(token, "播放启动失败", "AVPlayer.play() 返回 false")
        return
      }

      this.updateNativeStatus(source, source.player.timeControlStatus)
    } catch (error) {
      trace?.event(this.isCurrentAttempt(token) ? "error" : "debug", "play.exception", { error, discarded: !this.isCurrentAttempt(token) })
      this.handlePlayFailure(token, "播放启动失败", String(error))
    }
  }

  private readonly onInterruption: AudioSessionInterruptionListener = type => {
    if (type === "began") {
      this.audioInterrupted = true
      invalidateAudioSession()
      this.pausePlayback("被系统中断，已暂停")
    }
  }

  private bindPlaybackEvents(): void {
    if (!this.interruptionBound) {
      SharedAudioSession.addInterruptionListener(this.onInterruption)
      this.interruptionBound = true
    }
    if (!this.unsubscribeLease) {
      this.unsubscribeLease = Runtime.onPlaybackLost(holderId => {
        this.pausePlayback(holderId ? "已在其他窗口开始播放" : "播放权已释放")
      })
    }
  }

  private pausePlayback(statusText: string, preserveSource = true): void {
    this.navToken++
    this.playToken++
    this.clearPrefetchTimer()
    this.wantsPlayback = false
    this.audioReady = false
    const keepSource = preserveSource && this.source?.loaded && this.source.ready
    this.trace?.event("info", "play.cancelled", { reason: statusText, preservedSource: !!keepSource })
    try {
      if (keepSource) this.player?.pause()
      else this.releaseSource()
    } finally {
      Runtime.releasePlayback()
      this.notify({
        isPlaying: false, isBuffering: false, statusText,
        ...(!keepSource ? { actualQuality: null, qualityDegraded: false, qualityNote: "" } : {}),
      })
    }
  }

  private canStartPlayback(song?: SongItem): boolean {
    if (Runtime.canPlay) return true
    log.event("warn", "play.rejected", { reason: "只读实例", songMid: song?.mid })
    this.notify({
      currentSong: song ?? this.state.currentSong,
      isPlaying: false,
      isBuffering: false,
      statusText: "本窗口只读，已有多窗口在播放",
      error: "只读实例",
      hasPrevious: this.hasPreviousIndex(),
      hasNext: this.hasNextIndex(),
    })
    return false
  }

  async playSong(song: SongItem): Promise<void> {

    this.consecutiveFailures = 0
    await this.loadSong(song)
  }

  private async loadSong(song: SongItem, intent: "user" | "automatic" = "user"): Promise<void> {
    if (!this.canStartPlayback(song)) return
    if (this.wantsPlayback) this.trace?.event("info", "play.cancelled", { reason: "新的点播请求" })
    this.clearPrefetchTimer()
    this.navToken++
    const token = ++this.playToken
    const trace = new PlaybackTrace(song.mid, "load")
    this.trace = trace
    this.wantsPlayback = true
    this.audioReady = false

    try {

      this.releaseSource()
      this.bindPlaybackEvents()
      if (this.queueIndex < 0 || this.queue[this.queueIndex]?.mid !== song.mid) {
        const existing = this.queue.findIndex(item => item.mid === song.mid)
        if (existing >= 0) this.queueIndex = existing
        else {
          this.queue = [song]
          this.queueIndex = 0
        }
      }
      this.rememberSong(song)
      this.notify({
        currentSong: song, isPlaying: false, isBuffering: true, statusText: "缓冲中…", error: null,
        actualQuality: null, qualityDegraded: false, qualityNote: "",
        hasPrevious: this.hasPreviousIndex(),
        hasNext: this.hasNextIndex(),
      })
      if (!this.isCurrentAttempt(token)) return
      trace.enter("lease", { mode: this.mode, queueIndex: this.queueIndex, queueLength: this.queue.length, intent })
      const hasLease = intent === "user" ? Runtime.acquirePlayback() : Runtime.continuePlayback()
      if (!hasLease) {
        trace.event("warn", "play.rejected", { reason: "播放权竞争失败" })
        this.wantsPlayback = false
        this.notify({ isBuffering: false, statusText: "另一个窗口正在播放，请稍后再试", error: "播放权竞争失败" })
        return
      }

      trace.enter("audio_and_vkey")
      const forceAudioSession = this.audioInterrupted
      this.audioInterrupted = false
      const quality = readQuality()
      const [_, res] = await Promise.all([
        activateAudioSession(forceAudioSession, trace.id),
        fetchPlayUrl(song, quality, CookieJar.load(), true, trace.id),
      ])
      if (!this.continueTrace(token, trace)) return
      this.audioReady = true
      if (!res.playable) {
        this.handlePlayFailure(token, res.reason || "该曲目不可播放", res.reason || null)
        return
      }

      trace.enter("source_load", { requestedQuality: quality, actualQuality: res.quality, degraded: res.quality !== quality })
      const targetVolume = this.syncVolumeFromStorage()
      const source = this.createSource()
      this.source = source
      source.player.volume = targetVolume
      source.player.numberOfLoops = this.loopCount()
      if (!source.load(res.url)) {
        this.handlePlayFailure(token, "媒体源加载失败", "媒体源加载失败")
        return
      }

      if (this.source !== source || !this.continueTrace(token, trace)) return
      const degraded = res.quality !== quality
      this.notify({
        actualQuality: res.quality,
        qualityDegraded: degraded,
        qualityNote: degraded
          ? `音质降至 ${qualitySpec(res.quality).label}（${qualitySpec(quality).label}不可用）`
          : "",
      })
    } catch (error) {
      trace.event(this.isCurrentAttempt(token) ? "error" : "debug", "play.exception", { error, discarded: !this.isCurrentAttempt(token) })
      const message = isLoginExpiredError(error) ? LOGIN_EXPIRED_PROMPT : "暂时无法播放，请稍后再试。"
      this.handlePlayFailure(token, message, message)
    }
  }

  private handlePlayFailure(token: number, reason: string, detail: string | null): void {

    if (!this.canContinue(token)) return
    const failedMid = this.state.currentSong?.mid
    if (failedMid) invalidatePlayUrlCache(failedMid)
    const trace = this.trace
    trace?.event("error", "play.failed", { reason, detail, failureCount: this.consecutiveFailures + 1, mode: this.mode, queueIndex: this.queueIndex, queueLength: this.queue.length })
    this.failedForToken = token
    this.wantsPlayback = false
    this.audioReady = false
    this.releaseSource()
    this.consecutiveFailures += 1

    if (this.consecutiveFailures >= MAX_CONSECUTIVE_FAILURES) {
      const failedCount = this.consecutiveFailures
      trace?.event("warn", "play.terminated", { reason: "连续失败达到上限", failedCount })

      this.consecutiveFailures = 0
      Runtime.releasePlayback()
      this.notify({
        isPlaying: false,
        isBuffering: false,
        statusText: `连续 ${failedCount} 首无法播放，已暂停`,
        error: reason,
        actualQuality: null, qualityDegraded: false, qualityNote: "",
      })
      return
    }

    if (!this.advanceAfterFailure()) {
      trace?.event("warn", "play.terminated", { reason: "无可重试的下一首" })
      Runtime.releasePlayback()
      this.notify({
        isPlaying: false,
        isBuffering: false,
        statusText: reason,
        error: detail,
        actualQuality: null, qualityDegraded: false, qualityNote: "",
      })
      return
    }

    trace?.event("warn", "play.retry", { reason, failureCount: this.consecutiveFailures, nextTraceId: this.trace?.id })
  }

  private advanceAfterFailure(): boolean {
    const target = findNextPlayableIndex(
      this.queue,
      this.queueIndex,
      this.mode,
      "retry",
      song => isDisliked(song.songId),
    )
    if (target < 0) return false
    if (this.mode === "shuffle" && this.queueIndex >= 0) {
      this.pushShuffleHistory(this.queueIndex)
    }
    this.queueIndex = target
    const nextSong = this.queue[target]
    if (!nextSong) return false
    void this.loadSong(nextSong, "automatic")
    return true
  }

  togglePlayPause(): void {
    if (!this.state.currentSong) return
    if (this.wantsPlayback) {
      this.pausePlayback("已暂停")
      return
    }
    const source = this.source
    if (!source?.loaded || !source.ready) {
      void this.playSong(this.state.currentSong)
    } else {
      void this.resumeSource(source)
    }
  }

  private async resumeSource(source: PlayerSource): Promise<void> {
    if (!this.canStartPlayback()) return
    const token = ++this.playToken
    const trace = new PlaybackTrace(this.state.currentSong?.mid, "resume")
    this.trace = trace
    this.wantsPlayback = true
    this.audioReady = false
    this.consecutiveFailures = 0
    this.notify({ isPlaying: false, isBuffering: true, statusText: "恢复播放中…", error: null })
    try {
      if (!this.isCurrentAttempt(token)) return
      trace.enter("lease")
      if (!Runtime.acquirePlayback()) {
        trace.event("warn", "play.rejected", { reason: "播放权竞争失败" })
        this.wantsPlayback = false
        this.notify({ isBuffering: false, statusText: "另一个窗口正在播放，请稍后再试", error: "播放权竞争失败" })
        return
      }
      trace.enter("audio_session")
      const forceAudioSession = this.audioInterrupted
      this.audioInterrupted = false
      await activateAudioSession(forceAudioSession, trace.id)
      if (this.source !== source || !this.continueTrace(token, trace)) return
      const targetVolume = this.syncVolumeFromStorage()
      try {
        source.player.volume = targetVolume
      } catch (error) {
        log.warn(`恢复播放对齐音量失败 value=${targetVolume}：${String(error)}`)
      }
      this.audioReady = true
      this.startSource(source)
    } catch (error) {
      trace.event(this.isCurrentAttempt(token) ? "error" : "debug", "play.exception", { error, discarded: !this.isCurrentAttempt(token) })
      this.handlePlayFailure(token, "播放启动失败", String(error))
    }
  }

  stop(): void {
    this.pausePlayback("已停止", false)
    this.consecutiveFailures = 0
  }

  clearSession(): void {
    this.stop()
    this.queue = []
    this.queueIndex = -1
    this.shuffleHistory = []
    try {
      Storage.remove(STORAGE_KEY_LAST_SONG)
    } catch (error) {
      log.warn(`清理上次播放记录失败：${String(error)}`)
    }
    this.notify({
      currentSong: null,
      isPlaying: false,
      isBuffering: false,
      statusText: "未播放",
      error: null,
      hasPrevious: false,
      hasNext: false,
    })
  }

  dispose(): void {
    this.clearPrefetchTimer()
    try {
      this.stop()
    } finally {
      if (this.interruptionBound) {
        SharedAudioSession.removeInterruptionListener(this.onInterruption)
        this.interruptionBound = false
      }
      this.unsubscribeLease?.()
      this.unsubscribeLease = null
    }
  }
}

export const musicPlayer = MusicPlayerManager.shared()
