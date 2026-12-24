import { Button, HStack, Image, Spacer, Text, VStack, useColorScheme } from "scripting"
import { log } from "../../core/logging/logger"
import { player } from "../../features/player/player"
import { usePlayerState } from "../../features/player/player_context"
import { ACCENT } from "../theme/theme"

export function MiniPlayer({ onTap }: { onTap?: () => void } = {}) {
  const scheme = useColorScheme()
  const titleColor = "label"
  const dimColor = "secondaryLabel"
  const faintColor = "tertiaryLabel"
  const chipBg = "tertiarySystemFill"

  const { isPlaying, currentMusic, queue, currentIndex, playMode, state } = usePlayerState()
  const loops = playMode === "repeat-all" || playMode === "shuffle"
  const busy = state === "loading"
  const hasNext = !busy && (loops || currentIndex < queue.length - 1)

  if (!currentMusic) {
    return (
      <HStack
        padding={{ horizontal: 16, vertical: 10 }}
        contentShape="rect"
        onTapGesture={onTap}
        preferredColorScheme={scheme}
      >
        <Text foregroundStyle={dimColor}>未在播放</Text>
        <Spacer />
      </HStack>
    )
  }

  log.debug("mini_player", "渲染: state=", state, "isPlaying=", isPlaying)

  const placeholder = (
    <Image
      systemName="music.note"
      frame={{ width: 40, height: 40 }}
      foregroundStyle={dimColor}
      background={chipBg}
      clipShape={{ type: "rect", cornerRadius: 6 }}
    />
  )

  return (
    <HStack
      spacing={12}
      padding={{ horizontal: 16, vertical: 8 }}
      contentShape="rect"
      onTapGesture={onTap}
      preferredColorScheme={scheme}
    >
      {currentMusic.coverUrl ? (
        <Image
          key={`mini-cover-${currentMusic.id}`}
          imageUrl={currentMusic.coverUrl}
          resizable={true}
          scaleToFill={true}
          frame={{ width: 40, height: 40 }}
          clipShape={{ type: "rect", cornerRadius: 6 }}
          placeholder={placeholder}
        />
      ) : (
        placeholder
      )}
      <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        <Text lineLimit={1} font="subheadline" fontWeight="semibold" foregroundStyle={titleColor}>
          {currentMusic.title}
        </Text>
        <Text lineLimit={1} font="caption" foregroundStyle={dimColor}>
          {currentMusic.artist}
        </Text>
      </VStack>
      <Button
        buttonStyle="plain"
        tint={ACCENT}
        action={() => {
          void player.togglePlay()
        }}
      >
        <Image
          systemName={isPlaying ? "pause.fill" : "play.fill"}
          foregroundStyle={ACCENT}
        />
      </Button>
      <Button
        buttonStyle="plain"
        tint={ACCENT}
        action={() => {
          if (hasNext) void player.next()
        }}
      >
        <Image
          systemName="forward.fill"
          foregroundStyle={hasNext ? ACCENT : faintColor}
        />
      </Button>
    </HStack>
  )
}