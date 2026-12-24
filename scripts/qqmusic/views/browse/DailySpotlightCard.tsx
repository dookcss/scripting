import {
  Button,
  Circle,
  HStack,
  Image,
  Spacer,
  Text,
  VStack,
  ZStack,
  gradient,
  modifiers,
} from "scripting"
import type { Color } from "scripting"
import type { FocusItem, SongItem } from "../../core/api"
import { CoverBox } from "../CoverBox"
import { getSettingsContentWidth } from "../settings/settings-layout"
import { ACCENT, CircleLikeButton, alertLikeError } from "../ui"
import { useRemoteImage } from "../useRemoteImage"
import {
  buildBrowseAlbumCoverUrl,
  formatDailyHeroSummary,
  pickDailyHeroCover,
} from "./browse-helpers"

const HERO_RADIUS = 24
const HERO_BORDER = 1
const HERO_COVER_SIZE = 86

function dailyMeshGradient(isDark: boolean) {
  if (isDark) {
    return gradient("mesh", {
      width: 3,
      height: 3,
      points: [
        [0, 0], [0.5, 0], [1, 0],
        [0, 0.52], [0.58, 0.44], [1, 0.5],
        [0, 1], [0.48, 1], [1, 1],
      ],
      colors: [
        "#221319", "#4A1826", "#1B1A30",
        "#2A1420", "#651E32", "#1F2238",
        "#15131B", "#311622", "#161B26",
      ],
      smoothsColors: true,
    })
  }
  return gradient("mesh", {
    width: 3,
    height: 3,
    points: [
      [0, 0], [0.5, 0], [1, 0],
      [0, 0.5], [0.56, 0.44], [1, 0.52],
      [0, 1], [0.48, 1], [1, 1],
    ],
    colors: [
      "#FFF8F8", "#FFE2E7", "#F2F4FF",
      "#FFF0F3", "#FFC8D2", "#EAEFFF",
      "#FFFFFF", "#FFE9EE", "#F4F7FF",
    ],
    smoothsColors: true,
  })
}

export function DailySpotlightCard({
  songs,
  focusItems,
  playingMid,
  isPlaying,
  isDark,
  onPlayAll,
  onShufflePlay,
  onPlayAt,
}: {
  songs: SongItem[]
  focusItems: FocusItem[]
  playingMid: string
  isPlaying: boolean
  isDark: boolean
  onPlayAll: () => void
  onShufflePlay: () => void
  onPlayAt: (index: number) => void
}) {
  if (!songs.length) return null

  const contentWidth = getSettingsContentWidth()
  const innerWidth = Math.max(120, contentWidth - HERO_BORDER * 2)
  const heroCoverUrl = pickDailyHeroCover(songs, focusItems)
  const heroCover = useRemoteImage(heroCoverUrl)
  const summaryText = formatDailyHeroSummary(songs)
  const borderTint: Color = isDark ? "rgba(255, 92, 108, 0.30)" : "rgba(255, 59, 48, 0.20)"
  const secondaryText: Color = isDark ? "rgba(255, 255, 255, 0.78)" : "secondaryLabel"
  const pillSurface: Color = isDark ? "rgba(255, 255, 255, 0.14)" : "rgba(0, 0, 0, 0.06)"
  const trackRowBg: Color = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(255, 255, 255, 0.72)"
  const previewSongs = songs.slice(0, 3)

  return (
    <VStack
      alignment="center"
      spacing={0}
      modifiers={modifiers()
        .padding(HERO_BORDER)
        .background(borderTint)
        .clipShape({ type: "rect", cornerRadius: HERO_RADIUS, style: "continuous" })
        .shadow({
          color: isDark ? "rgba(0, 0, 0, 0.32)" : "rgba(255, 59, 48, 0.09)",
          radius: 16,
          x: 0,
          y: 8,
        })}
    >
      <VStack
        alignment="leading"
        spacing={14}
        modifiers={modifiers()
          .padding(16)
          .frame({ width: innerWidth, alignment: "leading" })
          .background(dailyMeshGradient(isDark))
          .clipShape({
            type: "rect",
            cornerRadius: HERO_RADIUS - HERO_BORDER,
            style: "continuous",
          })}
      >

        <HStack
          spacing={14}
          alignment="center"
          modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
        >
          <ZStack
            alignment="bottomTrailing"
            modifiers={modifiers().frame({ width: HERO_COVER_SIZE, height: HERO_COVER_SIZE })}
          >
            <CoverBox
              image={heroCover}
              size={HERO_COVER_SIZE}
              cornerRadius={16}
              fallbackSymbol="sun.max.fill"
              fallbackBackground="tertiarySystemBackground"
            />
            <HStack
              modifiers={modifiers()
                .frame({ width: 26, height: 26 })
                .background(<Circle modifiers={modifiers().foregroundStyle(ACCENT)} />)
                .offset({ x: -4, y: -4 })}
            >
              <Image systemName="music.note" font="caption2" bold foregroundStyle="white" />
            </HStack>
          </ZStack>

          <VStack
            alignment="leading"
            spacing={5}
            modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
          >
            <Text font="title3" bold foregroundStyle="label" lineLimit={1}>
              每日推荐
            </Text>
            <Text font="caption" foregroundStyle={secondaryText} lineLimit={1}>
              {summaryText}
            </Text>
          </VStack>
        </HStack>

        <HStack
          spacing={10}
          modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
        >
          <Button action={onPlayAll} modifiers={modifiers().buttonStyle("plain")}>
            <HStack
              spacing={6}
              modifiers={modifiers()
                .padding({ horizontal: 14, vertical: 8 })
                .background(ACCENT)
                .clipShape("capsule")
                .contentShape("capsule")}
            >
              <Image systemName="play.fill" font="caption" bold foregroundStyle="white" />
              <Text font="subheadline" bold foregroundStyle="white" lineLimit={1}>
                播放全部
              </Text>
            </HStack>
          </Button>

          <Button action={onShufflePlay} modifiers={modifiers().buttonStyle("plain")}>
            <HStack
              spacing={6}
              modifiers={modifiers()
                .padding({ horizontal: 14, vertical: 8 })
                .background(pillSurface)
                .clipShape("capsule")
                .contentShape("capsule")}
            >
              <Image systemName="shuffle" font="caption" bold foregroundStyle="label" />
              <Text font="subheadline" bold foregroundStyle="label" lineLimit={1}>
                随心漫游
              </Text>
            </HStack>
          </Button>
          <Spacer />
        </HStack>

        <VStack
          alignment="leading"
          spacing={8}
          modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
        >
          {previewSongs.map((song, idx) => (
            <DailySpotlightTrackRow
              key={`${song.mid}-${idx}`}
              song={song}
              index={idx}
              isCurrent={Boolean(playingMid && playingMid === song.mid)}
              isPlaying={isPlaying}
              rowSurface={trackRowBg}
              onPlayAt={onPlayAt}
            />
          ))}
        </VStack>
      </VStack>
    </VStack>
  )
}

function DailySpotlightTrackRow({
  song,
  index,
  isCurrent,
  isPlaying,
  rowSurface,
  onPlayAt,
}: {
  song: SongItem
  index: number
  isCurrent: boolean
  isPlaying: boolean
  rowSurface: Color
  onPlayAt: (index: number) => void
}) {
  const cover = useRemoteImage(buildBrowseAlbumCoverUrl(song.albumMid))

  return (
    <HStack
      spacing={10}
      modifiers={modifiers()
        .padding({ horizontal: 10, vertical: 7 })
        .frame({ maxWidth: "infinity", alignment: "leading" })
        .background(rowSurface)
        .clipShape({ type: "rect", cornerRadius: 12, style: "continuous" })}
    >

      <HStack
        spacing={10}
        modifiers={modifiers()
          .frame({ maxWidth: "infinity", alignment: "leading" })
          .contentShape("rect")
          .onTapGesture(() => onPlayAt(index))}
      >
        <ZStack alignment="center" modifiers={modifiers().frame({ width: 38, height: 38 })}>
          <CoverBox
            image={cover}
            size={38}
            cornerRadius={8}
            fallbackBackground="tertiarySystemBackground"
          />
          {isCurrent ? (
            <HStack
              modifiers={modifiers()
                .frame({ width: 38, height: 38 })
                .background("rgba(0, 0, 0, 0.36)")
                .clipShape({ type: "rect", cornerRadius: 8 })}
            >
              <Image
                systemName={isPlaying ? "speaker.wave.2.fill" : "speaker.slash.fill"}
                font="caption2"
                foregroundStyle="white"
              />
            </HStack>
          ) : null}
        </ZStack>

        <VStack
          alignment="leading"
          spacing={2}
          modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
        >
          <Text
            font="subheadline"
            bold={isCurrent}
            foregroundStyle={isCurrent ? ACCENT : "label"}
            lineLimit={1}
          >
            {song.name}
          </Text>
          <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
            {song.singer}
          </Text>
        </VStack>
      </HStack>

      <CircleLikeButton mid={song.mid} song={song} onError={alertLikeError} />
    </HStack>
  )
}
