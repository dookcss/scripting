import { AbortController, Notification } from "scripting"
import { settings, MusicQuality } from "../../core/config/settings"
import { log } from "../../core/logging/logger"
import { LyricLine, parseLrc } from "../../domain/music/lyrics"
import { Track } from "../../domain/music/models"
import { nextQueueIndex, previousQueueIndex, QueueMode } from "../../domain/music/queue"
import { fileManager } from "../../infrastructure/files/file_manager"
import { isRequestAborted, MEDIA_REQUEST_TIMEOUT_SECONDS, request } from "../../infrastructure/network/request"
import { getPlayUrl, getLyrics, getLyricsMetaByHash, decodeLyricsContent, getAuthList, AuthInfo, uploadPlayHistory } from "../../infrastructure/kugou/api"
import { getSharedDeviceContext, DeviceContext } from "../../infrastructure/kugou/sign"
import { database } from "../../infrastructure/persistence/music_database"
import { sessionGet, sessionSet, sessionRemove } from "../../infrastructure/persistence/session_bus"
import { dislikeService } from "./dislike_service"

const TAG = "player"

const QUALITY_LADDER: MusicQuality[] = ["flac", "high", "320", "128"]

export type PlayMode = QueueMode
export type PlayerState = "idle" | "loading" | "playing" | "paused" | "error"
export type { LyricLine } from "../../domain/music/lyrics"

type PlayerEvent = {
  onStateChange?: (state: PlayerState) => void
  onMusicChange?: (music: Track | null) => void
  onProgressChange?: (current: number, duration: number) => void
  onQueueChange?: (queue: Track[]) => void
  onPlayModeChange?: (mode: PlayMode) => void
  onLyricsChange?: (lines: LyricLine[]) => void
  onError?: (error: string) => void
}

type PrewarmTask = {
  trackId: string

  index: number

  url: string | null

  path: string | null
  ready: boolean
  gen: number
  controller: AbortController
}

const PREWARM_LEAD_SECONDS = 10

function extFromUrl(url: string): string {
  if (url.includes(".flac")) return "flac"
  if (url.includes(".m4a")) return "m4a"
  if (url.includes(".aac")) return "aac"
  if (url.includes(".wav")) return "wav"
  return "mp3"
}

class Player {
  private player: AVPlayer | null = null
  private deviceCtx: DeviceContext = getSharedDeviceContext()
  private sourceReady = false
  private sourceGeneration = 0
  private sourceMusicId: string | null = null
  private currentMusic: Track | null = null
  private queue: Track[] = []
  private currentIndex = -1
  private playMode: PlayMode = "sequential"
  private state: PlayerState = "idle"
  private listeners: PlayerEvent[] = []
  private progressTimer: number | null = null
  private initialized = false
  private initPromise: Promise<void> | null = null
  private lyrics: LyricLine[] = []
  private volume = settings.getVolume()
  private lastInterruptNotifyAt = 0

  private failStreak = 0

  private prewarm: PrewarmTask | null = null

  private prewarmConsumed: { trackId: string; path: string } | null = null
  private prewarmGen = 0

  private cacheAbortController: AbortController | null = null

  private backgroundMediaBusy = false

  private lastPrewarmAttemptAt = 0

  private shuffledPlayed = new Set<string>()

  private coverArtCache = new Map<string, UIImage | null>()

  private static readonly STORAGE_QUEUE_KEY = "kuw_player_queue"
  private static readonly STORAGE_INDEX_KEY = "kuw_player_index"
  private static readonly STORAGE_MUSIC_KEY = "kuw_player_current"
  private static readonly STORAGE_MODE_KEY = "kuw_player_mode"
  private static readonly STORAGE_PROGRESS_KEY = "kuw_player_progress"
  private static readonly STORAGE_NOW_PLAYING_KEY = "kuw_now_playing"
  private static readonly INTERRUPT_NOTIFY_MIN_INTERVAL = 5000

  private static readonly MAX_COVER_ART_CACHE_ENTRIES = 40

  private savedProgress = 0

  private pendingSeekTime: number | null = null

  private lastProgressSaveTime = 0

  async init(): Promise<void> {
    if (this.initialized) return
    if (this.initPromise) return this.initPromise

    this.initPromise = (async () => {
      log.info(TAG, "init 开始（fileManager/database/AVPlayer）")
      await fileManager.init()
      await database.init()

      this.player = new AVPlayer()
      this.player.volume = this.volume
      this.player.onReadyToPlay = () => {
        log.info(TAG, "onReadyToPlay 触发，state=", this.state, "pendingSeekTime=", this.pendingSeekTime)
        if (this.state !== "loading") return
        this.sourceReady = true
        if (this.player) this.player.volume = this.volume

        const dur = this.player?.duration ?? 0
        const seekTarget = this.pendingSeekTime
        this.pendingSeekTime = null

        if (seekTarget != null && seekTarget > 0 && isFinite(seekTarget)) {
          log.info(TAG, "onReadyToPlay 恢复断点进度到:", seekTarget)
          if (this.player) {
            this.player.currentTime = seekTarget
          }
          this.savedProgress = seekTarget
          this.emitProgress(seekTarget, dur > 0 ? dur : (this.currentMusic?.duration ?? 0))
        } else {
          if (isFinite(dur) && dur > 0) {
            this.emitProgress(0, dur)
          }
        }

        this.setState("playing")
        this.player?.play()
        this.startProgressTimer()
        void this.updateNowPlayingInfo()
        void this.saveNowPlayingToStorage()
      }
      this.player.onEnded = () => {
        log.info(TAG, "onEnded 触发")
        this.handlePlaybackEnded()
      }
      this.player.onError = (message) => {
        log.error(TAG, "AVPlayer onError:", message)
        const music = this.currentMusic
        if (music && this.sourceMusicId === music.id) {
          this.failPlayback(`播放失败：${message}`)
        }
      }

      this.player.onTimeControlStatusChanged = (status) => {
        if (status === TimeControlStatus.paused && this.state === "playing") {
          log.info(TAG, "播放器被外部暂停（音频中断），同步 UI 状态")
          this.setState("paused")
          this.stopProgressTimer()
          void this.updateNowPlayingInfo()
          void this.saveNowPlayingToStorage()

          if (!settings.getMixWithOthers()) {
            void this.notifyPlaybackInterrupted()
          }
        }
      }
      const mix = settings.getMixWithOthers()
      await SharedAudioSession.setCategory("playback", mix ? ["mixWithOthers"] : [])
      log.info(TAG, "音频会话类别设置完成，mixWithOthers=", mix)
      await SharedAudioSession.setActive(true)
      log.info(TAG, "音频会话激活完成")
      this.setupMediaPlayerCommands()
      this.restoreSession()
      this.initialized = true
      log.info(TAG, "init 完成")
    })()

    try {
      await this.initPromise
    } catch (e) {
      log.error(TAG, "init 失败:", e)
      throw e
    } finally {
      this.initPromise = null
    }
  }

  async setMixWithOthers(enabled: boolean): Promise<void> {
    settings.setMixWithOthers(enabled)
    log.info(TAG, "设置混播选项:", enabled)
    if (!this.player) return
    try {
      await SharedAudioSession.setCategory("playback", enabled ? ["mixWithOthers"] : [])
      await SharedAudioSession.setActive(true)
      log.info(TAG, "混播选项已应用:", enabled)
    } catch (e) {
      log.error(TAG, "切换混播选项失败:", e)
    }
  }

  private restoreSession() {
    try {
      const q = sessionGet<Track[]>(Player.STORAGE_QUEUE_KEY)
      const idx = sessionGet<number>(Player.STORAGE_INDEX_KEY)
      const cur = sessionGet<Track>(Player.STORAGE_MUSIC_KEY)
      const mode = sessionGet<PlayMode>(Player.STORAGE_MODE_KEY)

      if (q) this.queue = q
      if (idx != null) this.currentIndex = idx
      if (cur) this.currentMusic = cur
      if (mode) this.playMode = mode
      log.info(TAG, "会话恢复: queue=", this.queue.length, "index=", this.currentIndex, "mode=", this.playMode, "current=", this.currentMusic?.title)

      const prog = sessionGet<{ trackId: string; currentTime: number; duration: number }>(Player.STORAGE_PROGRESS_KEY)
      if (prog && this.currentMusic && prog.trackId === this.currentMusic.id && isFinite(prog.currentTime) && prog.currentTime > 0) {
        const dur = this.currentMusic.duration > 0 ? this.currentMusic.duration : (prog.duration || 0)
        if (dur <= 0 || prog.currentTime < dur - 3) {
          this.savedProgress = prog.currentTime
          this.pendingSeekTime = prog.currentTime
          log.info(TAG, "会话恢复断点进度: trackId=", prog.trackId, "currentTime=", prog.currentTime)
        }
      }

      const np = sessionGet<{ is_playing?: boolean }>(Player.STORAGE_NOW_PLAYING_KEY)
      if (np && np.is_playing) {
        sessionSet(Player.STORAGE_NOW_PLAYING_KEY, { ...np, is_playing: false })
      }

      if (this.currentMusic) {
        void this.loadLyricsFor(this.currentMusic, this.sourceGeneration)
      }

      this.listeners.forEach((l) => {
        l.onQueueChange?.(this.queue)
        l.onPlayModeChange?.(this.playMode)
        l.onMusicChange?.(this.currentMusic)
        l.onProgressChange?.(this.savedProgress, this.getDuration())
      })
    } catch (e) {
      log.warn(TAG, "会话恢复失败（忽略）:", e)
    }
  }

  private saveSessionToStorage() {
    log.debug(TAG, "保存会话: queue=", this.queue.length, "index=", this.currentIndex, "mode=", this.playMode)
    sessionSet(Player.STORAGE_QUEUE_KEY, this.queue)
    sessionSet(Player.STORAGE_INDEX_KEY, this.currentIndex)
    sessionSet(Player.STORAGE_MUSIC_KEY, this.currentMusic)
    sessionSet(Player.STORAGE_MODE_KEY, this.playMode)
  }

  on(event: PlayerEvent): () => void {
    this.listeners.push(event)
    log.debug(TAG, "注册监听，当前监听数=", this.listeners.length)

    event.onStateChange?.(this.state)
    event.onMusicChange?.(this.currentMusic)
    event.onQueueChange?.(this.queue)
    event.onPlayModeChange?.(this.playMode)
    event.onLyricsChange?.(this.lyrics)
    event.onProgressChange?.(this.getCurrentTime(), this.getDuration())
    return () => {
      this.listeners = this.listeners.filter((l) => l !== event)
      log.debug(TAG, "移除监听，当前监听数=", this.listeners.length)
    }
  }

  getState(): PlayerState {
    return this.state
  }

  getCurrentMusic(): Track | null {
    return this.currentMusic
  }

  getQueue(): Track[] {
    return this.queue
  }

  getCurrentIndex(): number {
    return this.currentIndex
  }

  getPlayMode(): PlayMode {
    return this.playMode
  }

  getLyrics(): LyricLine[] {
    return this.lyrics
  }

  getDuration(): number {
    return this.player?.duration || this.currentMusic?.duration || 0
  }

  getCurrentTime(): number {
    if (this.player && this.sourceReady) {
      return this.player.currentTime || 0
    }
    return this.savedProgress || 0
  }

  setPlayMode(mode: PlayMode) {
    this.playMode = mode
    log.info(TAG, "播放模式:", mode)
    if (mode === "shuffle") {

      this.shuffledPlayed.clear()
      if (this.currentMusic) this.shuffledPlayed.add(this.currentMusic.id)
    }
    this.saveSessionToStorage()
    this.listeners.forEach((l) => l.onPlayModeChange?.(mode))
    void this.saveNowPlayingToStorage()
  }

  togglePlayMode(): PlayMode {
    const modes: PlayMode[] = ["sequential", "shuffle", "repeat-one", "repeat-all"]
    const next = (modes.indexOf(this.playMode) + 1) % modes.length
    this.setPlayMode(modes[next])
    return modes[next]
  }

  removeFromQueue(index: number) {
    if (index < 0 || index >= this.queue.length) return
    const isCurrent = index === this.currentIndex
    const newQueue = this.queue.filter((_, i) => i !== index)
    if (newQueue.length === 0) {
      this.clearQueue()
      return
    }
    this.queue = newQueue
    if (isCurrent) {
      const nextIdx = Math.min(index, this.queue.length - 1)
      void this.playAt(nextIdx)
    } else if (index < this.currentIndex) {
      this.currentIndex--
    }
    this.saveSessionToStorage()
    this.listeners.forEach((l) => l.onQueueChange?.(this.queue))
  }

  clearQueue() {
    this.queue = []
    this.currentIndex = -1
    this.currentMusic = null
    void this.pause()
    this.saveSessionToStorage()
    this.listeners.forEach((l) => l.onQueueChange?.(this.queue))
  }

  setVolume(value: number) {
    this.volume = value
    if (this.player) this.player.volume = value
    settings.setVolume(value)
    log.info(TAG, "音量:", value)
  }

  getVolume(): number {
    return this.volume
  }

  async play(track: Track) {
    await this.init()
    log.info(TAG, "play 请求:", track.title, "hash=", track.hash, "albumAudioId=", track.albumAudioId)
    const index = this.queue.findIndex((t) => t.id === track.id)
    if (index !== -1) {
      await this.playAtIndex(index)
    } else {
      this.queue.push(track)
      this.currentIndex = this.queue.length - 1
      this.listeners.forEach((l) => l.onQueueChange?.(this.queue))
      this.saveSessionToStorage()
      await this.playAtIndex(this.currentIndex)
    }
  }

  async playTracks(tracks: Track[], startIndex = 0) {
    await this.init()
    log.info(TAG, "playTracks: 共", tracks.length, "首，从", startIndex, "开始")
    this.queue = tracks

    let actualStartIndex = startIndex
    while (actualStartIndex < tracks.length && dislikeService.isDisliked(tracks[actualStartIndex])) {
      log.info(TAG, "playTracks 自动跳过不喜欢曲目:", tracks[actualStartIndex]?.title)
      actualStartIndex++
    }

    if (actualStartIndex >= tracks.length) {
      actualStartIndex = startIndex
    }

    this.currentIndex = actualStartIndex
    this.listeners.forEach((l) => l.onQueueChange?.(this.queue))
    this.saveSessionToStorage()
    await this.playAtIndex(actualStartIndex)
  }

  setQueue(newQueue: Track[]) {
    this.queue = newQueue
    if (this.currentMusic) {
      const idx = this.queue.findIndex((t) => t.id === this.currentMusic!.id)
      if (idx !== -1) {
        this.currentIndex = idx
      }
    }
    this.saveSessionToStorage()
    this.listeners.forEach((l) => l.onQueueChange?.(this.queue))
  }

  async playAt(index: number) {
    await this.init()
    if (index < 0 || index >= this.queue.length) {
      log.warn(TAG, "playAt 越界:", index)
      return
    }
    await this.playAtIndex(index)
  }

  private async playAtIndex(index: number, initialSeekTime?: number) {
    if (index < 0 || index >= this.queue.length) {
      log.warn(TAG, "playAtIndex 越界:", index)
      return
    }
    this.currentIndex = index
    const track = this.queue[index]
    const isSameTrack = this.currentMusic?.id === track.id
    if (initialSeekTime !== undefined) {
      this.pendingSeekTime = initialSeekTime
      this.savedProgress = initialSeekTime
    } else if (!isSameTrack) {
      this.savedProgress = 0
      this.pendingSeekTime = null
      this.saveProgressToStorage(0, track.duration, true)
    }
    this.cacheAbortController?.abort("切换歌曲")
    this.cacheAbortController = null
    this.currentMusic = track
    this.saveSessionToStorage()
    log.info(TAG, "playAtIndex:", index, "→", track.title, "initialSeekTime=", initialSeekTime)

    if (this.playMode === "shuffle") {
      this.shuffledPlayed.add(track.id)
    }

    if (this.prewarmConsumed && this.prewarmConsumed.trackId !== track.id) {
      log.info(TAG, "切歌放弃上一首预热文件:", this.prewarmConsumed.path.slice(-40))
      void fileManager.removePrewarmFile(this.prewarmConsumed.path)
      this.prewarmConsumed = null
    }

    const prewarm = this.prewarm
    if (prewarm && prewarm.trackId !== track.id) {
      log.info(TAG, "切歌丢弃未消费的预热:", prewarm.trackId.slice(-16))
      prewarm.controller.abort("切换歌曲")
      this.prewarm = null
      this.prewarmGen++
      if (prewarm.path) void fileManager.removePrewarmFile(prewarm.path)
    }

    try {
      await database.upsertTrack(track)
      await database.updatePlayCount(track.id)
    } catch (e) {
      log.warn(TAG, "写入本地播放历史失败（忽略）:", e)
    }

    this.uploadHistory(track)

    this.listeners.forEach((l) => l.onMusicChange?.(track))
    this.setState("loading")
    this.stopProgressTimer()
    this.lyrics = []
    this.listeners.forEach((l) => l.onLyricsChange?.([]))

    this.sourceReady = false
    this.sourceMusicId = track.id
    const gen = ++this.sourceGeneration

    void this.loadLyricsFor(track, gen)

    const localPath = await fileManager.findAudioPath(track.id)
    const cachedPath = localPath ?? (settings.getCacheEnabled() ? await fileManager.findCacheAudio(track.id) : null)
    if (cachedPath) {
      log.info(TAG, "命中本地文件，直接播放:", cachedPath)
      this.player?.stop()
      if (this.player?.setSource(cachedPath)) {
        log.info(TAG, "本地文件装载成功，等待 onReadyToPlay")
        return
      }
      log.warn(TAG, "本地文件装载失败，回退在线直链")
    }

    if (prewarm && prewarm.ready && prewarm.path) {
      this.prewarm = null
      this.player?.stop()
      if (this.player?.setSource(prewarm.path)) {
        log.info(TAG, "预热文件命中，无缝播放:", track.title, "path=", prewarm.path.slice(-50))
        this.prewarmConsumed = { trackId: track.id, path: prewarm.path }
        return
      }
      void fileManager.removePrewarmFile(prewarm.path)
      log.warn(TAG, "预热文件装载失败，回退在线直链")
    } else if (prewarm) {
      prewarm.controller.abort("预热直链已被播放复用")
      this.prewarm = null
      log.info(TAG, "预热未完成，复用已获取的直链:", track.title)
    }

    let url: string | null = prewarm?.trackId === track.id ? prewarm.url : null
    try {
      if (!url) {
        const session = sessionGet<{ userid: string; token: string }>("kuw_session")
        const userQuality = settings.getQuality()
        log.info(TAG, "获取播放直链: hash=", track.hash, "albumAudioId=", track.albumAudioId, "quality=", userQuality, "userid=", session?.userid, "token=", session?.token ? "***" : "(空)")

        const tracker =
          track.trackerAuth && track.trackerModuleId !== undefined
            ? {
                auth: track.trackerAuth,
                module_id: track.trackerModuleId,
                open_time: track.trackerOpenTime,
              }
            : await this.fetchTrackerAuthFor(track, session)

        const start = Math.max(0, QUALITY_LADDER.indexOf(userQuality))
        for (let i = start; i < QUALITY_LADDER.length; i++) {
          const quality = QUALITY_LADDER[i]
          const result = await getPlayUrl(
            this.deviceCtx,
            track.hash,
            track.albumAudioId,
            quality,
            session?.userid ?? "0",
            session?.token ?? "",
            tracker
          )
          if (result && result.url && result.url.length > 0) {
            url = result.url[0]
            if (quality !== userQuality) {
              log.warn(TAG, "高音质资源不可用，自动降级播放: ", userQuality, "→", quality, "（", track.title, "）")
            }
            break
          }
          log.warn(TAG, "getPlayUrl 未返回 URL（quality=", quality, "status=", result?.status, "hash=", result?.hash, "），尝试降级音质")
        }
      } else {
        log.info(TAG, "复用预热直链:", url.slice(0, 120))
      }
    } catch (e) {
      log.error(TAG, "获取播放链接异常:", e)
    }

    if (gen !== this.sourceGeneration) {
      log.warn(TAG, "播放请求已被新请求取代（gen 过期），放弃装载")
      return
    }

    if (!url) {

      if (this.queue.length > 1 && this.failStreak < this.queue.length) {
        this.failStreak++
        log.warn(TAG, "无法获取播放直链，自动切换下一曲（连续失败 ", this.failStreak, "/", this.queue.length, " 首）")
        await this.next()
      } else {
        this.failStreak = 0
        this.failPlayback("无法获取播放直链")
      }
      return
    }
    this.failStreak = 0

    log.info(TAG, "装载音频源:", url.slice(0, 120))
    this.player?.stop()
    if (this.player?.setSource(url)) {
      log.info(TAG, "setSource 返回 true，等待 onReadyToPlay")

      if (settings.getCacheEnabled() && !this.backgroundMediaBusy) {
        const controller = new AbortController()
        this.cacheAbortController = controller
        void this.cacheForPlayback(track, url, gen, controller)
      }

    } else {
      log.error(TAG, "setSource 返回 false，装载失败")
      this.failPlayback("播放器装载地址失败")
    }
  }

  private async cacheForPlayback(track: Track, url: string, gen: number, controller: AbortController) {
    if (this.backgroundMediaBusy) return
    this.backgroundMediaBusy = true
    let path = ""
    let completed = false
    try {
      const ext = extFromUrl(url)
      const response = await request(url, {
        timeout: MEDIA_REQUEST_TIMEOUT_SECONDS,
        signal: controller.signal,
        debugLabel: "kuw-playback-cache",
      })
      if (!response.ok) return
      path = await fileManager.beginCacheWrite(track.id, ext)
      const received = await fileManager.writeResponseStream(
        response,
        path,
        () => !controller.signal.aborted && gen === this.sourceGeneration,
      )
      if (received <= 0 || controller.signal.aborted || gen !== this.sourceGeneration) return
      await fileManager.finishCacheWrite(path)
      completed = true
      log.info(TAG, "播放缓存完成:", track.title, received, "字节 →", path.slice(-60))
    } catch (e) {
      if (isRequestAborted(e) || controller.signal.aborted) {
        log.debug(TAG, "播放缓存已取消:", track.title)
      } else {
        log.debug(TAG, "播放缓存失败（忽略）:", track.title, e)
      }
    } finally {
      if (!completed && path) await fileManager.removeMediaFile(path)
      this.backgroundMediaBusy = false
      if (this.cacheAbortController === controller) this.cacheAbortController = null
    }
  }

  private maybeStartPrewarm(remaining: number) {
    if (!settings.getPrewarmEnabled()) return
    if (this.playMode === "repeat-one") return
    if (this.queue.length < 2) return

    if (this.playMode === "sequential" && this.currentIndex === this.queue.length - 1) return
    if (Date.now() - this.lastPrewarmAttemptAt < 15_000) return
    this.tryStartPrewarm(remaining, 0)
  }

  private tryStartPrewarm(remaining: number, attempt: number) {
    if (attempt >= 3 || this.backgroundMediaBusy) return

    const nextIndex =
      this.playMode === "shuffle"
        ? this.shuffleNextIndex(false)
        : this.findNextPlayableIndex(this.currentIndex, this.playMode)
    if (nextIndex === -1) return
    const nextTrack = this.queue[nextIndex]
    if (!nextTrack || nextTrack.id === this.currentMusic?.id) return
    if (this.prewarmConsumed?.trackId === nextTrack.id) return
    if (this.prewarm) {
      if (this.prewarm.trackId === nextTrack.id) return

      this.prewarmGen++
      const stale = this.prewarm
      stale.controller.abort("预热目标已变更")
      this.prewarm = null
      if (stale.path) void fileManager.removePrewarmFile(stale.path)
    }

    log.info(TAG, "触发预热：距结束 ", remaining.toFixed(1), "s，下一曲=", nextTrack.title)
    void this.startPrewarm(nextTrack, nextIndex).then((ok) => {
      if (!ok && this.prewarm === null && this.playMode === "shuffle" && this.queue.length > 2) {
        this.shuffledPlayed.add(nextTrack.id)
        log.warn(TAG, "该曲无法获取直链，本轮随机排除并尝试换一首预热:", nextTrack.title)
        this.tryStartPrewarm(remaining, attempt + 1)
      }
    })
  }

  private async startPrewarm(track: Track, index: number): Promise<boolean> {
    this.backgroundMediaBusy = true
    this.lastPrewarmAttemptAt = Date.now()
    const gen = ++this.prewarmGen
    const controller = new AbortController()
    this.prewarm = { trackId: track.id, index, url: null, path: null, ready: false, gen, controller }
    log.info(TAG, "预热开始:", track.title, "（index=", index, "）")

    const session = sessionGet<{ userid: string; token: string }>("kuw_session")
    const userQuality = settings.getQuality()
    let url: string | null = null
    try {
      const tracker =
        track.trackerAuth && track.trackerModuleId !== undefined
          ? { auth: track.trackerAuth, module_id: track.trackerModuleId, open_time: track.trackerOpenTime }
          : await this.fetchTrackerAuthFor(track, session)
      const start = Math.max(0, QUALITY_LADDER.indexOf(userQuality))
      for (let i = start; i < QUALITY_LADDER.length; i++) {
        const result = await getPlayUrl(
          this.deviceCtx,
          track.hash,
          track.albumAudioId,
          QUALITY_LADDER[i],
          session?.userid ?? "0",
          session?.token ?? "",
          tracker
        )
        if (result && result.url && result.url.length > 0) {
          url = result.url[0]
          break
        }
      }
    } catch (e) {
      log.warn(TAG, "预热获取直链异常（忽略）:", track.title, e)
    }
    if (gen !== this.prewarmGen || !this.prewarm) {
      this.backgroundMediaBusy = false
      return false
    }
    if (!url) {
      log.warn(TAG, "预热失败：未获取到直链，播放时在线加载:", track.title)
      this.prewarm = null
      this.backgroundMediaBusy = false
      return false
    }
    this.prewarm.url = url

    let path = ""
    let completed = false
    try {
      const ext = extFromUrl(url)
      path = await fileManager.beginPrewarmWrite(track.id, ext)
      const response = await request(url, {
        timeout: MEDIA_REQUEST_TIMEOUT_SECONDS,
        signal: controller.signal,
        debugLabel: "kuw-prewarm",
      })
      if (!response.ok) throw new Error(`HTTP ${response.status}`)
      const received = await fileManager.writeResponseStream(
        response,
        path,
        () => !controller.signal.aborted && gen === this.prewarmGen && this.prewarm?.gen === gen,
      )
      if (received <= 0) throw new Error("内容为空")
      if (controller.signal.aborted || gen !== this.prewarmGen || !this.prewarm) return false
      this.prewarm.path = path
      this.prewarm.ready = true
      completed = true
      log.info(TAG, "预热完成:", track.title, received, "字节 →", path.slice(-50))
    } catch (e) {
      if (isRequestAborted(e) || controller.signal.aborted) {
        log.debug(TAG, "预热已取消:", track.title)
      } else if (gen === this.prewarmGen) {
        log.debug(TAG, "预热下载失败（播放时在线加载）:", track.title, e)
      }
    } finally {
      if (!completed && path) await fileManager.removePrewarmFile(path)
      this.backgroundMediaBusy = false
    }
    return true
  }
  async pause() {
    await this.init()
    log.info(TAG, "pause")
    this.player?.pause()
    this.setState("paused")
    this.stopProgressTimer()
    this.saveProgressToStorage(this.getCurrentTime(), this.getDuration(), true)
    void this.updateNowPlayingInfo()
    void this.saveNowPlayingToStorage()
  }

  async togglePlay() {
    log.info(TAG, "togglePlay: 当前状态=", this.state)
    if (this.state === "playing") {
      await this.pause()
    } else if (this.state === "paused" || this.state === "idle") {
      await this.resume()
    } else if (this.state === "error") {

      log.info(TAG, "error 态点击播放，重试当前曲目")
      await this.playAtIndex(this.currentIndex)
    }
  }

  async resume() {
    await this.init()
    if (this.currentMusic) {
      if (this.sourceReady) {
        log.info(TAG, "resume: 源已就绪，直接播放")
        this.setState("playing")
        this.player?.play()
        this.startProgressTimer()
        void this.updateNowPlayingInfo()
        void this.saveNowPlayingToStorage()
      } else {
        log.info(TAG, "resume: 源未就绪，重新 playAtIndex 并保留断点进度:", this.savedProgress)
        await this.playAtIndex(this.currentIndex, this.savedProgress > 0 ? this.savedProgress : undefined)
      }
    } else {
      log.warn(TAG, "resume: 无当前曲目")
    }
  }

  async next() {
    if (this.queue.length === 0) {
      log.warn(TAG, "next: 队列为空")
      return
    }
    const nextIndex = this.findNextPlayableIndex(this.currentIndex, this.playMode)
    if (nextIndex === -1) {
      log.warn(TAG, "next: 队列中没有未标记不喜欢的歌曲，停止播放")
      this.pause()
      return
    }
    log.info(TAG, "next: 切到", nextIndex)
    await this.playAtIndex(nextIndex)
  }

  private findNextPlayableIndex(fromIndex: number, mode: PlayMode): number {
    if (this.queue.length === 0) return -1
    if (mode === "shuffle") return this.shuffleNextIndex(true)
    let next = fromIndex
    for (let i = 0; i < this.queue.length; i++) {
      next = nextQueueIndex(next, this.queue.length, mode)
      if (next === -1) return -1
      const track = this.queue[next]
      if (!dislikeService.isDisliked(track)) {
        return next
      }
      log.info(TAG, "跳过不喜欢曲目:", track?.title, "index=", next)
    }
    return -1
  }

  private shuffleNextIndex(allowReset: boolean): number {
    if (this.queue.length <= 1) return 0
    let candidates = this.queue
      .map((_, i) => i)
      .filter((i) => {
        const t = this.queue[i]
        return (
          i !== this.currentIndex &&
          !this.shuffledPlayed.has(t.id) &&
          !dislikeService.isDisliked(t)
        )
      })
    if (candidates.length === 0) {
      if (allowReset) {
        this.shuffledPlayed.clear()
        log.info(TAG, "随机播放已完成一轮，清空记录重新开始")
      }
      candidates = this.queue
        .map((_, i) => i)
        .filter((i) => i !== this.currentIndex && !dislikeService.isDisliked(this.queue[i]))
    }
    if (candidates.length === 0) return -1
    return candidates[Math.floor(Math.random() * candidates.length)]
  }

  async previous() {
    if (this.queue.length === 0) {
      log.warn(TAG, "previous: 队列为空")
      return
    }
    const prevIndex = this.findPreviousPlayableIndex(this.currentIndex, this.playMode)
    if (prevIndex === -1) {
      log.warn(TAG, "previous: 队列中没有未标记不喜欢的歌曲")
      return
    }
    log.info(TAG, "previous: 切到", prevIndex)
    await this.playAtIndex(prevIndex)
  }

  private findPreviousPlayableIndex(fromIndex: number, mode: PlayMode): number {
    if (this.queue.length === 0) return -1
    if (mode === "shuffle") return this.shuffleNextIndex(true)
    let prev = fromIndex
    for (let i = 0; i < this.queue.length; i++) {
      prev = previousQueueIndex(prev, this.queue.length, mode)
      if (prev === -1) return -1
      const track = this.queue[prev]
      if (!dislikeService.isDisliked(track)) {
        return prev
      }
      log.info(TAG, "上一曲跳过不喜欢曲目:", track?.title, "index=", prev)
    }
    return -1
  }

  seek(time: number) {
    const duration = this.getDuration()
    const target = Math.max(0, duration > 0 ? Math.min(duration, time) : time)
    log.info(TAG, "seek:", time, "→", target, "sourceReady=", this.sourceReady)
    if (this.player && this.sourceReady) {
      this.player.currentTime = target
    } else {
      this.pendingSeekTime = target
    }
    this.savedProgress = target
    this.saveProgressToStorage(target, duration, true)
    this.emitProgress(target, duration)
    void this.updateNowPlayingInfo()
  }

  skip(delta: number) {
    const next = this.getCurrentTime() + delta
    this.seek(next)
  }

  private setState(state: PlayerState) {
    if (this.state === state) return
    log.debug(TAG, "状态: ", this.state, "→", state)
    this.state = state
    this.listeners.forEach((l) => l.onStateChange?.(state))
  }

  private failPlayback(reason: string) {
    log.error(TAG, "播放失败:", reason)
    this.setState("error")

    this.stopProgressTimer()
    this.listeners.forEach((l) => l.onError?.(reason))
    void this.saveNowPlayingToStorage()
  }

  private handlePlaybackEnded() {
    log.info(TAG, "一首播放结束，mode=", this.playMode)
    this.savedProgress = 0
    this.pendingSeekTime = null
    if (this.currentMusic) {
      this.saveProgressToStorage(0, this.currentMusic.duration, true)
    }

    const consumed = this.prewarmConsumed
    if (consumed && consumed.trackId === this.currentMusic?.id) {
      this.prewarmConsumed = null
      if (settings.getCacheEnabled()) {
        void fileManager.commitPrewarmToCache(consumed.trackId, consumed.path)
      } else {
        void fileManager.removePrewarmFile(consumed.path)
      }
    }
    this.setState("idle")
    this.stopProgressTimer()
    if (this.playMode === "repeat-one") {
      void this.playAtIndex(this.currentIndex)
    } else if (
      this.playMode === "sequential" &&
      this.currentIndex === this.queue.length - 1
    ) {
      log.info(TAG, "顺序播放队列播放完毕，停止")
    } else {

      const prewarm = this.prewarm
      if (
        prewarm &&
        prewarm.index >= 0 &&
        prewarm.index < this.queue.length &&
        this.queue[prewarm.index].id === prewarm.trackId &&
        !dislikeService.isDisliked(this.queue[prewarm.index])
      ) {
        log.info(TAG, "播放结束，切到已预热的下一曲: index=", prewarm.index)
        void this.playAtIndex(prewarm.index)
      } else {
        void this.next()
      }
    }
  }

  private lastUploadId = ""
  private lastUploadTime = 0

  private uploadHistory(track: Track) {
    const session = sessionGet<{ userid: string; token: string }>("kuw_session")
    if (!session?.userid || !session.token) return
    const now = Date.now()
    if (track.id === this.lastUploadId && now - this.lastUploadTime < 60_000) return
    this.lastUploadId = track.id
    this.lastUploadTime = now
    const mxid = Number(track.albumAudioId) || 0
    if (!mxid) return
    void uploadPlayHistory(this.deviceCtx, session.userid, session.token, [
      { ot: Math.floor(now / 1000), op: 1, mxid, pc: 1 },
    ])
  }

  private async fetchTrackerAuthFor(
    track: Track,
    session: { userid: string; token: string } | null
  ): Promise<{ auth: string; module_id?: number; open_time?: string } | undefined> {
    if (!session?.userid || !session?.token || !track.hash || !track.albumAudioId) {
      return undefined
    }
    try {
      const list: AuthInfo[] = await getAuthList(this.deviceCtx, session.userid, session.token, [
        { hash: track.hash, mixsongid: track.albumAudioId },
      ])
      const auth = list[0]
      if (auth?.auth) {

        track.trackerAuth = auth.auth
        track.trackerModuleId = auth.module_id
        track.trackerOpenTime = auth.open_time !== undefined ? String(auth.open_time) : undefined
        log.info(TAG, "鉴权补齐成功: auth=", auth.auth.slice(0, 12), "…", "module_id=", auth.module_id, "open_time=", auth.open_time)
        return {
          auth: auth.auth,
          module_id: auth.module_id,
          open_time: auth.open_time !== undefined ? String(auth.open_time) : undefined,
        }
      }
      log.warn(TAG, "get_auth_list 未返回鉴权，走无鉴权播放")
      return undefined
    } catch (e) {
      log.warn(TAG, "鉴权补齐异常（忽略，走无鉴权播放）:", e)
      return undefined
    }
  }

  private startProgressTimer() {
    this.stopProgressTimer()
    const tick = () => {
      if (this.state === "playing" && this.player) {
        this.emitProgress(this.player.currentTime, this.player.duration)
      }
      this.progressTimer = setTimeout(tick, 500)
    }
    this.progressTimer = setTimeout(tick, 500)
  }

  private stopProgressTimer() {
    if (this.progressTimer != null) {
      clearTimeout(this.progressTimer)
      this.progressTimer = null
    }
  }

  private emitProgress(current: number, duration: number) {
    this.savedProgress = current
    this.saveProgressToStorage(current, duration, false)
    this.listeners.forEach((l) => l.onProgressChange?.(current, duration))

    if (this.state === "playing" && isFinite(duration) && duration > 0) {
      const remaining = duration - current
      if (remaining <= PREWARM_LEAD_SECONDS && remaining > 0) {
        this.maybeStartPrewarm(remaining)
      }
    }
  }

  private saveProgressToStorage(currentTime: number, duration: number, force = false) {
    if (!this.currentMusic) return
    const now = Date.now()
    if (!force && now - this.lastProgressSaveTime < 1500) return
    this.lastProgressSaveTime = now
    sessionSet(Player.STORAGE_PROGRESS_KEY, {
      trackId: this.currentMusic.id,
      currentTime,
      duration,
      updatedAt: now,
    })
  }

  private async loadLyricsFor(track: Track, gen: number) {
    try {

      let lyricId = track.lyricId
      let accesskey = track.lyricAccesskey
      if (!lyricId || !accesskey) {
        log.info(TAG, "无歌词元数据，按 hash 反查: hash=", track.hash.slice(0, 12), "…")
        const meta = await getLyricsMetaByHash(this.deviceCtx, track.hash)
        if (gen !== this.sourceGeneration) return
        if (!meta) {
          log.warn(TAG, "歌词元数据反查失败，跳过歌词加载")
          return
        }
        lyricId = meta.id
        accesskey = meta.accesskey
      }
      log.info(TAG, "获取歌词: lyricId=", lyricId, "accesskey=", accesskey.slice(0, 8), "…")
      const lyricsResult = await getLyrics(this.deviceCtx, lyricId, accesskey, "lrc")
      if (gen !== this.sourceGeneration) return
      if (lyricsResult && lyricsResult.content) {
        const decoded = decodeLyricsContent(lyricsResult.content)
        const lines = parseLrc(decoded)
        this.lyrics = lines
        log.info(TAG, "歌词加载成功:", lines.length, "行")
        this.listeners.forEach((l) => l.onLyricsChange?.(lines))
      } else {
        log.warn(TAG, "歌词为空或失败: status=", lyricsResult?.status)
      }
    } catch (e) {
      log.warn(TAG, "歌词获取异常（忽略）:", e)
    }
  }

  private async updateNowPlayingInfo() {
    const music = this.currentMusic
    if (!music) {
      MediaPlayer.nowPlayingInfo = null
      return
    }

    const build = (artwork?: UIImage): NowPlayingInfo => ({
      title: music.title,
      artist: music.artist,
      albumTitle: music.album,
      artwork,
      playbackDuration: this.getDuration(),
      elapsedPlaybackTime: this.getCurrentTime(),
      playbackRate: this.state === "playing" ? 1 : 0,
    })

    MediaPlayer.nowPlayingInfo = build()
    MediaPlayer.setAvailableCommands([
      "play",
      "pause",
      "togglePausePlay",
      "nextTrack",
      "previousTrack",
      "changePlaybackPosition",
    ])

    if (!music.coverUrl) return
    try {
      let cover = this.coverArtCache.get(music.coverUrl)
      if (cover !== undefined) {

        this.coverArtCache.delete(music.coverUrl)
        this.coverArtCache.set(music.coverUrl, cover)
      } else {
        const img = await UIImage.fromURL(music.coverUrl)

        cover = img?.preparingThumbnail({ width: 512, height: 512 }) ?? null
        this.coverArtCache.set(music.coverUrl, cover)
        while (this.coverArtCache.size > Player.MAX_COVER_ART_CACHE_ENTRIES) {
          const oldestUrl = this.coverArtCache.keys().next().value
          if (oldestUrl === undefined) break
          this.coverArtCache.delete(oldestUrl)
        }
      }

      if (cover && this.currentMusic?.id === music.id) {
        log.debug(TAG, "补写锁屏封面:", music.title, "size=", cover.width, "x", cover.height)
        MediaPlayer.nowPlayingInfo = build(cover)
      }
    } catch (e) {
      log.warn(TAG, "加载锁屏封面失败（忽略）:", e)
    }
  }

  private async saveNowPlayingToStorage() {
    const music = this.currentMusic
    if (!music) {
      sessionRemove(Player.STORAGE_NOW_PLAYING_KEY)
      return
    }

    sessionSet(Player.STORAGE_NOW_PLAYING_KEY, {
      track_id: music.id,
      title: music.title,
      artist: music.artist,
      cover_url: music.coverUrl ?? "",
      is_playing: this.state === "playing" || this.state === "loading",
      play_mode: this.playMode,
    })
  }

  private async notifyPlaybackInterrupted() {
    const now = Date.now()
    if (now - this.lastInterruptNotifyAt < Player.INTERRUPT_NOTIFY_MIN_INTERVAL) return
    this.lastInterruptNotifyAt = now

    const music = this.currentMusic
    try {
      const ok = await Notification.schedule({
        title: music?.title ?? "KUW 音乐",
        subtitle: "播放已暂停",
        body: "你的播放被其他应用的音频中断，已自动暂停，可稍后继续播放。",
        silent: true,
        interruptionLevel: "passive",
        threadIdentifier: "kuw",
        tapAction: "none",
      })
      log.info(TAG, "中断提示已发送:", ok)
    } catch (e) {
      log.warn(TAG, "发送中断提示失败（忽略）:", e)
    }
  }

  private setupMediaPlayerCommands() {
    MediaPlayer.setAvailableCommands([
      "togglePausePlay",
      "nextTrack",
      "previousTrack",
      "play",
      "pause",
    ])
    MediaPlayer.commandHandler = (command: MediaPlayerRemoteCommand) => {
      log.debug(TAG, "锁屏遥控指令:", command)
      switch (command) {
        case "play":
          void this.resume()
          break
        case "pause":
          void this.pause()
          break
        case "togglePausePlay":
          void this.togglePlay()
          break
        case "nextTrack":
          void this.next()
          break
        case "previousTrack":
          void this.previous()
          break
      }
    }
  }
}

export const player = new Player()
