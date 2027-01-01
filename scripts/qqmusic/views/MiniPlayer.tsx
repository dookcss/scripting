import {
  Button,
  EnvironmentValuesReader,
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
import { supportsTabBottomAccessory } from "../core/platform"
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
  const isBare = resolvedVariant === "bare"

  const renderContent = (isInline: boolean) => {
    const coverSize = isGlass ? 36 : isInline ? 28 : 34
    const coverRadius = isGlass ? 10 : isInline ? 7 : 8
    const rowSpacing = isInline ? 6 : 12
    const iconBoxSize = isInline ? 26 : 32
    const base = modifiers()
      .frame({ maxWidth: "infinity" })
      .padding({
        horizontal: isGlass ? 14 : isInline ? 6 : 12,
        vertical: isGlass ? 8 : isInline ? 5 : 6,
      })

    const chrome = isBare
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
      <HStack spacing={rowSpacing} modifiers={chrome}>

        <HStack
          spacing={isInline ? 8 : 12}
          modifiers={modifiers()
            .frame({ maxWidth: "infinity", alignment: "leading" })
            .contentShape({
              kind: "interaction",
              shape: { type: "rect", cornerRadius: isGlass ? 18 : 14, style: "continuous" },
            })
            .onTapGesture(openFullPlayer)}
        >
          <CoverBox image={cover} size={coverSize} cornerRadius={coverRadius} />

          <VStack
            alignment="leading"
            spacing={isInline ? 0 : 1}
            modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
          >
            <Text
              font={isInline ? "footnote" : "subheadline"}
              fontWeight={isGlass || isInline ? "medium" : "regular"}
              foregroundStyle="label"
              lineLimit={1}
            >
              {song.name}
            </Text>
            <Text
              font={isInline ? "caption2" : "caption"}
              foregroundStyle="secondaryLabel"
              lineLimit={1}
            >
              {song.singer || state.statusText}
            </Text>
          </VStack>
        </HStack>

        {!isInline ? (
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
        ) : null}

        <Button
          action={() => musicPlayer.togglePlayPause()}
          modifiers={modifiers().buttonStyle("plain")}
        >
          <HStack
            modifiers={modifiers()
              .frame({ width: iconBoxSize, height: iconBoxSize })
              .contentShape("circle")}
          >
            <Image
              systemName={state.isPlaying || state.isBuffering ? "pause.fill" : "play.fill"}
              font={isInline ? "subheadline" : "body"}
              foregroundStyle={isBare ? ACCENT : "label"}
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
              .frame({ width: iconBoxSize, height: iconBoxSize })
              .contentShape("circle")}
          >
            <Image
              systemName="forward.fill"
              font={isInline ? "subheadline" : "body"}
              foregroundStyle={state.hasNext ? "label" : "tertiaryLabel"}
            />
          </HStack>
        </Button>
      </HStack>
    )
  }

  if (isBare && supportsTabBottomAccessory) {
    return (
      <EnvironmentValuesReader keys={["tabViewBottomAccessoryPlacement"]}>
        {env => renderContent(env.tabViewBottomAccessoryPlacement === "inline")}
      </EnvironmentValuesReader>
    )
  }

  return renderContent(false)
}
