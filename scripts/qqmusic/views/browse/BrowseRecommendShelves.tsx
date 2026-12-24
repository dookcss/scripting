import {
  Button,
  Circle,
  HStack,
  Image,
  LazyHStack,
  RoundedRectangle,
  ScrollView,
  Spacer,
  Text,
  VStack,
  ZStack,
  gradient,
  modifiers,
  useCallback,
  useMemo,
  useRef,
} from "scripting"
import type { Color } from "scripting"
import type { RecommendFeedSongItem, RecommendSongShelf } from "../../core/api"
import { musicPlayer } from "../../core/player-manager"
import { CoverBox } from "../CoverBox"
import {
  SETTINGS_CARD_BORDER,
  SETTINGS_CARD_RADIUS,
  getSettingsContentWidth,
  splitColumns,
} from "../settings/settings-layout"
import { ACCENT, RowLikeButton, alertLikeError } from "../ui"
import { useRemoteImage } from "../useRemoteImage"
import {
  BROWSE_CATEGORY_SHORTCUTS,
  BROWSE_SHELF_ROWS_PER_COL,
  BrowseCategoryShortcut,
  buildBrowseAlbumCoverUrl,
  chunkBrowseShelfSongs,
  cleanRecommendReason,
  formatRecommendLikeCount,
} from "./browse-helpers"
import {
  BrowseSectionHeader,
  browseBorderColor,
  openBrowseCategoriesSheet,
} from "./BrowsePrimitives"

const SHELF_COVER_SIZE = 52
const SHELF_COLUMN_RATIO = 0.90
const SHELF_LIKE_COL_WIDTH = 74
const REASON_MAX_WIDTH = 98
const REASON_CHAR_WIDTH = 11.5

export function BrowseRecommendShelfSection({
  shelf,
  shelfIndex,
  activeSongMid,
  activeSongPlaying,
  refreshing,
  isDark,
  onRefreshIndex,
}: {
  shelf: RecommendSongShelf
  shelfIndex: number
  activeSongMid: string
  activeSongPlaying: boolean
  refreshing: boolean
  isDark: boolean
  onRefreshIndex?: (index: number) => void
}) {
  const contentWidth = getSettingsContentWidth()
  const columnWidth = Math.round(contentWidth * SHELF_COLUMN_RATIO)
  const columns = useMemo(
    () => chunkBrowseShelfSongs(shelf.songs, BROWSE_SHELF_ROWS_PER_COL),
    [shelf.songs],
  )
  const songsRef = useRef(shelf.songs)
  songsRef.current = shelf.songs

  const playShelfAt = useCallback((index: number) => {
    void musicPlayer.playQueue(songsRef.current, index)
  }, [])

  const borderTint = browseBorderColor(isDark)
  const reasonBg: Color = isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.05)"

  return (
    <VStack
      alignment="center"
      spacing={12}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
    >
      <HStack
        spacing={8}
        modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
      >
        <Text font="title3" bold foregroundStyle="label" lineLimit={1}>
          {shelf.title}
        </Text>

        <Button
          action={() => {
            void musicPlayer.playQueue(songsRef.current, 0, { skipDisliked: true })
          }}
          modifiers={modifiers()
            .buttonStyle("plain")
            .accessibilityLabel(`播放 ${shelf.title}`)}
        >
          <HStack
            modifiers={modifiers()
              .padding(1)
              .background(borderTint)
              .clipShape("circle")}
          >
            <HStack
              modifiers={modifiers()
                .frame({ width: 26, height: 26 })
                .background("secondarySystemBackground")
                .clipShape("circle")
                .contentShape("circle")}
            >
              <Image systemName="play.fill" font="caption2" foregroundStyle={ACCENT} />
            </HStack>
          </HStack>
        </Button>

        <Spacer />

        {onRefreshIndex ? (
          <Button
            action={() => {
              if (!refreshing) onRefreshIndex(shelfIndex)
            }}
            modifiers={modifiers()
              .buttonStyle("plain")
              .opacity(refreshing ? 0.45 : 1)
              .accessibilityLabel(`${shelf.title}，${refreshing ? "更新中" : "换一批"}`)}
          >
            <HStack
              spacing={4}
              modifiers={modifiers()
                .padding({ horizontal: 10, vertical: 5 })
                .background("secondarySystemBackground")
                .clipShape("capsule")
                .contentShape("capsule")}
            >
              <Image systemName="arrow.clockwise" font="caption2" foregroundStyle="secondaryLabel" />
              <Text font="caption2" bold foregroundStyle="secondaryLabel" lineLimit={1}>
                {refreshing ? "更新中" : "换一批"}
              </Text>
            </HStack>
          </Button>
        ) : null}
      </HStack>

      <ScrollView
        axes="horizontal"
        scrollIndicator="hidden"
        modifiers={modifiers().frame({ width: contentWidth })}
      >
        <LazyHStack spacing={12} alignment="top">
          {columns.map((col, colIndex) => {
            const innerWidth = Math.max(180, columnWidth - SETTINGS_CARD_BORDER * 2)
            return (
              <VStack
                key={`${shelf.id}-col-${colIndex}-${col[0]?.mid ?? colIndex}`}
                alignment="center"
                spacing={0}
                modifiers={modifiers()
                  .padding(SETTINGS_CARD_BORDER)
                  .background(borderTint)
                  .clipShape({ type: "rect", cornerRadius: SETTINGS_CARD_RADIUS, style: "continuous" })}
              >
                <VStack
                  alignment="leading"
                  spacing={10}
                  modifiers={modifiers()
                    .padding(12)
                    .frame({ width: innerWidth, alignment: "leading" })
                    .background("secondarySystemBackground")
                    .clipShape({
                      type: "rect",
                      cornerRadius: SETTINGS_CARD_RADIUS - SETTINGS_CARD_BORDER,
                      style: "continuous",
                    })}
                >
                  {col.map((song, rowIndex) => {
                    const flatIndex = colIndex * BROWSE_SHELF_ROWS_PER_COL + rowIndex
                    return (
                      <BrowseShelfSongRow
                        key={`${song.mid}-${flatIndex}`}
                        song={song}
                        flatIndex={flatIndex}
                        rowWidth={innerWidth - 24}
                        reasonBg={reasonBg}
                        playingState={
                          activeSongMid && activeSongMid === song.mid ? activeSongPlaying : null
                        }
                        onPlayIndex={playShelfAt}
                      />
                    )
                  })}
                </VStack>
              </VStack>
            )
          })}
        </LazyHStack>
      </ScrollView>
    </VStack>
  )
}

function BrowseShelfSongRow({
  song,
  flatIndex,
  rowWidth,
  reasonBg,
  playingState,
  onPlayIndex,
}: {
  song: RecommendFeedSongItem
  flatIndex: number
  rowWidth: number
  reasonBg: Color
  playingState: boolean | null
  onPlayIndex: (index: number) => void
}) {
  const cover = useRemoteImage(song.coverUrl || buildBrowseAlbumCoverUrl(song.albumMid))
  const mainTapWidth = Math.max(120, rowWidth - SHELF_LIKE_COL_WIDTH - 8)
  const textWidth = Math.max(80, mainTapWidth - SHELF_COVER_SIZE - 10)
  const reasonText = cleanRecommendReason(song.reason)
  const reasonWidth = reasonText
    ? Math.min(Math.ceil(reasonText.length * REASON_CHAR_WIDTH), REASON_MAX_WIDTH)
    : 0
  const likeCountText = formatRecommendLikeCount(song.likeCountText)
  const handlePlay = () => onPlayIndex(flatIndex)

  return (
    <HStack
      spacing={8}
      modifiers={modifiers().frame({ width: rowWidth, alignment: "leading" })}
    >

      <HStack
        spacing={10}
        modifiers={modifiers()
          .frame({ width: mainTapWidth, alignment: "leading" })
          .contentShape({ type: "rect", cornerRadius: 8, style: "continuous" })
          .onTapGesture(handlePlay)}
      >
        <ZStack
          alignment="center"
          modifiers={modifiers().frame({ width: SHELF_COVER_SIZE, height: SHELF_COVER_SIZE })}
        >
          <CoverBox
            image={cover}
            size={SHELF_COVER_SIZE}
            cornerRadius={10}
            fallbackBackground="tertiarySystemBackground"
          />
          {playingState !== null ? (
            <HStack
              modifiers={modifiers()
                .frame({ width: SHELF_COVER_SIZE, height: SHELF_COVER_SIZE })
                .background("rgba(0, 0, 0, 0.36)")
                .clipShape({ type: "rect", cornerRadius: 10 })}
            >
              <HStack
                modifiers={modifiers()
                  .frame({ width: 24, height: 24 })
                  .background(<Circle modifiers={modifiers().foregroundStyle(ACCENT)} />)
                  .clipShape("circle")}
              >
                <Image
                  systemName={playingState ? "speaker.wave.2.fill" : "speaker.slash.fill"}
                  font="caption2"
                  foregroundStyle="white"
                />
              </HStack>
            </HStack>
          ) : null}
        </ZStack>

        <VStack
          alignment="leading"
          spacing={4}
          modifiers={modifiers().frame({ width: textWidth, alignment: "leading" })}
        >
          <HStack
            spacing={6}
            modifiers={modifiers().frame({ width: textWidth, alignment: "leading" })}
          >
            <Text
              font="subheadline"
              bold={playingState !== null}
              foregroundStyle={playingState !== null ? ACCENT : "label"}
              lineLimit={1}
              modifiers={modifiers()
                .frame({ maxWidth: "infinity", alignment: "leading" })
                .layoutPriority(1)}
            >
              {song.name}
            </Text>
            {reasonText ? (
              <HStack
                modifiers={modifiers()
                  .padding({ horizontal: 6, vertical: 2 })
                  .background(
                    <RoundedRectangle
                      cornerRadius={5}
                      style="continuous"
                      modifiers={modifiers().foregroundStyle(reasonBg)}
                    />,
                  )}
              >
                <Text
                  font="caption2"
                  foregroundStyle="secondaryLabel"
                  lineLimit={1}
                  modifiers={modifiers().frame({ width: reasonWidth, alignment: "center" })}
                >
                  {reasonText}
                </Text>
              </HStack>
            ) : null}
          </HStack>

          <Text
            font="caption"
            foregroundStyle="secondaryLabel"
            lineLimit={1}
            modifiers={modifiers().frame({ width: textWidth, alignment: "leading" })}
          >
            {song.singer}
          </Text>
        </VStack>
      </HStack>

      <RowLikeButton
        mid={song.mid}
        song={song}
        countText={likeCountText}
        onError={alertLikeError}
      />
    </HStack>
  )
}

export function BrowseCategoryMoodGrid({ isDark }: { isDark: boolean }) {
  const contentWidth = getSettingsContentWidth()
  const grid = splitColumns(contentWidth, 2, 10)
  const borderTint = browseBorderColor(isDark)

  const rows: BrowseCategoryShortcut[][] = []
  for (let i = 0; i < BROWSE_CATEGORY_SHORTCUTS.length; i += 2) {
    rows.push(BROWSE_CATEGORY_SHORTCUTS.slice(i, i + 2))
  }

  return (
    <VStack
      alignment="center"
      spacing={12}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
    >
      <BrowseSectionHeader
        icon="square.grid.2x2.fill"
        iconTint={ACCENT}
        title="曲风与场景"
        trailing={
          <Button
            action={() => openBrowseCategoriesSheet()}
            modifiers={modifiers().buttonStyle("plain")}
          >
            <HStack spacing={4}>
              <Text font="subheadline" bold foregroundStyle={ACCENT}>
                全部分类
              </Text>
              <Image systemName="chevron.right" font="caption2" bold foregroundStyle={ACCENT} />
            </HStack>
          </Button>
        }
      />

      <VStack
        alignment="center"
        spacing={10}
        modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
      >
        {rows.map((pair, rowIdx) => (
          <HStack
            key={`browse-cat-row-${rowIdx}`}
            spacing={grid.gap}
            modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
          >
            {pair.map(preset => (
              <BrowseCategoryCard
                key={`browse-cat-${preset.id}`}
                preset={preset}
                width={grid.itemWidth}
                borderTint={borderTint}
                isDark={isDark}
              />
            ))}
          </HStack>
        ))}
      </VStack>
    </VStack>
  )
}

function BrowseCategoryCard({
  preset,
  width,
  borderTint,
  isDark,
}: {
  preset: BrowseCategoryShortcut
  width: number
  borderTint: Color
  isDark: boolean
}) {
  const innerWidth = Math.max(110, width - 2)
  const colors = (isDark ? preset.darkColors : preset.lightColors) as Color[]

  return (
    <Button
      action={() => openBrowseCategoriesSheet(preset.id)}
      modifiers={modifiers().buttonStyle("plain")}
    >
      <VStack
        spacing={0}
        modifiers={modifiers()
          .padding(1)
          .background(borderTint)
          .clipShape({ type: "rect", cornerRadius: 18, style: "continuous" })}
      >
        <ZStack
          alignment="bottomTrailing"
          modifiers={modifiers()
            .frame({ width: innerWidth, height: 74 })
            .background(
              gradient("linear", {
                colors,
                startPoint: "topLeading",
                endPoint: "bottomTrailing",
              }),
            )
            .clipShape({ type: "rect", cornerRadius: 17, style: "continuous" })
            .contentShape({ type: "rect", cornerRadius: 17, style: "continuous" })}
        >
          <Image
            systemName={preset.icon}
            font="largeTitle"
            foregroundStyle="label"
            modifiers={modifiers()
              .opacity(isDark ? 0.14 : 0.08)
              .padding({ trailing: 10, bottom: 8 })}
          />

          <VStack
            alignment="leading"
            spacing={3}
            modifiers={modifiers()
              .padding({ horizontal: 14, vertical: 12 })
              .frame({ width: innerWidth, height: 74, alignment: "topLeading" })}
          >
            <Text font="subheadline" bold foregroundStyle="label" lineLimit={1}>
              {preset.title}
            </Text>
            <Text font="caption2" foregroundStyle="secondaryLabel" lineLimit={1}>
              {preset.subtitle}
            </Text>
          </VStack>
        </ZStack>
      </VStack>
    </Button>
  )
}
