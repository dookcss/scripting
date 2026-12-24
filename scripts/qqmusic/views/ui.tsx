import {
  Button,
  Circle,
  HStack,
  Image,
  RoundedRectangle,
  ScrollView,
  Spacer,
  Text,
  VStack,
  modifiers,
  useEffect,
  useRef,
  useState,
} from "scripting"
import type { Color, Material, VirtualNode } from "scripting"
import type { SongItem } from "../core/api"
import { setImageLoadsPaused } from "../core/image"
import { supportsLiquidGlass } from "../core/platform"
import { CookieJar } from "../core/cookie"
import { ensureLikedLoaded, isLiked, setLiked, subscribeLiked } from "../core/liked"
import { ensureDislikeLoaded, isDisliked, hasDislikeSnapshot, setDisliked, subscribeDislike } from "../core/dislike"
import { TapGesture } from "../core/tap-gesture"
import {
  isPlaylistFav,
  loadPlaylistFav,
  subscribePlaylistFav,
  togglePlaylistFav,
} from "../core/playlist-fav"
import { PlaybackState, musicPlayer } from "../core/player-manager"
import { useIsHomeMode, useViewVisible } from "./ViewActivity"

export function mergeUniqueById<T>(previous: T[], incoming: T[], getId: (item: T) => string): T[] {
  const seen = new Set(previous.map(getId))
  const fresh: T[] = []
  for (const item of incoming) {
    const id = getId(item)
    if (!id || seen.has(id)) continue
    seen.add(id)
    fresh.push(item)
  }
  return fresh.length ? [...previous, ...fresh] : previous
}

export const ACCENT: Color = "systemRed"

type ModifiersChain = ReturnType<typeof modifiers>

export function applyGlassCardModifiers(
  base: ModifiersChain,
  options?: {
    cornerRadius?: number
    interactive?: boolean
    fallbackMaterial?: "thinMaterial" | "ultraThinMaterial" | "regularMaterial"
  },
): ModifiersChain {
  const cornerRadius = options?.cornerRadius ?? 20
  const interactive = options?.interactive ?? false
  const fallbackMaterial = options?.fallbackMaterial ?? "thinMaterial"

  if (supportsLiquidGlass) {
    const glass = interactive ? UIGlass.regular().interactive() : UIGlass.regular()
    return base.glassEffect({
      glass,
      shape: { type: "rect", cornerRadius, style: "continuous" },
    })
  }

  return base
    .background(
      <RoundedRectangle
        cornerRadius={cornerRadius}
        style="continuous"
        modifiers={modifiers().foregroundStyle(fallbackMaterial)}
      />,
    )
    .overlay(
      <RoundedRectangle
        cornerRadius={cornerRadius}
        style="continuous"
        modifiers={modifiers().foregroundStyle("clear").border("separator")}
      />,
    )
}

export function applyGlassCapsuleModifiers(
  base: ModifiersChain,
  options?: {
    interactive?: boolean
    fallbackBackground?: Color | Material
  },
): ModifiersChain {
  const interactive = options?.interactive ?? false
  const fallbackBackground = options?.fallbackBackground ?? "thinMaterial"

  if (supportsLiquidGlass) {
    const glass = interactive ? UIGlass.regular().interactive() : UIGlass.regular()
    return base.glassEffect({
      glass,
      shape: "capsule",
    })
  }

  return base.background({ style: fallbackBackground, shape: "capsule" })
}

export function applyProminentButtonModifiers(base: ModifiersChain): ModifiersChain {
  return base.buttonStyle("borderedProminent")
}

export function PageScroll({ children }: { children: any }) {
  const inHome = useIsHomeMode()
  useEffect(() => {
    return () => setImageLoadsPaused(false)
  }, [])
  return (
    <ScrollView
      axes="vertical"
      modifiers={modifiers()
        .background("systemBackground")
        .onScrollPhaseChange((_oldPhase, newPhase) => {
          setImageLoadsPaused(newPhase !== "idle")
        })}
    >
      <VStack
        alignment="leading"
        spacing={inHome ? 22 : 26}
        modifiers={modifiers()
          .frame({ maxWidth: "infinity", alignment: "leading" })
          .padding({ horizontal: 16, top: 8, bottom: inHome ? 156 : 32 })}
      >
        {children}
      </VStack>
    </ScrollView>
  )
}

export function PageHeader({
  title,
  subtitle,
  trailingAction,
}: {
  title: string
  subtitle?: string
  trailingAction?: VirtualNode
}) {
  const heading = (
    <VStack alignment="leading" spacing={2}>
      <Text font="largeTitle" bold foregroundStyle="label">
        {title}
      </Text>
      {subtitle ? (
        <Text font="subheadline" foregroundStyle="secondaryLabel">
          {subtitle}
        </Text>
      ) : null}
    </VStack>
  )

  if (!trailingAction) return heading

  return (
    <HStack spacing={10}>
      {heading}
      <Spacer minLength={0} />
      {trailingAction}
    </HStack>
  )
}

export function SectionHeader({
  title,
  actionTitle,
  actionIcon = "play.fill",
  onAction,
}: {
  title: string
  actionTitle?: string
  actionIcon?: string
  onAction?: () => void
}) {
  return (
    <HStack
      spacing={8}
      modifiers={modifiers().frame({ maxWidth: "infinity" })}
    >
      <Text font="title3" bold foregroundStyle="label">
        {title}
      </Text>
      <Spacer />
      {actionTitle && onAction ? (
        <Button
          action={onAction}
          modifiers={modifiers().buttonStyle("plain")}
        >
          <HStack spacing={3}>
            <Image
              systemName={actionIcon}
              font="caption2"
              foregroundStyle={ACCENT}
            />
            <Text font="subheadline" foregroundStyle={ACCENT}>
              {actionTitle}
            </Text>
          </HStack>
        </Button>
      ) : null}
    </HStack>
  )
}

export function EmptyState({
  icon,
  title,
  message,
}: {
  icon: string
  title: string
  message?: string
}) {
  return (
    <VStack
      spacing={8}
      modifiers={modifiers()
        .frame({ maxWidth: "infinity" })
        .padding({ vertical: 44 })}
    >
      <Image systemName={icon} font="largeTitle" foregroundStyle="tertiaryLabel" />
      <Text font="headline" foregroundStyle="secondaryLabel">
        {title}
      </Text>
      {message ? (
        <Text font="caption" foregroundStyle="tertiaryLabel">
          {message}
        </Text>
      ) : null}
    </VStack>
  )
}

export function SkeletonList({ count = 4 }: { count?: number }) {
  return (
    <VStack spacing={10} modifiers={modifiers().frame({ maxWidth: "infinity" })}>
      {Array.from({ length: count }).map((_, index) => (
        <HStack
          key={String(index)}
          spacing={12}
          modifiers={modifiers()
            .frame({ maxWidth: "infinity", alignment: "leading" })
            .padding(12)
            .background(
              <RoundedRectangle
                cornerRadius={14}
                style="continuous"
                modifiers={modifiers().foregroundStyle("secondarySystemBackground")}
              />,
            )}
        >
          <HStack
            modifiers={modifiers()
              .frame({ width: 48, height: 48 })
              .background(
                <RoundedRectangle
                  cornerRadius={10}
                  modifiers={modifiers().foregroundStyle("tertiarySystemBackground")}
                />,
              )}
          />
          <VStack alignment="leading" spacing={6}>
            <HStack
              modifiers={modifiers()
                .frame({ width: 140, height: 12 })
                .background(
                  <RoundedRectangle
                    cornerRadius={6}
                    modifiers={modifiers().foregroundStyle("tertiarySystemBackground")}
                  />,
                )}
            />
            <HStack
              modifiers={modifiers()
                .frame({ width: 84, height: 10 })
                .background(
                  <RoundedRectangle
                    cornerRadius={5}
                    modifiers={modifiers().foregroundStyle("tertiarySystemBackground")}
                  />,
                )}
            />
          </VStack>
        </HStack>
      ))}
    </VStack>
  )
}

const SONG_ORDINAL_WIDTH = 36
const SONG_ORDINAL_MIN_SCALE = 0.2

export function SongRowOrdinal({
  ordinal,
  font = "subheadline",
  highlighted = false,
  playState = null,
}: {
  ordinal: number
  font?: "subheadline" | "caption"
  highlighted?: boolean
  playState?: "playing" | "paused" | null
}) {
  const column = modifiers().frame({ width: SONG_ORDINAL_WIDTH, alignment: "trailing" })
  if (playState) {
    return (
      <Image
        systemName={playState === "playing" ? "speaker.wave.2.fill" : "speaker.slash.fill"}
        font="caption2"
        dynamicTypeSize={{ to: "accessibility2" }}
        foregroundStyle={ACCENT}
        modifiers={column}
      />
    )
  }

  return (
    <Text
      font={font}
      monospacedDigit
      lineLimit={1}
      minScaleFactor={SONG_ORDINAL_MIN_SCALE}
      foregroundStyle={highlighted ? ACCENT : "tertiaryLabel"}
      modifiers={column}
    >
      {String(ordinal)}
    </Text>
  )
}

export function PlayableSongRow({
  index,
  title,
  subtitle,
  onPlay,
  onPlayIndex,
  mid,
  playback,
  playState,
  like,
  likeSong,
  onLikeError,
}: {
  index: number
  title: string
  subtitle: string
  onPlay?: () => void
  onPlayIndex?: (index: number) => void

  mid?: string

  playback?: PlaybackMarker

  playState?: "playing" | "paused" | null

  like?: {
    mid: string
    song: SongItem
    onError: (message: string) => void
  }

  likeSong?: SongItem
  onLikeError?: (message: string) => void
}) {
  const skipSelfSubscribe = playState !== undefined || playback !== undefined
  const selfPlaying = useIsCurrentSong(skipSelfSubscribe ? undefined : mid)
  const playing =
    playState !== undefined
      ? playState === null
        ? null
        : { playing: playState === "playing" }
      : playback && mid
        ? playback.mid === mid
          ? { playing: playback.playing }
          : null
        : selfPlaying
  const triggerPlay = () => {
    if (onPlayIndex) onPlayIndex(index)
    else onPlay?.()
  }

  return (
    <HStack
      spacing={12}
      modifiers={modifiers()
        .frame({ maxWidth: "infinity", alignment: "leading" })
        .padding({ horizontal: 8, vertical: 9 })}
    >

      <HStack
        spacing={12}
        modifiers={modifiers()
          .frame({ maxWidth: "infinity", alignment: "leading" })
          .contentShape({ type: "rect", cornerRadius: 10, style: "continuous" })
          .onTapGesture(triggerPlay)}
      >
        <SongRowOrdinal
          ordinal={index + 1}
          highlighted={index < 3}
          playState={playing ? (playing.playing ? "playing" : "paused") : null}
        />
        <VStack
          alignment="leading"
          spacing={2}
          modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
        >
          <Text
            font="subheadline"
            foregroundStyle={playing ? ACCENT : "label"}
            lineLimit={1}
          >
            {title}
          </Text>
          <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
            {subtitle}
          </Text>
        </VStack>
      </HStack>
      {like ? (
        <RowLikeButton {...like} />
      ) : likeSong ? (
        <RowLikeButton mid={likeSong.mid} song={likeSong} onError={onLikeError ?? alertLikeError} />
      ) : null}
      <Image
        systemName="play.fill"
        font="caption2"
        foregroundStyle="tertiaryLabel"
        modifiers={modifiers()
          .contentShape("rect")
          .onTapGesture(triggerPlay)}
      />
    </HStack>
  )
}

export interface PlaybackMarker {
  mid: string
  playing: boolean
}

export function useIsCurrentSong(mid?: string): { playing: boolean } | null {
  const visible = useViewVisible()
  const [playingFlag, setPlayingFlag] = useState<boolean | null>(() => {
    if (!mid) return null
    const s = musicPlayer.getState()
    return s.currentSong?.mid === mid ? s.isPlaying : null
  })

  useEffect(() => {
    if (!mid || !visible) return
    return musicPlayer.subscribe(next => {
      const nextFlag = next.currentSong?.mid === mid ? next.isPlaying : null
      setPlayingFlag(prev => (prev === nextFlag ? prev : nextFlag))
    })
  }, [mid, visible])

  if (!mid || playingFlag === null) return null
  return { playing: playingFlag }
}

export function usePlaybackMarker(): PlaybackMarker | null {
  const visible = useViewVisible()
  const [marker, setMarker] = useState<PlaybackMarker | null>(() => {
    const state = musicPlayer.getState()
    const mid = state.currentSong?.mid ?? ""
    return mid ? { mid, playing: state.isPlaying } : null
  })

  useEffect(() => {
    if (!visible) return
    return musicPlayer.subscribe(next => {
      const mid = next.currentSong?.mid ?? ""
      const playing = next.isPlaying

      setMarker(prev => {
        if (!mid) return prev === null ? prev : null
        if (prev && prev.mid === mid && prev.playing === playing) return prev
        return { mid, playing }
      })
    })
  }, [visible])

  return marker
}

export function useLoadMoreOnBottom(
  enabled: boolean,
  onLoadMore: () => void,
): { of: "geometry"; onChanged: (oldValue: any, newValue: any) => void } {
  const visible = useViewVisible()
  const visibleRef = useRef(visible)
  visibleRef.current = visible
  const cbRef = useRef(onLoadMore)
  cbRef.current = onLoadMore
  const enabledRef = useRef(enabled)
  enabledRef.current = enabled
  const armedRef = useRef(true)
  const mountedRef = useRef(false)
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
  const lastCheckAtRef = useRef(0)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
      if (timerRef.current !== null) clearTimeout(timerRef.current)
      timerRef.current = null
    }
  }, [])

  useEffect(() => {
    if (timerRef.current !== null) clearTimeout(timerRef.current)
    timerRef.current = null
    armedRef.current = true
    lastCheckAtRef.current = 0
  }, [visible])

  return {
    of: "geometry" as const,
    onChanged: (_old: any, next: any) => {
      if (!visibleRef.current || !mountedRef.current || !enabledRef.current || !armedRef.current) return
      const now = Date.now()
      if (now - lastCheckAtRef.current < 160) return
      lastCheckAtRef.current = now
      const offsetY = Number(next?.contentOffset?.y ?? 0)
      const contentHeight = Number(next?.contentSize?.height ?? 0)
      const viewportHeight = Number(next?.containerSize?.height ?? 0)
      if (!contentHeight || !viewportHeight) return

      if (offsetY + viewportHeight < contentHeight - viewportHeight) return

      armedRef.current = false
      timerRef.current = setTimeout(() => {
        timerRef.current = null
        if (mountedRef.current) armedRef.current = true
      }, 1200)
      cbRef.current()
    },
  }
}

export function alertLikeError(message: string): void {
  void Haptics.transient(1, 1).catch(() => {})
  void Dialog.alert({ title: "收藏失败", message })
}

export function useHeartGesture({
  song,
  onError,
}: {
  song: SongItem
  onError: (message: string) => void
}) {
  const visible = useViewVisible()
  const visibleRef = useRef(visible)
  visibleRef.current = visible
  const [liked, setLikedState] = useState(() => isLiked(song.mid))
  const [disliked, setDislikedState] = useState(() => isDisliked(song.songId))

  const errorRef = useRef(onError)
  errorRef.current = onError

  const songRef = useRef(song)
  songRef.current = song

  type HeartOwner = { mid: string; songId: string; active: boolean; busy: boolean }
  const ownerRef = useRef<HeartOwner | null>(null)
  const tapOwnerRef = useRef<HeartOwner | null>(null)
  const tapSessionRef = useRef<CookieJar | null>(null)
  const gestureRef = useRef<TapGesture | null>(null)
  const songId = String(song.songId ?? "")
  const lastSongIdRef = useRef<string | null>(null)
  if (!ownerRef.current || ownerRef.current.mid !== song.mid || ownerRef.current.songId !== songId) {
    if (ownerRef.current) ownerRef.current.active = false
    gestureRef.current?.cancelPending()
    ownerRef.current = { mid: song.mid, songId, active: false, busy: false }
  }

  useEffect(() => {
    const owner = ownerRef.current!
    owner.active = true
    const isCurrent = () => owner.active && ownerRef.current === owner && visibleRef.current
    const songChanged = lastSongIdRef.current !== `${owner.mid}:${owner.songId}`
    lastSongIdRef.current = `${owner.mid}:${owner.songId}`
    const nextLiked = isLiked(owner.mid)
    if (songChanged) {
      const nextDisliked = isDisliked(owner.songId)
      setLikedState(prev => (prev === nextLiked ? prev : nextLiked))
      setDislikedState(prev => (prev === nextDisliked ? prev : nextDisliked))
    }
    if (visibleRef.current && !nextLiked) void ensureLikedLoaded()
    if (!hasDislikeSnapshot()) {
      void ensureDislikeLoaded().catch(err => {
        if (isCurrent()) errorRef.current(`不喜欢状态加载失败：${String(err)}`)
      })
    }
    const offLiked = subscribeLiked(() => {
      if (!isCurrent()) return
      const nextLiked = isLiked(owner.mid)
      setLikedState(prev => (prev === nextLiked ? prev : nextLiked))
    })
    const offDislike = subscribeDislike(() => {
      if (!isCurrent()) return
      const nextDisliked = isDisliked(owner.songId)
      setDislikedState(prev => (prev === nextDisliked ? prev : nextDisliked))
    })
    return () => {
      owner.active = false
      offLiked()
      offDislike()
      if (tapOwnerRef.current === owner) gestureRef.current?.cancelPending()
    }
  }, [song.mid, song.songId])

  if (!gestureRef.current) {
    gestureRef.current = new TapGesture({
      onSingle: () => void toggleLike(),
      onDouble: () => void markDislike(),
      isStillValid: () => Boolean(visibleRef.current && ownerRef.current?.active && ownerRef.current.mid && tapOwnerRef.current === ownerRef.current && tapSessionRef.current?.isCurrentSession()),
    })
  }

  async function toggleLike(): Promise<void> {
    const owner = ownerRef.current
    if (!visibleRef.current || !owner?.active || owner.busy || !owner.mid) return
    const current = songRef.current
    const jar = CookieJar.load()
    const isCurrent = () => owner.active && ownerRef.current === owner && jar.isCurrentSession() && visibleRef.current
    const wasLiked = isLiked(current.mid)
    owner.busy = true
    try {
      const result = await setLiked(current, !wasLiked)
      if (!isCurrent()) return
      if (!result.ok) {
        errorRef.current(result.message)
        return
      }
      setLikedState(result.liked)
      void Haptics.transient(result.liked ? 0.7 : 0.4, 0.5).catch(() => {})
    } catch (err) {
      if (isCurrent()) errorRef.current(`收藏操作失败：${String(err)}`)
    } finally {
      owner.busy = false
    }
  }

  async function markDislike(): Promise<void> {
    const owner = ownerRef.current
    if (!visibleRef.current || !owner?.active || owner.busy) return
    const current = songRef.current
    if (!current?.songId) {
      errorRef.current("这首歌缺少数字 id，暂不能标记不喜欢")
      return
    }
    const jar = CookieJar.load()
    const isCurrent = () => owner.active && ownerRef.current === owner && jar.isCurrentSession() && visibleRef.current
    const next = !isDisliked(owner.songId)
    owner.busy = true
    try {
      const result = await setDisliked(current, next)
      if (!isCurrent()) return
      if (result.ok) {
        setDislikedState(result.disliked)
        void Haptics.transient(result.disliked ? 0.8 : 0.5, 0.5).catch(() => {})
      } else {
        errorRef.current(result.message)
      }
    } catch (err) {
      if (isCurrent()) errorRef.current(`不喜欢操作失败：${String(err)}`)
    } finally {
      owner.busy = false
    }
  }

  const prevVisibleRef = useRef(visible)
  useEffect(() => {
    const becameVisible = !prevVisibleRef.current && visible
    prevVisibleRef.current = visible
    if (!visible) {
      gestureRef.current?.cancelPending()
      return
    }
    if (becameVisible) {
      const nextLiked = isLiked(song.mid)
      const nextDisliked = isDisliked(song.songId)
      setLikedState(prev => (prev === nextLiked ? prev : nextLiked))
      setDislikedState(prev => (prev === nextDisliked ? prev : nextDisliked))
      if (!nextLiked) void ensureLikedLoaded()
    }
  }, [visible, song.mid, song.songId])

  useEffect(() => {
    return () => {
      gestureRef.current?.dispose()
      gestureRef.current = null
    }
  }, [])

  return {
    liked,
    disliked,

    tap: () => {
      const owner = ownerRef.current
      if (!visibleRef.current || !owner?.active || owner.busy) return
      const jar = CookieJar.load()
      if (!jar.isCurrentSession()) return
      if (tapSessionRef.current?.sessionToken !== jar.sessionToken) gestureRef.current?.cancelPending()
      tapSessionRef.current = jar
      tapOwnerRef.current = owner
      const kind = gestureRef.current?.tap()
      if (kind === "single-pending") {
        void Haptics.transient(0.3, 0.3).catch(() => {})
      } else if (kind === "double") {
        void Haptics.transient(0.5, 0.6).catch(() => {})
      }
    },
  }
}

export function CircleLikeButton({
  mid,
  song,
  onError,
}: {
  mid: string
  song: SongItem
  onError: (message: string) => void
}) {
  const heart = useHeartGesture({ song, onError })

  return (
    <Button
      action={heart.tap}
      modifiers={modifiers()
        .buttonStyle("plain")
        .padding(5)}
    >
      <HStack
        modifiers={modifiers()
          .frame({ width: 26, height: 26 })
          .background(
            <Circle modifiers={modifiers().foregroundStyle("black").opacity(0.45)} />,
          )
          .contentShape("circle")}
      >
        <Image
          systemName={heartIconName(heart.liked, heart.disliked)}
          font="caption"
          foregroundStyle={heart.liked ? ACCENT : heart.disliked ? "systemOrange" : "white"}
        />
      </HStack>
    </Button>
  )
}

export function heartIconName(liked: boolean, disliked: boolean): string {
  if (liked) return "heart.fill"
  if (disliked) return "heart.slash.fill"
  return "heart"
}

export function RowLikeButton({
  mid,
  song,
  onError,
  countText,
}: {
  mid: string
  song: SongItem
  onError: (message: string) => void

  countText?: string
}) {
  const heart = useHeartGesture({ song, onError })
  const tint = heart.liked ? ACCENT : heart.disliked ? "systemOrange" : "tertiaryLabel"

  return (
    <Button
      action={heart.tap}
      modifiers={modifiers().buttonStyle("plain")}
    >
      {countText !== undefined ? (
        <HStack
          spacing={2}
          modifiers={modifiers()
            .frame({ width: 74, height: 32, alignment: "leading" })
            .contentShape("rect")}
        >
          <Image
            systemName={heartIconName(heart.liked, heart.disliked)}
            font="subheadline"
            foregroundStyle={tint}
          />
          {countText ? (
            <Text
              font="caption2"
              foregroundStyle={tint}
              lineLimit={1}
              modifiers={modifiers().offset({ x: 0, y: -4 })}
            >
              {countText}
            </Text>
          ) : null}
        </HStack>
      ) : (
        <Image
          systemName={heartIconName(heart.liked, heart.disliked)}
          font="subheadline"
          foregroundStyle={tint}
          modifiers={modifiers().frame({ width: 28, height: 28 }).contentShape("circle")}
        />
      )}
    </Button>
  )
}

export function PlaylistFavButton({
  dissid,
  onError,
  initialFav,
  onToggled,
}: {
  dissid: string
  onError: (message: string) => void

  initialFav?: boolean

  onToggled?: (fav: boolean) => void
}) {
  const visible = useViewVisible()
  const visibleRef = useRef(visible)
  visibleRef.current = visible
  const [fav, setFavState] = useState(() => initialFav ?? isPlaylistFav(dissid))
  const [busy, setBusy] = useState(false)
  const ownerRef = useRef<{ dissid: string; active: boolean; busy: boolean; fav: boolean } | null>(null)
  const dissidRef = useRef(dissid)
  dissidRef.current = dissid
  const errorRef = useRef(onError)
  errorRef.current = onError
  const toggledRef = useRef(onToggled)
  toggledRef.current = onToggled

  useEffect(() => {
    const owner = { dissid, active: true, busy: false, fav: initialFav ?? isPlaylistFav(dissid) }
    ownerRef.current = owner
    const isCurrent = () => owner.active && ownerRef.current === owner && dissidRef.current === owner.dissid && visibleRef.current
    setFavState(prev => (prev === owner.fav ? prev : owner.fav))
    setBusy(prev => (prev ? false : prev))
    if (initialFav === undefined) {
      void loadPlaylistFav([dissid]).catch(err => {
        if (isCurrent()) errorRef.current(`歌单收藏状态加载失败：${String(err)}`)
      })
    }
    const off = subscribePlaylistFav(() => {
      if (isCurrent() && initialFav === undefined) {
        owner.fav = isPlaylistFav(dissid)
        setFavState(prev => (prev === owner.fav ? prev : owner.fav))
      }
    })
    return () => {
      owner.active = false
      off()
    }
  }, [dissid, initialFav])

  const prevVisibleRef = useRef(visible)
  useEffect(() => {
    const becameVisible = !prevVisibleRef.current && visible
    prevVisibleRef.current = visible
    const owner = ownerRef.current
    if (!becameVisible || !owner?.active || initialFav !== undefined) return
    owner.fav = isPlaylistFav(owner.dissid)
    setFavState(prev => (prev === owner.fav ? prev : owner.fav))
  }, [visible, dissid, initialFav])

  function toggle(): void {
    const owner = ownerRef.current
    if (!visibleRef.current || !owner?.active || owner.busy || dissidRef.current !== owner.dissid) return
    const jar = CookieJar.load()
    const isCurrent = () => owner.active && ownerRef.current === owner && dissidRef.current === owner.dissid && jar.isCurrentSession()
    owner.busy = true
    setBusy(true)
    void (async () => {
      try {
        const result = await togglePlaylistFav(owner.dissid, jar, owner.fav)
        if (!isCurrent()) return
        if (!result.ok) {
          if (visibleRef.current) errorRef.current(result.message)
          return
        }
        owner.fav = result.fav
        setFavState(result.fav)
        toggledRef.current?.(result.fav)
        if (visibleRef.current) void Haptics.transient(result.fav ? 0.7 : 0.4, 0.5).catch(() => {})
      } catch (err) {
        if (isCurrent() && visibleRef.current) errorRef.current(`歌单收藏操作失败：${String(err)}`)
      } finally {
        owner.busy = false
        if (owner.active && ownerRef.current === owner) setBusy(false)
      }
    })()
  }

  return (
    <Button
      action={toggle}
      modifiers={modifiers().buttonStyle("plain").opacity(busy ? 0.45 : 1)}
    >
      <Image
        systemName={fav ? "heart.fill" : "heart"}
        font="subheadline"
        foregroundStyle={fav ? ACCENT : "tertiaryLabel"}
        modifiers={modifiers().frame({ width: 28, height: 28 }).contentShape("circle")}
      />
    </Button>
  )
}
