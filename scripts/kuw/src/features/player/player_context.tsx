import {
  Script,
  createContext,
  useContext,
  useEffect,
  useObservable,
} from "scripting"
import { PlayMode, PlayerState, player, LyricLine } from "./player"
import { log } from "../../core/logging/logger"
import { isHomeTabVisible, onHomeTabVisibilityChange } from "../../core/config/home_tab_visibility"
import { Track, normalizeImageUrl } from "../../domain/music/models"
import { sessionGet } from "../../infrastructure/persistence/session_bus"

type PlayerStateData = {
  state: PlayerState
  currentMusic: Track | null
  queue: Track[]
  isPlaying: boolean
  playMode: PlayMode
  currentIndex: number
  lyrics: LyricLine[]
  revision: number
}

type PlayerProgressData = {
  currentTime: number
  duration: number
}

const PlayerStateContext = createContext<PlayerStateData>()
const PlayerProgressContext = createContext<PlayerProgressData>()

type NowPlayingSnap = {
  is_playing?: boolean
  track_id?: string
  title?: string
  artist?: string
  cover_url?: string
  play_mode?: PlayMode
}

function readNowPlayingSnap(): NowPlayingSnap | null {
  return sessionGet<NowPlayingSnap>("kuw_now_playing")
}

function uiSignature(): string {
  const music = player.getCurrentMusic()
  const np = readNowPlayingSnap()
  const st = player.getState()
  return [
    music?.id || np?.track_id || "",
    music?.title || np?.title || "",
    st,
    player.getPlayMode(),
    String(player.getCurrentIndex()),
    np?.is_playing ? "1" : "0",
    String(player.getQueue().length),
  ].join("|")
}

function readPlayerSnapshot(revision: number): PlayerStateData {
  const playerState = player.getState()
  const np = readNowPlayingSnap()

  const isPlaying = playerState === "playing" || playerState === "loading"

  let currentMusic = player.getCurrentMusic()
  if (!currentMusic && np?.track_id && np.title) {
    currentMusic = {
      id: np.track_id,
      hash: np.track_id.replace(/^kugou:/, ""),
      albumAudioId: "0",
      title: np.title,
      artist: np.artist || "未知歌手",
      album: "",
      duration: 0,
      coverUrl: normalizeImageUrl(np.cover_url),
      isDownloaded: false,
      addedAt: 0,
      playCount: 0,
      isFavorite: false,
      provider: "kugou",
    }
  }

  return {
    state: playerState,
    currentMusic,
    queue: player.getQueue(),
    isPlaying,
    playMode: player.getPlayMode() || np?.play_mode || "sequential",
    currentIndex: player.getCurrentIndex(),
    lyrics: player.getLyrics(),
    revision,
  }
}

export function PlayerStateProvider({ children }: { children: JSX.Element }) {
  const revision = useObservable(0)

  useEffect(() => {
    const bump = () => revision.setValue(revision.value + 1)
    let lastSig = ""

    const syncOnce = () => {
      const sig = uiSignature()
      if (sig !== lastSig) {
        lastSig = sig
        bump()
      }
    }

    syncOnce()

    const unsubscribe = player.on({
      onStateChange: (s) => {
        log.info("player_state", "状态变更:", s)
        bump()
      },
      onMusicChange: (m) => {
        log.debug("player_state", "曲目变更:", m?.title ?? "null")
        bump()
      },
      onQueueChange: bump,
      onPlayModeChange: bump,
      onLyricsChange: bump,
      onError: (message) => {
        log.error("player_state", "播放错误弹窗:", message)
        void Dialog.alert({
          title: "播放失败",
          message,
        })
      },
    })

    const removeResume = Script.onResume(() => {
      log.info("player_state", "onResume 重新同步 UI 快照")
      syncOnce()
    })

    let stopped = false
    let pollTimer: number | undefined
    const poll = () => {
      if (stopped) return
      if (!isHomeTabVisible()) {
        pollTimer = undefined
        return
      }
      syncOnce()
      pollTimer = setTimeout(poll, 1000)
    }
    pollTimer = setTimeout(poll, 1000)

    const offVisibility = onHomeTabVisibilityChange((visible) => {
      if (stopped || !visible) return
      syncOnce()
      if (pollTimer == null) {
        pollTimer = setTimeout(poll, 1000)
      }
    })

    return () => {
      stopped = true
      unsubscribe()
      removeResume()
      offVisibility()
      if (pollTimer != null) clearTimeout(pollTimer)
    }
  }, [])

  const snapshot = readPlayerSnapshot(revision.value)
  return <PlayerStateContext.Provider value={snapshot}>{children}</PlayerStateContext.Provider>
}

export function PlayerProgressProvider({ children }: { children: JSX.Element }) {
  const currentTime = useObservable(player.getCurrentTime())
  const duration = useObservable(player.getDuration())

  useEffect(() => {
    let disposed = false
    let pollTimer: number | null = null

    const apply = (current: number, dur: number) => {

      if (progressPaused) return
      const c = isFinite(current) ? Math.max(0, current) : 0
      currentTime.setValue(c)
      if (isFinite(dur) && dur > 0) {
        duration.setValue(dur)
      } else if (duration.value <= 0 && c > 0) {

        duration.setValue(Math.max(c + 30, 30))
      }
    }

    const sample = () => {
      if (progressPaused) return
      const st = player.getState()
      if (st === "playing" || st === "loading") {

        const localDur = player.getDuration()
        apply(
          player.getCurrentTime(),
          localDur > 0 ? localDur : duration.value,
        )
        return
      }
      apply(player.getCurrentTime(), player.getDuration())
    }

    log.debug("player_state", "进度初始化: current=", player.getCurrentTime(), "duration=", player.getDuration())
    sample()

    const unsubscribe = player.on({
      onMusicChange: (next) => {
        const cur = player.getCurrentTime()
        const dur = player.getDuration() || (next?.duration ?? 0)
        currentTime.setValue(cur)
        duration.setValue(dur)

        sample()
      },
      onProgressChange: (current, dur) => {
        apply(current, dur)
      },
      onStateChange: () => {
        sample()
      },
    })

    const poll = () => {
      if (disposed) return
      if (!isHomeTabVisible()) {
        pollTimer = null
        return
      }
      try {
        sample()
      } catch {

      }
      pollTimer = setTimeout(poll, 250)
    }
    pollTimer = setTimeout(poll, 250)

    const offVisibility = onHomeTabVisibilityChange((visible) => {
      if (disposed || !visible) return
      sample()
      if (pollTimer == null) {
        pollTimer = setTimeout(poll, 250)
      }
    })

    return () => {
      disposed = true
      unsubscribe()
      offVisibility()
      if (pollTimer != null) clearTimeout(pollTimer)
    }
  }, [])

  return (
    <PlayerProgressContext.Provider
      value={{ currentTime: currentTime.value, duration: duration.value }}
    >
      {children}
    </PlayerProgressContext.Provider>
  )
}

export function usePlayerState(): PlayerStateData {
  return useContext(PlayerStateContext)
}

let globalPlayerDismiss: (() => void) | null = null

export function setGlobalPlayerDismiss(fn: (() => void) | null) {
  globalPlayerDismiss = fn
}

export function dismissPlayer() {
  if (globalPlayerDismiss) {
    globalPlayerDismiss()
  }
}

export function usePlayerProgress(): PlayerProgressData {
  return useContext(PlayerProgressContext)
}

let progressPaused = false

export function setProgressPaused(paused: boolean) {
  progressPaused = paused
}
