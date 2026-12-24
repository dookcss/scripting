import {
  Button,
  Capsule,
  Device,
  EnvironmentValuesReader,
  HStack,
  Image,
  Navigation,
  ProgressView,
  RoundedRectangle,
  Slider,
  Spacer,
  Text,
  VStack,
  ZStack,
  gradient,
  modifiers,
  useCallback,
  useEffect,
  useMemo,
  useObservable,
  useRef,
  useState,
} from "scripting"
import type { Color } from "scripting"

interface LyricSyncChannel {
  readonly value: LyricSyncState
  setValue: (next: LyricSyncState) => void
  subscribe: (listener: (next: LyricSyncState) => void) => () => void
}

const INITIAL_LYRIC_SYNC: LyricSyncState = { lineIndex: -1, sungWordCount: 0 }

function createLyricSyncChannel(initial: LyricSyncState = INITIAL_LYRIC_SYNC): LyricSyncChannel {
  let current = initial
  const listeners = new Set<(next: LyricSyncState) => void>()
  return {
    get value() {
      return current
    },
    setValue(next: LyricSyncState) {
      if (
        next.lineIndex === current.lineIndex &&
        next.sungWordCount === current.sungWordCount
      ) {
        return
      }
      current = next
      for (const listener of listeners) {
        try { listener(next) } catch (_) {}
      }
    },
    subscribe(listener: (next: LyricSyncState) => void) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
  }
}
type BooleanObservable = ReturnType<typeof useObservable<boolean>>
import { SongItem, coverUrl, fetchLyric, qualitySpec } from "../core/api"
import { LyricLine, LyricSyncState, computeLyricSync, parseLyric, splitLineByWords } from "../core/lyric"
import { hasLikedSnapshot, isLiked, loadLiked, setLiked, subscribeLiked } from "../core/liked"
import {
  hasDislikeSnapshot,
  isDisliked,
  loadDislike,
  setDisliked,
  subscribeDislike,
} from "../core/dislike"
import { TapGesture } from "../core/tap-gesture"
import { SeekCoordinator, clampSliderProgress } from "../core/seek-coordinator"
import { PlaybackState, musicPlayer, normalizeVolume } from "../core/player-manager"
import { QueueSheet } from "./QueueSheet"
import { PlaybackBars } from "./PlaybackBars"
import { LYRIC_SUNG_COLOR, LYRIC_UNSUNG_COLOR, PlayerLyrics } from "./PlayerLyrics"
import { getRequestFailureMessage } from "./request-feedback"
import { useRemoteImage } from "./useRemoteImage"
import { ACCENT, heartIconName } from "./ui"
import { useViewVisible } from "./ViewActivity"

const PROGRESS_POLL_MS = 50

const PROGRESS_SLIDER_TINT: Color = "rgba(255, 255, 255, 0.85)"
const VOLUME_SLIDER_TINT: Color = "rgba(255, 255, 255, 0.72)"
const VOLUME_SYNC_EPSILON = 1e-5

function playerStateEquals(prev: PlaybackState, next: PlaybackState): boolean {
  return (
    prev.currentSong?.mid === next.currentSong?.mid &&
    prev.currentSong?.name === next.currentSong?.name &&
    prev.currentSong?.singer === next.currentSong?.singer &&
    prev.currentSong?.albumMid === next.currentSong?.albumMid &&
    prev.currentSong?.songId === next.currentSong?.songId &&
    prev.isPlaying === next.isPlaying &&
    prev.isBuffering === next.isBuffering &&
    prev.error === next.error &&
    prev.hasPrevious === next.hasPrevious &&
    prev.hasNext === next.hasNext &&
    prev.actualQuality === next.actualQuality &&
    prev.qualityDegraded === next.qualityDegraded &&
    prev.qualityNote === next.qualityNote
  )
}

export function PlayerView({ song: initialSong }: { song?: SongItem }) {
  const [state, setState] = useState<PlaybackState>(() => musicPlayer.getState())
  const likedObs = useObservable(false)
  const dislikedObs = useObservable(false)

  const [showLyric, setShowLyric] = useState(false)
  const [lyricLines, setLyricLines] = useState<LyricLine[]>([])
  const [lyricLoading, setLyricLoading] = useState(false)
  const [lyricError, setLyricError] = useState<string | null>(null)
  const [lyricReload, setLyricReload] = useState(0)
  const activeLyricRef = useRef<LyricSyncChannel | null>(null)
  if (!activeLyricRef.current) activeLyricRef.current = createLyricSyncChannel(INITIAL_LYRIC_SYNC)
  const activeLyricObs = activeLyricRef.current

  const song = state.currentSong ?? initialSong ?? null
  const albumCoverUrl = song?.albumMid ? coverUrl(song.albumMid) : ""
  const cover = useRemoteImage(albumCoverUrl)

  useEffect(() => {
    return musicPlayer.subscribe(next => {
      setState(prev => (playerStateEquals(prev, next) ? prev : next))
    })
  }, [])

  useEffect(() => {
    likedObs.setValue(song?.mid ? isLiked(song.mid) : false)
  }, [song?.mid])

  useEffect(() => {
    dislikedObs.setValue(isDisliked(song?.songId))
  }, [song?.songId])

  const songIdRef = useRef<string | null>(null)
  songIdRef.current = song?.songId ? String(song.songId) : null

  const songRef = useRef<SongItem | null>(null)
  songRef.current = song

  const likeBusyRef = useRef(false)

  const dislikeBusyRef = useRef(false)

  const songMidRef = useRef<string | null>(null)
  songMidRef.current = song?.mid ?? null

  useEffect(() => {
    return subscribeLiked(() => {
      const mid = songMidRef.current
      likedObs.setValue(mid ? isLiked(mid) : false)
    })
  }, [])

  useEffect(() => {
    return subscribeDislike(() => {
      dislikedObs.setValue(isDisliked(songIdRef.current))
    })
  }, [])

  useEffect(() => {
    if (!song?.songId) return
    if (hasDislikeSnapshot()) return
    void loadDislike()
  }, [song?.songId])

  useEffect(() => {
    if (!song?.mid) return
    if (hasLikedSnapshot()) return
    void loadLiked()
  }, [song?.mid])

  useEffect(() => {
    if (!song?.mid) return

    let cancelled = false
    setLyricLoading(true)
    setLyricError(null)
    setLyricLines([])

    fetchLyric(song.mid, song.songId)
      .then(result => {
        if (cancelled) return
        setLyricLines(parseLyric(result.text, result.format))
        setLyricLoading(false)
      })
      .catch(err => {
        if (cancelled) return
        setLyricError(getRequestFailureMessage(err, "歌词暂未加载，请稍后再试。"))
        setLyricLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [song?.mid, lyricReload])

  useEffect(() => {

    if (!initialSong) return
    const current = musicPlayer.getState().currentSong
    if (current?.mid !== initialSong.mid) {
      void musicPlayer.playSong(initialSong)
    }
  }, [initialSong?.mid])

  const isThisSong = !!song && state.currentSong?.mid === song.mid

  const qualityLabel =
    isThisSong && state.actualQuality ? qualitySpec(state.actualQuality).label : ""
  const playing = isThisSong && state.isPlaying
  const buffering = isThisSong && state.isBuffering

  const handleLyricSync = useCallback((nextSync: LyricSyncState) => {
    activeLyricObs.setValue(nextSync)
  }, [])

  const handleToggle = useCallback(() => {
    void Haptics.transient(0.6, 0.4).catch(() => {})
    musicPlayer.togglePlayPause()
  }, [])

  const hasPreviousRef = useRef(state.hasPrevious)
  hasPreviousRef.current = state.hasPrevious
  const handlePrevious = useCallback(() => {
    if (!hasPreviousRef.current) return
    void Haptics.transient(0.5, 0.5).catch(() => {})
    musicPlayer.previous()
  }, [])

  const hasNextRef = useRef(state.hasNext)
  hasNextRef.current = state.hasNext
  const handleNext = useCallback(() => {
    if (!hasNextRef.current) return
    void Haptics.transient(0.5, 0.5).catch(() => {})
    musicPlayer.next()
  }, [])

  const handleExpandLyric = useCallback(() => setShowLyric(true), [])
  const handleCollapseLyric = useCallback(() => setShowLyric(false), [])
  const handleRetryLyric = useCallback(() => setLyricReload(v => v + 1), [])

  async function handleToggleLike() {
    const current = songRef.current
    if (!current?.mid) return

    if (likeBusyRef.current) return
    const targetMid = current.mid
    const wasLiked = isLiked(targetMid)
    likeBusyRef.current = true
    const result = await setLiked(current, !wasLiked).finally(() => {
      likeBusyRef.current = false
    })
    if (songMidRef.current !== targetMid) return
    if (result.ok) {
      likedObs.setValue(result.liked)

      void Haptics.transient(result.liked ? 0.7 : 0.4, 0.5).catch(() => {})
      return
    }

    void Haptics.transient(1, 1).catch(() => {})
    await Dialog.alert({ title: "收藏失败", message: result.message })
  }

  async function handleMarkDislike() {
    const current = songRef.current
    if (!current?.songId) {
      void Haptics.transient(1, 1).catch(() => {})
      await Dialog.alert({ title: "无法标记", message: "这首歌缺少数字 id，暂不能标记不喜欢" })
      return
    }

    if (dislikeBusyRef.current) return

    const targetSongId = String(current.songId)
    const next = !isDisliked(targetSongId)
    dislikeBusyRef.current = true

    try {
      const result = await setDisliked(current, next)

      if (songIdRef.current !== targetSongId) return

      if (result.ok) {
        dislikedObs.setValue(result.disliked)
        void Haptics.transient(result.disliked ? 0.8 : 0.5, 0.5).catch(() => {})
        return
      }

      void Haptics.transient(1, 1).catch(() => {})
      await Dialog.alert({
        title: next ? "标记不喜欢失败" : "取消不喜欢失败",
        message: result.message,
      })
    } finally {
      dislikeBusyRef.current = false
    }
  }

  const tapRef = useRef<TapGesture | null>(null)
  if (!tapRef.current) {
    tapRef.current = new TapGesture({
      onSingle: () => void handleToggleLike(),
      onDouble: () => void handleMarkDislike(),

      isStillValid: () => Boolean(songRef.current?.mid),
    })
  }

  const handleHeartTap = useCallback(() => {
    const gesture = tapRef.current
    if (!gesture) return
    const kind = gesture.tap()
    if (kind === "single-pending") {

      void Haptics.transient(0.3, 0.3).catch(() => {})
    } else if (kind === "double") {
      void Haptics.transient(0.5, 0.6).catch(() => {})
    }
  }, [])

  useEffect(() => {
    return () => {
      tapRef.current?.cancelPending()
    }
  }, [song?.mid])

  useEffect(() => {
    return () => {
      tapRef.current?.dispose()
      tapRef.current = null
    }
  }, [])

  const openQueue = useCallback(() => {
    Navigation.present({
      element: <QueueSheet />,
      modalPresentationStyle: "pageSheet",
    })
  }, [])

  return (
    <EnvironmentValuesReader keys={["dynamicTypeSize"]}>
      {values => {

        const isLargeType = String(values.dynamicTypeSize).startsWith("accessibility")
        return (
          <VStack
            spacing={0}
            modifiers={modifiers()
              .frame({ maxWidth: "infinity", maxHeight: "infinity" })
              .background(<AmbientBackground cover={cover} coverKey={albumCoverUrl} dimmed={showLyric} />)

              .safeAreaInset({
                bottom: {
                  spacing: 0,
                  content: (
                    <ControlBar
                      songMid={song?.mid ?? ""}
                      isPlayerPlaying={state.isPlaying}
                      lyricLines={lyricLines}
                      onLyricSync={handleLyricSync}
                      playing={playing}
                      buffering={buffering}
                      canPlay={!!song}
                      hasPrevious={state.hasPrevious}
                      hasNext={state.hasNext}
                      onToggle={handleToggle}
                      onPrevious={handlePrevious}
                      onNext={handleNext}
                      likedObs={likedObs}
                      dislikedObs={dislikedObs}
                      onHeartTap={handleHeartTap}
                      onOpenQueue={openQueue}
                    />
                  ),
                },
              })}
          >
            <VStack
              spacing={showLyric ? 8 : isLargeType ? 14 : 18}
              modifiers={modifiers()
                .frame({ maxWidth: "infinity", maxHeight: "infinity" })
                .padding({ horizontal: 24, top: 22, bottom: 8 })}
            >

              <VStack spacing={4} modifiers={modifiers().frame({ maxWidth: "infinity" })}>
                <Text font="title2" bold foregroundStyle="white" lineLimit={2} multilineTextAlignment="center">
                  {song?.name ?? "未在播放"}
                </Text>
                <Text font="subheadline" foregroundStyle="rgba(255, 255, 255, 0.72)" lineLimit={1} multilineTextAlignment="center">
                  {song?.singer ?? "从列表里选一首开始"}
                </Text>
                {qualityLabel ? (
                  <HStack spacing={4} modifiers={modifiers().padding({ top: 2 })}>
                    <QualityBadge
                      label={qualityLabel}
                      degraded={state.qualityDegraded}
                      note={state.qualityNote}
                    />
                  </HStack>
                ) : null}
              </VStack>

              {showLyric ? (
                <LyricPanel
                  lines={lyricLines}
                  activeLyricObs={activeLyricObs}
                  loading={lyricLoading}
                  error={lyricError}
                  onRetry={handleRetryLyric}
                  onCollapse={handleCollapseLyric}
                />
              ) : (
                <VStack spacing={14} modifiers={modifiers().frame({ maxWidth: "infinity" })}>
                  <CoverArea
                    cover={cover}
                    isLargeType={isLargeType}
                    loading={!song}
                    buffering={buffering}
                    onTap={handleExpandLyric}
                  />
                  <LyricSnippetHost
                    lines={lyricLines}
                    activeLyricObs={activeLyricObs}
                    loading={lyricLoading}
                    error={lyricError}
                    onTap={handleExpandLyric}
                  />
                  <HStack modifiers={modifiers().padding({ top: 6, bottom: 6 })}>
                    <PlaybackBars active={playing} />
                  </HStack>
                </VStack>
              )}

              {state.error ? (
                <Text font="caption" foregroundStyle={ACCENT} lineLimit={2} multilineTextAlignment="center">
                  {state.error}
                </Text>
              ) : null}

              {showLyric ? null : <Spacer minLength={4} />}
            </VStack>
          </VStack>
        )
      }}
    </EnvironmentValuesReader>
  )
}

function QualityBadge({
  label,
  degraded,
  note,
}: {
  label: string
  degraded: boolean
  note: string
}) {
  return (
    <HStack
      spacing={2}
      modifiers={modifiers()
        .accessibilityLabel(degraded ? `${label}，${note}` : `音质 ${label}`)
        .padding({ horizontal: 6, vertical: 2 })
        .background(
          <RoundedRectangle
            cornerRadius={4}
            style="continuous"
            modifiers={modifiers().foregroundStyle(
              degraded ? ACCENT : "rgba(255, 255, 255, 0.16)",
            )}
          />,
        )}
    >
      <Image
        systemName={degraded ? "exclamationmark.triangle.fill" : "waveform"}
        font="caption2"
        foregroundStyle={degraded ? "white" : "rgba(255, 255, 255, 0.70)"}
      />
      <Text font="caption2" foregroundStyle={degraded ? "white" : "rgba(255, 255, 255, 0.85)"}>
        {label}
      </Text>
    </HStack>
  )
}

const AMBIENT_BLUR_CACHE_MAX = 16
const ambientBlurCache = new Map<string, UIImage>()

function getBlurredAmbientCover(cover: UIImage, cacheKey: string): UIImage {
  if (cacheKey) {
    const cached = ambientBlurCache.get(cacheKey)
    if (cached) {
      ambientBlurCache.delete(cacheKey)
      ambientBlurCache.set(cacheKey, cached)
      return cached
    }
  }
  const thumb = cover.preparingThumbnail({ width: 72, height: 72 }) ?? cover
  const blurred = thumb.blurred(16) ?? thumb
  if (cacheKey) {
    if (ambientBlurCache.size >= AMBIENT_BLUR_CACHE_MAX) {
      const oldest = ambientBlurCache.keys().next().value
      if (oldest) ambientBlurCache.delete(oldest)
    }
    ambientBlurCache.set(cacheKey, blurred)
  }
  return blurred
}

export function AmbientBackground({
  cover,
  coverKey = "",
  dimmed = false,
}: {
  cover: UIImage | null
  coverKey?: string
  dimmed?: boolean
}) {
  const blurredCover = useMemo(() => {
    if (!cover) return null
    return getBlurredAmbientCover(cover, coverKey)
  }, [cover, coverKey])

  if (!blurredCover) {
    return (
      <ZStack
        modifiers={modifiers()
          .frame({ maxWidth: "infinity", maxHeight: "infinity" })
          .clipped(true)
          .ignoresSafeArea(true)}
      >
        <HStack
          modifiers={modifiers()
            .frame({ maxWidth: "infinity", maxHeight: "infinity" })
            .background("black")}
        />
        <HStack
          modifiers={modifiers()
            .frame({ maxWidth: "infinity", maxHeight: "infinity" })
            .background(
              gradient("linear", {
                colors: ["#1c1c1e", "#121212", "#0a0a0c"],
                startPoint: "top",
                endPoint: "bottom",
              }),
            )}
        />
      </ZStack>
    )
  }

  const bgWidth = Device.screen.width * 1.5
  const bgHeight = Device.screen.height * 1.2

  return (
    <ZStack
      modifiers={modifiers()
        .frame({ maxWidth: "infinity", maxHeight: "infinity" })
        .clipped(true)
        .ignoresSafeArea(true)}
    >

      <HStack
        modifiers={modifiers()
          .frame({ maxWidth: "infinity", maxHeight: "infinity" })
          .background("black")}
      />

      <Image
        image={blurredCover}
        resizable={true}
        modifiers={modifiers()
          .frame({ width: bgWidth, height: bgHeight })
          .scaleToFill(true)
          .opacity(dimmed ? 0.45 : 0.7)}
      />

      <HStack
        modifiers={modifiers()
          .frame({ maxWidth: "infinity", maxHeight: "infinity" })
          .background(
            gradient("linear", {
              colors: [
                "rgba(0,0,0,0.65)",
                dimmed ? "rgba(0,0,0,0.52)" : "rgba(0,0,0,0.28)",
                "rgba(0,0,0,0.76)",
              ],
              startPoint: "top",
              endPoint: "bottom",
            }),
          )}
      />
    </ZStack>
  )
}

function LyricPanel({
  lines,
  activeLyricObs,
  loading,
  error,
  onRetry,
  onCollapse,
}: {
  lines: LyricLine[]
  activeLyricObs: LyricSyncChannel
  loading: boolean
  error: string | null
  onRetry: () => void
  onCollapse: () => void
}) {
  const [sync, setSync] = useState<LyricSyncState>(() => activeLyricObs.value)
  useEffect(() => {
    setSync(activeLyricObs.value)
    return activeLyricObs.subscribe(next => setSync(next))
  }, [activeLyricObs])
  return (
    <PlayerLyrics
      lines={lines}
      activeIndex={sync.lineIndex}
      sungWordCount={sync.sungWordCount}
      loading={loading}
      error={error}
      onRetry={onRetry}
      onCollapse={onCollapse}
    />
  )
}

function LyricSnippetHost({
  lines,
  activeLyricObs,
  loading,
  error,
  onTap,
}: {
  lines: LyricLine[]
  activeLyricObs: LyricSyncChannel
  loading: boolean
  error: string | null
  onTap: () => void
}) {
  const [sync, setSync] = useState<LyricSyncState>(() => activeLyricObs.value)
  useEffect(() => {
    setSync(activeLyricObs.value)
    return activeLyricObs.subscribe(next => setSync(next))
  }, [activeLyricObs])
  return (
    <LyricSnippet
      lines={lines}
      activeIndex={sync.lineIndex}
      sungWordCount={sync.sungWordCount}
      loading={loading}
      error={error}
      onTap={onTap}
    />
  )
}

function LyricSnippet({
  lines,
  activeIndex,
  sungWordCount,
  loading,
  error,
  onTap,
}: {
  lines: LyricLine[]
  activeIndex: number
  sungWordCount: number
  loading: boolean
  error: string | null
  onTap: () => void
}) {
  const hasLines = lines.length > 0

  if (loading && !hasLines) {
    return (
      <Button action={onTap} modifiers={modifiers().buttonStyle("plain")}>
        <VStack
          alignment="center"
          modifiers={modifiers()
            .frame({ maxWidth: "infinity", height: 104 })
            .padding({ horizontal: 20 })}
        >
          <Text font="subheadline" foregroundStyle="rgba(255, 255, 255, 0.45)">
            歌词加载中…
          </Text>
        </VStack>
      </Button>
    )
  }

  if (!hasLines) {
    return (
      <Button action={onTap} modifiers={modifiers().buttonStyle("plain")}>
        <VStack
          alignment="center"
          modifiers={modifiers()
            .frame({ maxWidth: "infinity", height: 104 })
            .padding({ horizontal: 20 })}
        >
          <Text font="subheadline" foregroundStyle="rgba(255, 255, 255, 0.45)">
            {error ? "歌词加载失败，轻点查看" : "暂无歌词，轻点查看"}
          </Text>
        </VStack>
      </Button>
    )
  }

  let prevText = ""
  let currText = ""
  let nextText1 = ""
  let nextText2 = ""

  if (activeIndex < 0) {

    currText = "♪ 前奏"
    nextText1 = lines[0]?.text || ""
    nextText2 = lines[1]?.text || ""
  } else {

    let p = activeIndex - 1
    while (p >= 0 && !lines[p]?.text?.trim()) p--
    prevText = p >= 0 ? lines[p].text : ""

    currText = lines[activeIndex]?.text || "♪"

    let n1 = activeIndex + 1
    while (n1 < lines.length && !lines[n1]?.text?.trim()) n1++
    nextText1 = n1 < lines.length ? lines[n1].text : ""

    let n2 = n1 + 1
    while (n2 < lines.length && !lines[n2]?.text?.trim()) n2++
    nextText2 = n2 < lines.length ? lines[n2].text : ""
  }

  return (
    <Button action={onTap} modifiers={modifiers().buttonStyle("plain")}>
      <VStack
        alignment="center"
        spacing={5}
        modifiers={modifiers()
          .frame({ maxWidth: "infinity", height: 104 })
          .padding({ horizontal: 24 })
          .contentShape({ kind: "interaction", shape: { type: "rect", cornerRadius: 14 } })}
      >

        <Text
          font="caption"
          foregroundStyle="rgba(255, 255, 255, 0.32)"
          lineLimit={1}
          multilineTextAlignment="center"
        >
          {prevText || " "}
        </Text>

        {(() => {
          const activeLine = activeIndex >= 0 ? lines[activeIndex] : undefined
          if (activeLine && activeLine.text.trim().length > 0) {
            const { sung, unsung } = splitLineByWords(activeLine, sungWordCount)
            const segs: Array<{ content: string; foregroundColor: Color }> = []
            if (sung) segs.push({ content: sung, foregroundColor: LYRIC_SUNG_COLOR })
            if (unsung) segs.push({ content: unsung, foregroundColor: LYRIC_UNSUNG_COLOR })
            if (segs.length > 0) {
              return (
                <Text
                  styledText={{
                    font: "body",
                    bold: true,
                    paragraphStyle: { alignment: "center", lineBreakMode: "byTruncatingTail" },
                    content: segs,
                  }}
                  lineLimit={1}
                  multilineTextAlignment="center"
                />
              )
            }
          }
          return (
            <Text
              font="body"
              bold={true}
              foregroundStyle="white"
              lineLimit={1}
              multilineTextAlignment="center"
            >
              {currText}
            </Text>
          )
        })()}

        <Text
          font="subheadline"
          foregroundStyle="rgba(255, 255, 255, 0.52)"
          lineLimit={1}
          multilineTextAlignment="center"
        >
          {nextText1 || " "}
        </Text>

        <Text
          font="caption"
          foregroundStyle="rgba(255, 255, 255, 0.28)"
          lineLimit={1}
          multilineTextAlignment="center"
        >
          {nextText2 || " "}
        </Text>
      </VStack>
    </Button>
  )
}

function CoverArea({
  cover,
  isLargeType,
  loading,
  buffering,
  onTap,
}: {
  cover: UIImage | null
  isLargeType: boolean
  loading: boolean
  buffering: boolean
  onTap: () => void
}) {
  const size = isLargeType ? 180 : 315

  return (
    <HStack modifiers={modifiers().frame({ maxWidth: "infinity" })}>
      <HStack
        modifiers={modifiers()
          .accessibilityLabel("查看歌词")
          .onTapGesture(onTap)
          .frame({ width: size, height: size })
          .background(
            <RoundedRectangle
              cornerRadius={22}
              style="continuous"
              modifiers={modifiers().foregroundStyle("secondarySystemBackground")}
            />,
          )
          .overlay(
            <RoundedRectangle
              cornerRadius={22}
              style="continuous"
              modifiers={modifiers().foregroundStyle("clear").border("separator")}
            />,
          )
          .clipShape({ type: "rect", cornerRadius: 22, style: "continuous" })}
      >
        {cover ? (
          <Image
            image={cover}
            resizable={true}
            scaleToFit={true}
            modifiers={modifiers().frame({ width: size, height: size })}
          />
        ) : loading || buffering ? (
          <ProgressView progressViewStyle="circular" modifiers={modifiers().controlSize("regular")} />
        ) : (
          <Image systemName="music.note" font="largeTitle" foregroundStyle="tertiaryLabel" />
        )}
      </HStack>
    </HStack>
  )
}

function heartLabel(liked: boolean, disliked: boolean): string {
  if (liked) return "取消喜欢"
  if (disliked) return "已标记不喜欢，双击取消"
  return "喜欢，双击标记不喜欢"
}

function ProgressStrip({
  songMid,
  isPlayerPlaying,
  lyricLines,
  onLyricSync,
}: {
  songMid: string
  isPlayerPlaying: boolean
  lyricLines: LyricLine[]
  onLyricSync: (sync: LyricSyncState) => void
}) {

  const visible = useViewVisible()
  const [progress, setProgress] = useState(() => musicPlayer.getProgress())
  const [isSeeking, setIsSeeking] = useState(false)
  const [scrubSecond, setScrubSecond] = useState<number | null>(null)
  const dragObs = useObservable(clampSliderProgress(progress.currentTime, progress.duration))
  const lyricLinesRef = useRef(lyricLines)
  lyricLinesRef.current = lyricLines
  const onLyricSyncRef = useRef(onLyricSync)
  onLyricSyncRef.current = onLyricSync
  const lastSyncRef = useRef<LyricSyncState>({ lineIndex: -2, sungWordCount: -1 })

  const syncLyric = (timeSeconds: number) => {

    const lines = lyricLinesRef.current
    const leadSec = lines.length > 0 && lines[0]?.exactWords ? 0.12 : 0.18
    const syncTime = Math.max(0, timeSeconds + leadSec)
    const next = computeLyricSync(lines, syncTime)
    if (
      next.lineIndex === lastSyncRef.current.lineIndex &&
      next.sungWordCount === lastSyncRef.current.sungWordCount
    ) {
      return
    }
    lastSyncRef.current = next
    onLyricSyncRef.current(next)
  }

  const coordinatorRef = useRef<SeekCoordinator | null>(null)
  if (!coordinatorRef.current) {
    coordinatorRef.current = new SeekCoordinator(
      {
        getValue: () => dragObs.value,
        setValue: value => dragObs.setValue(value),
      },
      {
        onScrub: (value, crossedSecond) => {
          syncLyric(value)
          if (crossedSecond) {
            setScrubSecond(Math.floor(value))
            void Haptics.transient(0.3, 0.3).catch(() => {})
          }
        },
        onCommitSeek: target => {
          musicPlayer.seek(target)
          const next = musicPlayer.getProgress()
          setScrubSecond(null)
          setProgress(next)
          syncLyric(next.currentTime)
          return clampSliderProgress(next.currentTime, next.duration)
        },
        onSeekingChanged: seeking => {
          setIsSeeking(seeking)
          if (!seeking) {
            setScrubSecond(null)
          }
        },
        onCancelSeek: () => {
          setScrubSecond(null)
        },
      },
    )
  }

  useEffect(() => {
    const onObsChange = (nextValue: number) => {
      coordinatorRef.current?.handleObservableChange(nextValue)
    }
    dragObs.subscribe(onObsChange)
    return () => {
      dragObs.unsubscribe(onObsChange)
    }
  }, [dragObs])

  useEffect(() => {
    return () => {
      coordinatorRef.current?.dispose()
      coordinatorRef.current = null
    }
  }, [])

  useEffect(() => {
    const next = musicPlayer.getProgress()
    coordinatorRef.current?.reset(clampSliderProgress(next.currentTime, next.duration))
    setScrubSecond(null)
    setProgress(next)
  }, [songMid])

  useEffect(() => {
    const tick = () => {
      const coordinator = coordinatorRef.current
      if (!coordinator || coordinator.isSeeking) return
      const next = musicPlayer.getProgress()
      syncLyric(next.currentTime)
      coordinator.syncFromPlayer(clampSliderProgress(next.currentTime, next.duration))
      setProgress(prev =>
        Math.floor(prev.currentTime) === Math.floor(next.currentTime) &&
        Math.floor(prev.duration) === Math.floor(next.duration)
          ? prev
          : next,
      )
    }
    tick()
    if (!isPlayerPlaying || !visible) return
    const timer = setInterval(tick, PROGRESS_POLL_MS)
    return () => clearInterval(timer)
  }, [songMid, isPlayerPlaying, visible])

  useEffect(() => {
    const coordinator = coordinatorRef.current
    lastSyncRef.current = { lineIndex: -2, sungWordCount: -1 }
    const time = coordinator?.isSeeking ? coordinator.currentTarget : musicPlayer.getProgress().currentTime
    syncLyric(time)
  }, [lyricLines])

  const duration = progress.duration
  const sliderMax = duration > 0 ? duration : 1
  const currentTime = isSeeking ? (scrubSecond ?? dragObs.value) : progress.currentTime

  return (
    <VStack spacing={10} modifiers={modifiers().frame({ maxWidth: "infinity" })}>
      <Slider
        value={dragObs}
        min={0}
        max={sliderMax}
        step={1}
        onEditingChanged={editing => {
          coordinatorRef.current?.handleEditingChanged(editing)
        }}
        accessibilityLabel="播放进度"
        modifiers={modifiers().tint(PROGRESS_SLIDER_TINT)}
      />

      <HStack spacing={0} modifiers={modifiers().frame({ maxWidth: "infinity" })}>
        <Text font="caption2" foregroundStyle="rgba(255, 255, 255, 0.65)">
          {formatTime(currentTime)}
        </Text>
        <Spacer />
        <Text font="caption2" foregroundStyle="rgba(255, 255, 255, 0.45)">
          {duration > 0 ? formatTime(duration) : "--:--"}
        </Text>
      </HStack>
    </VStack>
  )
}

function ControlBar({
  songMid,
  isPlayerPlaying,
  lyricLines,
  onLyricSync,
  playing,
  buffering,
  canPlay,
  hasPrevious,
  hasNext,
  onToggle,
  onPrevious,
  onNext,
  likedObs,
  dislikedObs,
  onHeartTap,
  onOpenQueue,
}: {
  songMid: string
  isPlayerPlaying: boolean
  lyricLines: LyricLine[]
  onLyricSync: (sync: LyricSyncState) => void
  playing: boolean
  buffering: boolean
  canPlay: boolean
  hasPrevious: boolean
  hasNext: boolean
  likedObs: BooleanObservable
  dislikedObs: BooleanObservable
  onToggle: () => void
  onPrevious: () => void
  onNext: () => void
  onHeartTap: () => void
  onOpenQueue: () => void
}) {
  return (
    <VStack
      spacing={10}
      modifiers={modifiers()
        .frame({ maxWidth: "infinity" })
        .padding({ horizontal: 20, top: 10, bottom: 32 })

        .environments({ colorScheme: "dark" })}
    >
      <ProgressStrip
        songMid={songMid}
        isPlayerPlaying={isPlayerPlaying}
        lyricLines={lyricLines}
        onLyricSync={onLyricSync}
      />

      <HStack
        spacing={0}
        alignment="center"
        modifiers={modifiers()
          .frame({ maxWidth: "infinity" })
          .padding({ horizontal: 8 })}
      >
        <IconAction
          systemName="list.bullet"
          label="播放列表"
          badgeText={null}
          enabled={true}
          action={onOpenQueue}
        />

        <Spacer />

        <TransportButton
          systemName="backward.fill"
          label="上一首"
          enabled={hasPrevious}
          action={onPrevious}
        />

        <Spacer />

        <Button action={onToggle} modifiers={modifiers().buttonStyle("plain")}>
          <HStack
            modifiers={modifiers()
              .accessibilityLabel(playing || buffering ? "暂停" : "播放")
              .frame({ width: 62, height: 62 })
              .background(
                <Capsule modifiers={modifiers().foregroundStyle(canPlay ? ACCENT : "rgba(255, 255, 255, 0.18)")} />,
              )
              .contentShape("circle")}
          >
            {buffering ? (
              <ProgressView progressViewStyle="circular" modifiers={modifiers().controlSize("regular")} />
            ) : (
              <Image
                systemName={playing ? "pause.fill" : "play.fill"}
                font="title"
                foregroundStyle={canPlay ? "white" : "rgba(255, 255, 255, 0.40)"}
              />
            )}
          </HStack>
        </Button>

        <Spacer />

        <TransportButton
          systemName="forward.fill"
          label="下一首"
          enabled={hasNext}
          action={onNext}
        />

        <Spacer />

        <HeartAction
          likedObs={likedObs}
          dislikedObs={dislikedObs}
          canPlay={canPlay}
          onTap={onHeartTap}
        />
      </HStack>

      <VolumeControl />
    </VStack>
  )
}

function HeartAction({
  likedObs,
  dislikedObs,
  canPlay,
  onTap,
}: {
  likedObs: BooleanObservable
  dislikedObs: BooleanObservable
  canPlay: boolean
  onTap: () => void
}) {
  const [liked, setLiked] = useState(() => likedObs.value)
  const [disliked, setDisliked] = useState(() => dislikedObs.value)

  useEffect(() => {
    setLiked(likedObs.value)
    const onLikedChange = (next: boolean) => setLiked(next)
    likedObs.subscribe(onLikedChange)
    return () => {
      likedObs.unsubscribe(onLikedChange)
    }
  }, [likedObs])

  useEffect(() => {
    setDisliked(dislikedObs.value)
    const onDislikedChange = (next: boolean) => setDisliked(next)
    dislikedObs.subscribe(onDislikedChange)
    return () => {
      dislikedObs.unsubscribe(onDislikedChange)
    }
  }, [dislikedObs])

  return (
    <IconAction
      systemName={heartIconName(liked, disliked)}
      label={heartLabel(liked, disliked)}
      badgeText={null}
      tint={liked ? ACCENT : disliked ? "rgba(255, 149, 0, 0.95)" : "rgba(255, 255, 255, 0.85)"}
      enabled={canPlay}
      action={onTap}
    />
  )
}

function volumeIconName(volume: number): string {
  if (volume <= 0) return "speaker.slash.fill"
  if (volume < 0.34) return "speaker.wave.1.fill"
  if (volume < 0.67) return "speaker.wave.2.fill"
  return "speaker.wave.3.fill"
}

function VolumeControl() {
  const visible = useViewVisible()
  const volumeObs = useObservable(() => musicPlayer.getVolume())
  const [iconName, setIconName] = useState(() => volumeIconName(volumeObs.value))
  const isEditingRef = useRef(false)
  const isCommittingSelfRef = useRef(false)
  const expectedSyncRef = useRef<number | null>(null)
  const lastCommittedRef = useRef<number>(volumeObs.value)

  const applyIcon = useCallback((value: number) => {
    const nextIcon = volumeIconName(value)
    setIconName(prev => (prev === nextIcon ? prev : nextIcon))
  }, [])

  const syncFromPlayer = useCallback(() => {
    if (isEditingRef.current) return
    const latest = musicPlayer.getVolume()
    lastCommittedRef.current = latest
    if (Math.abs(latest - volumeObs.value) >= VOLUME_SYNC_EPSILON) {
      expectedSyncRef.current = latest
      volumeObs.setValue(latest)
    }
    applyIcon(latest)
  }, [applyIcon, volumeObs])

  const commitVolume = useCallback((value: number) => {
    const normalized = normalizeVolume(value, lastCommittedRef.current)
    lastCommittedRef.current = normalized
    applyIcon(normalized)
    isCommittingSelfRef.current = true
    try {
      musicPlayer.setVolume(normalized)
    } finally {
      isCommittingSelfRef.current = false
    }
  }, [applyIcon])

  useEffect(() => {
    const onObsChange = (nextValue: number) => {
      if (expectedSyncRef.current !== null) {
        const expected = expectedSyncRef.current
        expectedSyncRef.current = null
        if (Math.abs(nextValue - expected) < VOLUME_SYNC_EPSILON) {
          applyIcon(expected)
          return
        }
      }
      commitVolume(nextValue)
    }
    volumeObs.subscribe(onObsChange)
    return () => {
      volumeObs.unsubscribe(onObsChange)
      if (isEditingRef.current) {
        isEditingRef.current = false
        commitVolume(volumeObs.value)
      }
    }
  }, [applyIcon, commitVolume, volumeObs])

  useEffect(() => {
    return musicPlayer.subscribeVolume(next => {
      if (isEditingRef.current || isCommittingSelfRef.current) return
      lastCommittedRef.current = next
      if (Math.abs(next - volumeObs.value) >= VOLUME_SYNC_EPSILON) {
        expectedSyncRef.current = next
        volumeObs.setValue(next)
      }
      applyIcon(next)
    })
  }, [applyIcon, volumeObs])

  useEffect(() => {
    if (visible) syncFromPlayer()
  }, [syncFromPlayer, visible])

  return (
    <HStack spacing={8} modifiers={modifiers().frame({ maxWidth: "infinity" })}>
      <Image
        systemName={iconName}
        font="caption"
        foregroundStyle="rgba(255, 255, 255, 0.50)"
        modifiers={modifiers().frame({ width: 18 })}
      />
      <Slider
        value={volumeObs}
        min={0}
        max={1}
        step={0.01}
        onEditingChanged={editing => {
          isEditingRef.current = editing
          if (!editing) {
            commitVolume(volumeObs.value)
          }
        }}
        accessibilityLabel="音量"
        modifiers={modifiers().tint(VOLUME_SLIDER_TINT)}
      />
    </HStack>
  )
}

function TransportButton({
  systemName,
  label,
  enabled,
  action,
}: {
  systemName: string
  label: string
  enabled: boolean
  action: () => void
}) {
  return (
    <Button
      action={() => {
        if (enabled) action()
      }}
      modifiers={modifiers().buttonStyle("plain")}
    >
      <HStack
        modifiers={modifiers()
          .accessibilityLabel(label)
          .frame({ width: 40, height: 40 })
          .contentShape("circle")}
      >
        <Image
          systemName={systemName}
          font="body"
          foregroundStyle={enabled ? "rgba(255, 255, 255, 0.90)" : "rgba(255, 255, 255, 0.28)"}
        />
      </HStack>
    </Button>
  )
}

function IconAction({
  systemName,
  label,
  badgeText,
  tint = "rgba(255, 255, 255, 0.85)",
  enabled,
  action,
}: {
  systemName: string
  label: string

  badgeText: string | null
  tint?: Color
  enabled: boolean
  action: () => void
}) {
  return (
    <Button
      action={() => {
        if (enabled) action()
      }}
      modifiers={modifiers().buttonStyle("plain")}
    >
      <HStack
        modifiers={modifiers()
          .accessibilityLabel(label)
          .frame({ width: 40, height: 40 })
          .contentShape("circle")}
      >
        <HStack spacing={3}>
          <Image
            systemName={systemName}
            font="body"
            foregroundStyle={enabled ? tint : "rgba(255, 255, 255, 0.28)"}
          />
          {badgeText ? (
            <Text font="caption2" foregroundStyle="rgba(255, 255, 255, 0.65)">
              {badgeText}
            </Text>
          ) : null}
        </HStack>
      </HStack>
    </Button>
  )
}

function formatTime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "00:00"
  const total = Math.floor(seconds)
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60
  const pad = (value: number) => String(value).padStart(2, "0")
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(secs)}` : `${pad(minutes)}:${pad(secs)}`
}
