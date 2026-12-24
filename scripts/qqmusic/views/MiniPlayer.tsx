import {
  Button,
  HStack,
  Image,
  Navigation,
  RoundedRectangle,
  Text,
  VStack,
  modifiers,
  useEffect,
  useState,
} from "scripting"
import { PlaybackMode, PlaybackState, musicPlayer } from "../core/player-manager"
import { coverUrl } from "../core/api"
import { CoverBox } from "./CoverBox"
import { useRemoteImage } from "./useRemoteImage"
import { PlayerView } from "./PlayerView"
import { ACCENT, applyGlassCardModifiers } from "./ui"
import { useViewVisible } from "./ViewActivity"

const MODE_ICON: Record<PlaybackMode, string> = {
  sequence: "list.bullet",
  repeatAll: "repeat",
  shuffle: "shuffle",
  repeatOne: "repeat.1",
}

export type MiniPlayerVariant = "default" | "bare" | "glass"

function miniStateEquals(prev: PlaybackState, next: PlaybackState): boolean {
  return (
    prev.currentSong?.mid === next.currentSong?.mid &&
    prev.currentSong?.name === next.currentSong?.name &&
    prev.currentSong?.singer === next.currentSong?.singer &&
    prev.currentSong?.albumMid === next.currentSong?.albumMid &&
    prev.isPlaying === next.isPlaying &&
    prev.isBuffering === next.isBuffering &&
    prev.statusText === next.statusText &&
    prev.hasNext === next.hasNext
  )
}

export function MiniPlayer({
  bare = false,
  variant,
}: {
  bare?: boolean
  variant?: MiniPlayerVariant
}) {
  const resolvedVariant: MiniPlayerVariant = variant ?? (bare ? "bare" : "default")
  const visible = useViewVisible()
  const [state, setState] = useState<PlaybackState>(() => musicPlayer.getState())

  const [mode, setMode] = useState<PlaybackMode>(() => musicPlayer.getMode())

  useEffect(() => {
    if (!visible) return
    const unsubscribeState = musicPlayer.subscribe(next => {
      setState(prev => (miniStateEquals(prev, next) ? prev : next))
    })
    const unsubscribeMode = musicPlayer.subscribeMode(setMode)
    return () => {
      unsubscribeState()
      unsubscribeMode()
    }
  }, [visible])

  const song = state.currentSong
  const cover = useRemoteImage(song?.albumMid ? coverUrl(song.albumMid) : "")

  if (!song) {
    return null
  }

  function openFullPlayer() {
    if (!song) return
    Navigation.present({
      element: <PlayerView song={song} />,
      modalPresentationStyle: "pageSheet",
    })
  }

  const isGlass = resolvedVariant === "glass"
  const base = modifiers()
    .frame({ maxWidth: "infinity" })
    .padding({ horizontal: isGlass ? 14 : 12, vertical: isGlass ? 8 : 6 })

  const chrome = resolvedVariant === "bare"
    ? base
    : isGlass
      ? applyGlassCardModifiers(base, {
          cornerRadius: 22,
          interactive: true,
        })
      : base
          .background(
            <RoundedRectangle
              cornerRadius={14}
              style="continuous"
              modifiers={modifiers().foregroundStyle("thinMaterial")}
            />,
          )
          .overlay(
            <RoundedRectangle
              cornerRadius={14}
              style="continuous"
              modifiers={modifiers().foregroundStyle("clear").border("separator")}
            />,
          )

  return (
    <HStack spacing={12} modifiers={chrome}>

      <HStack
        spacing={12}
        modifiers={modifiers()
          .frame({ maxWidth: "infinity", alignment: "leading" })
          .contentShape({ kind: "interaction", shape: { type: "rect", cornerRadius: isGlass ? 18 : 14, style: "continuous" } })
          .onTapGesture(openFullPlayer)}
      >
        <CoverBox image={cover} size={isGlass ? 36 : 34} cornerRadius={isGlass ? 10 : 8} />

        <VStack
          alignment="leading"
          spacing={1}
          modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
        >
          <Text font="subheadline" fontWeight={isGlass ? "medium" : "regular"} foregroundStyle="label" lineLimit={1}>
            {song.name}
          </Text>
          <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
            {song.singer || state.statusText}
          </Text>
        </VStack>
      </HStack>

      <Button
        action={() => {
          musicPlayer.cycleMode()
          void Haptics.transient(0.4, 0.4).catch(() => {})
        }}
        modifiers={modifiers().buttonStyle("plain")}
      >
        <HStack
          modifiers={modifiers()
            .frame({ width: 30, height: 32 })
            .contentShape("rect")}
        >
          <Image
            systemName={MODE_ICON[mode]}
            font="footnote"
            foregroundStyle={mode === "sequence" ? "secondaryLabel" : ACCENT}
          />
        </HStack>
      </Button>

      <Button
        action={() => {
          if (!state.hasNext) return
          musicPlayer.next()
          void Haptics.transient(0.4, 0.4).catch(() => {})
        }}
        modifiers={modifiers().buttonStyle("plain")}
      >
        <HStack
          modifiers={modifiers()
            .frame({ width: 32, height: 32 })
            .contentShape("circle")}
        >
          <Image
            systemName="forward.fill"
            font="body"
            foregroundStyle={state.hasNext ? "label" : "tertiaryLabel"}
          />
        </HStack>
      </Button>

      <Button
        action={() => musicPlayer.togglePlayPause()}
        modifiers={modifiers().buttonStyle("plain")}
      >
        <HStack
          modifiers={modifiers()
            .frame({ width: 32, height: 32 })
            .contentShape("circle")}
        >
          <Image
            systemName={state.isPlaying || state.isBuffering ? "pause.fill" : "play.fill"}
            font="body"
            foregroundStyle="label"
          />
        </HStack>
      </Button>
    </HStack>
  )
}
