import {
  Button,
  Circle,
  HStack,
  Image,
  ProgressView,
  Spacer,
  Text,
  VStack,
  ZStack,
  gradient,
  modifiers,
} from "scripting"
import type { Color } from "scripting"
import type { PlaylistItem } from "../../core/api"
import { CoverBox } from "../CoverBox"
import { ACCENT } from "../ui"
import { useRemoteImage } from "../useRemoteImage"
import { getSettingsContentWidth } from "../settings/settings-layout"
import { openPlaylistSheet } from "./LibraryPrimitives"

const HERO_RADIUS = 24
const HERO_BORDER = 1
const COVER_SIZE = 94

function heroGradient(isDark: boolean) {
  if (isDark) {
    return gradient("mesh", {
      width: 3,
      height: 3,
      points: [
        [0, 0], [0.5, 0], [1, 0],
        [0, 0.52], [0.58, 0.45], [1, 0.5],
        [0, 1], [0.48, 1], [1, 1],
      ],
      colors: [
        "#231117", "#481421", "#1B1628",
        "#2C131C", "#65192D", "#1E1D31",
        "#151218", "#32131E", "#161822",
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
      "#FFF8F8", "#FFE2E6", "#F7F3FF",
      "#FFF0F2", "#FFC7D0", "#F0F2FC",
      "#FFFFFF", "#FFE8EC", "#F6F7FC",
    ],
    smoothsColors: true,
  })
}

export function LikedVinylHeroCard({
  likedPlaylist,
  likedCount,
  isDark,
  actionBusy,
  onPlayAll,
  onShufflePlay,
}: {
  likedPlaylist: PlaylistItem | null
  likedCount: number
  isDark: boolean
  actionBusy: boolean
  onPlayAll: () => void
  onShufflePlay: () => void
}) {
  const cover = useRemoteImage(likedPlaylist?.coverUrl ?? "")
  const contentWidth = getSettingsContentWidth()
  const innerWidth = Math.max(120, contentWidth - HERO_BORDER * 2)
  const displayCount = Math.max(likedCount, likedPlaylist?.songCount ?? 0)
  const borderTint: Color = isDark ? "rgba(255, 92, 108, 0.30)" : "rgba(255, 59, 48, 0.20)"
  const primaryText: Color = isDark ? "white" : "label"
  const secondaryText: Color = isDark ? "rgba(255, 255, 255, 0.78)" : "secondaryLabel"
  const secondaryPillBg: Color = isDark ? "rgba(255, 255, 255, 0.14)" : "rgba(0, 0, 0, 0.06)"

  function openDetail() {
    if (!likedPlaylist) return
    openPlaylistSheet(likedPlaylist)
  }

  return (
    <VStack
      alignment="center"
      spacing={0}
      modifiers={modifiers()
        .padding(HERO_BORDER)
        .background(borderTint)
        .clipShape({ type: "rect", cornerRadius: HERO_RADIUS, style: "continuous" })
        .shadow({
          color: isDark ? "rgba(0, 0, 0, 0.35)" : "rgba(255, 59, 48, 0.10)",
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
          .background(heroGradient(isDark))
          .clipShape({
            type: "rect",
            cornerRadius: HERO_RADIUS - HERO_BORDER,
            style: "continuous",
          })}
      >

        <HStack
          spacing={16}
          modifiers={modifiers()
            .frame({ maxWidth: "infinity", alignment: "leading" })
            .contentShape("rect")
            .onTapGesture(openDetail)}
        >

          <ZStack
            alignment="leading"
            modifiers={modifiers().frame({ width: COVER_SIZE + 22, height: COVER_SIZE })}
          >

            <ZStack
              alignment="center"
              modifiers={modifiers()
                .frame({ width: COVER_SIZE - 8, height: COVER_SIZE - 8 })
                .offset({ x: 26, y: 0 })}
            >
              <Circle modifiers={modifiers().foregroundStyle("rgba(255, 255, 255, 0.16)")} />
              <Circle
                modifiers={modifiers()
                  .frame({ width: COVER_SIZE - 10, height: COVER_SIZE - 10 })
                  .foregroundStyle("#18181C")}
              />
              <Circle
                modifiers={modifiers()
                  .frame({ width: 58, height: 58 })
                  .foregroundStyle("#2B2B31")}
              />
              <Circle
                modifiers={modifiers()
                  .frame({ width: 28, height: 28 })
                  .foregroundStyle(ACCENT)}
              />
              <Circle
                modifiers={modifiers()
                  .frame({ width: 8, height: 8 })
                  .foregroundStyle("#121214")}
              />
            </ZStack>

            <ZStack
              alignment="bottomTrailing"
              modifiers={modifiers().frame({ width: COVER_SIZE, height: COVER_SIZE })}
            >
              {cover ? (
                <CoverBox
                  image={cover}
                  size={COVER_SIZE}
                  cornerRadius={16}
                  fallbackSymbol="heart.fill"
                />
              ) : (
                <HStack
                  modifiers={modifiers()
                    .frame({ width: COVER_SIZE, height: COVER_SIZE })
                    .background(
                      gradient("linear", {
                        colors: ["#FF5E62", "#FF2D55"],
                        startPoint: "topLeading",
                        endPoint: "bottomTrailing",
                      }),
                    )
                    .clipShape({ type: "rect", cornerRadius: 16, style: "continuous" })}
                >
                  <Image systemName="heart.fill" font="largeTitle" foregroundStyle="white" />
                </HStack>
              )}

              {cover ? (
                <HStack
                  modifiers={modifiers()
                    .padding(5)
                    .frame({ width: 26, height: 26 })
                    .background(<Circle modifiers={modifiers().foregroundStyle(ACCENT)} />)
                    .offset({ x: -4, y: -4 })}
                >
                  <Image systemName="heart.fill" font="caption2" foregroundStyle="white" />
                </HStack>
              ) : null}
            </ZStack>
          </ZStack>

          <VStack
            alignment="leading"
            spacing={5}
            modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
          >
            <HStack
              spacing={4}
              modifiers={modifiers()
                .padding({ horizontal: 8, vertical: 3 })
                .background(isDark ? "rgba(255, 59, 48, 0.25)" : "rgba(255, 59, 48, 0.14)")
                .clipShape("capsule")}
            >
              <Image systemName="sparkles" font="caption2" foregroundStyle={ACCENT} />
              <Text font="caption2" bold foregroundStyle={ACCENT} lineLimit={1}>
                红心精选
              </Text>
            </HStack>

            <Text font="title2" bold foregroundStyle={primaryText} lineLimit={1}>
              我喜欢的音乐
            </Text>

            <Text
              font="subheadline"
              monospacedDigit
              foregroundStyle={secondaryText}
              lineLimit={1}
              contentTransition="numericText"
            >
              {displayCount > 0 ? `共收藏 ${displayCount} 首心动单曲` : "点击进入查看红心曲库"}
            </Text>
          </VStack>

          <Image systemName="chevron.right" font="caption" bold foregroundStyle={secondaryText} />
        </HStack>

        <HStack spacing={8} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
          <Button
            action={onPlayAll}
            modifiers={modifiers()
              .buttonStyle("plain")
              .opacity(actionBusy || !likedPlaylist ? 0.55 : 1)}
          >
            <HStack
              spacing={6}
              modifiers={modifiers()
                .padding({ horizontal: 14, vertical: 9 })
                .background(ACCENT)
                .clipShape("capsule")
                .contentShape("capsule")}
            >
              {actionBusy ? (
                <ProgressView progressViewStyle="circular" modifiers={modifiers().controlSize("mini")} />
              ) : (
                <Image systemName="play.fill" font="caption" foregroundStyle="white" />
              )}
              <Text font="subheadline" bold foregroundStyle="white" lineLimit={1}>
                {actionBusy ? "准备中…" : "播放全部"}
              </Text>
            </HStack>
          </Button>

          <Button
            action={onShufflePlay}
            modifiers={modifiers()
              .buttonStyle("plain")
              .opacity(actionBusy || !likedPlaylist ? 0.55 : 1)}
          >
            <HStack
              spacing={6}
              modifiers={modifiers()
                .padding({ horizontal: 13, vertical: 9 })
                .background(secondaryPillBg)
                .clipShape("capsule")
                .contentShape("capsule")}
            >
              <Image systemName="shuffle" font="caption" bold foregroundStyle={primaryText} />
              <Text font="subheadline" bold foregroundStyle={primaryText} lineLimit={1}>
                随心漫游
              </Text>
            </HStack>
          </Button>

          <Spacer />

          <Button
            action={openDetail}
            modifiers={modifiers()
              .buttonStyle("plain")
              .opacity(likedPlaylist ? 1 : 0.45)}
          >
            <HStack
              spacing={4}
              modifiers={modifiers()
                .padding({ horizontal: 11, vertical: 9 })
                .background(secondaryPillBg)
                .clipShape("capsule")
                .contentShape("capsule")}
            >
              <Text font="caption" bold foregroundStyle={secondaryText} lineLimit={1}>
                歌单详情
              </Text>
            </HStack>
          </Button>
        </HStack>
      </VStack>
    </VStack>
  )
}
