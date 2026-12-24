import { Button, HStack, Image, Spacer, Text, VStack, Color } from "scripting"
import { Track } from "../../domain/music/models"
import { player } from "../../features/player/player"
import { ACCENT, withAlpha } from "../theme/theme"

export function TrackListHeader({
  title,
  icon,
  tracks,
  tint = ACCENT,
}: {
  title: string
  icon: string
  tracks: Track[]

  tint?: Color
}) {
  if (tracks.length === 0) return null
  return (
    <HStack spacing={12} padding={{ horizontal: 16, vertical: 12 }}>
      <VStack
        frame={{ width: 40, height: 40, alignment: "center" }}
        background={withAlpha(tint, 0.12)}
        clipShape={{ type: "rect", cornerRadius: 10 }}
      >
        <Image systemName={icon} font={18} foregroundStyle={tint} />
      </VStack>
      <VStack alignment="leading" spacing={1}>
        <Text font="headline" fontWeight="bold">{title}</Text>
        <Text font="caption" foregroundStyle="secondaryLabel">共 {tracks.length} 首歌曲</Text>
      </VStack>
      <Spacer />
      <Button buttonStyle="plain" action={() => void player.playTracks(tracks, 0)}>
        <HStack spacing={4}>
          <Image systemName="play.fill" font={12} foregroundStyle={ACCENT} />
          <Text font="subheadline" foregroundStyle={ACCENT}>播放全部</Text>
        </HStack>
      </Button>
    </HStack>
  )
}
