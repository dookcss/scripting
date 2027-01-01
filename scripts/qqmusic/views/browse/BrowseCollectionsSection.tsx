import {
  Button,
  Circle,
  HStack,
  Image,
  LazyHStack,
  LazyVStack,
  LazyVGrid,
  Navigation,
  ScrollView,
  Spacer,
  Text,
  VStack,
  ZStack,
  modifiers,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "scripting"
import type { Color } from "scripting"
import {
  PlaylistItem,
  SingerItem,
  SongItem,
  ToplistGroup,
  ToplistItem,
  fetchToplistSongs,
} from "../../core/api"
import { musicPlayer } from "../../core/player-manager"
import { CoverBox } from "../CoverBox"
import { getRequestFailureMessage } from "../request-feedback"
import {
  SETTINGS_CARD_BORDER,
  SETTINGS_CARD_RADIUS,
  getSettingsContentWidth,
} from "../settings/settings-layout"
import { BorderedCard } from "../settings/SettingsPrimitives"
import {
  ACCENT,
  EmptyState,
  PlayableSongRow,
  PlaylistFavButton,
  SkeletonList,
  alertLikeError,
  usePlaybackMarker,
} from "../ui"
import { useRemoteImage } from "../useRemoteImage"
import {
  formatBrowseListenCount,
  formatToplistSongSubtitle,
  pickToplistPreviewSongs,
  resolveActiveToplistGroupIndex,
  splitHotPlaylists,
} from "./browse-helpers"
import {
  BrowseSectionHeader,
  browseBorderColor,
  openBrowsePlaylistSheet,
  openBrowseSingerSheet,
} from "./BrowsePrimitives"
import {
  HOT_PLAYLIST_GAP,
  HOT_PLAYLIST_LEAD_COVER,
  HOT_PLAYLIST_LEAD_PADDING,
  HOT_PLAYLIST_PREVIEW_COUNT,
  HOT_PLAYLIST_PREVIEW_WIDTH,
  HOT_PLAYLIST_ROW_GAP,
  getHotPlaylistGridLayout,
} from "./hot-playlist-layout"

export function BrowseHotPlaylistsSection({
  items,
  isDark,
  variant = "full",
}: {
  items: PlaylistItem[]
  isDark: boolean
  variant?: "preview" | "full"
}) {
  if (!items.length) return null
  const contentWidth = getSettingsContentWidth()
  const isPreview = variant === "preview"
  const { lead, rest } = splitHotPlaylists(items)
  const tiles = isPreview ? items.slice(0, HOT_PLAYLIST_PREVIEW_COUNT) : rest
  const grid = getHotPlaylistGridLayout(contentWidth)

  return (
    <VStack
      alignment="center"
      spacing={12}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
    >
      {!isPreview ? (
        <BrowseSectionHeader icon="music.note.list" iconTint={ACCENT} title="热门歌单" count={items.length} />
      ) : null}

      {!isPreview && lead ? <LeadHotPlaylistCard item={lead} isDark={isDark} /> : null}

      {isPreview ? (
        <ScrollView
          axes="horizontal"
          scrollIndicator="hidden"
          modifiers={modifiers().frame({ width: contentWidth })}
        >
          <LazyHStack spacing={HOT_PLAYLIST_GAP} alignment="top">
            {tiles.map(item => (
              <HotPlaylistGridTile
                key={item.dissid}
                item={item}
                isDark={isDark}
                tileWidth={HOT_PLAYLIST_PREVIEW_WIDTH}
                isPreview
              />
            ))}
          </LazyHStack>
        </ScrollView>
      ) : tiles.length > 0 ? (
        <LazyVGrid
          columns={Array.from({ length: grid.columns }, () => ({
            size: grid.itemWidth,
            spacing: grid.gap,
            alignment: "topLeading" as const,
          }))}
          spacing={HOT_PLAYLIST_ROW_GAP}
          alignment="leading"
          modifiers={modifiers().padding({ horizontal: grid.sideInset }).frame({ width: contentWidth })}
        >
          {tiles.map(item => (
            <HotPlaylistGridTile key={item.dissid} item={item} isDark={isDark} tileWidth={grid.itemWidth} />
          ))}
        </LazyVGrid>
      ) : null}
    </VStack>
  )
}

function LeadHotPlaylistCard({
  item,
  isDark,
}: {
  item: PlaylistItem
  isDark: boolean
}) {
  const cover = useRemoteImage(item.coverUrl)
  const borderTint = browseBorderColor(isDark)
  const listenText = formatBrowseListenCount(item.listenCount)
  const openWidth = getSettingsContentWidth()
    - SETTINGS_CARD_BORDER * 2
    - HOT_PLAYLIST_LEAD_PADDING * 2
    - 28
    - HOT_PLAYLIST_GAP
  const textWidth = openWidth - HOT_PLAYLIST_LEAD_COVER - HOT_PLAYLIST_GAP

  return (
    <BorderedCard
      borderColor={borderTint}
      surfaceColor="secondarySystemBackground"
      borderWidth={SETTINGS_CARD_BORDER}
      cornerRadius={SETTINGS_CARD_RADIUS}
      contentPadding={HOT_PLAYLIST_LEAD_PADDING}
      spacing={0}
    >
      <HStack
        spacing={12}
        alignment="center"
        modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
      >
        <HStack
          spacing={HOT_PLAYLIST_GAP}
          modifiers={modifiers()
            .frame({ width: openWidth, alignment: "leading" })
            .contentShape("rect")
            .onTapGesture(() => openBrowsePlaylistSheet(item))}
        >
          <CoverBox
            image={cover}
            size={HOT_PLAYLIST_LEAD_COVER}
            cornerRadius={14}
            fallbackSymbol="music.note.list"
            fallbackBackground="tertiarySystemBackground"
          />

          <VStack
            alignment="leading"
            spacing={5}
            modifiers={modifiers().frame({ width: textWidth, alignment: "leading" })}
          >
            <HStack spacing={4}>
              <Image systemName="flame.fill" font="caption2" foregroundStyle={ACCENT} />
              <Text font="caption2" bold foregroundStyle={ACCENT} lineLimit={1}>
                今日人气主推
              </Text>
            </HStack>
            <Text font="headline" bold foregroundStyle="label" lineLimit={2}
              modifiers={modifiers().frame({ width: textWidth, alignment: "leading" })}
            >
              {item.name}
            </Text>
            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}
              modifiers={modifiers().frame({ width: textWidth, alignment: "leading" })}
            >
              {[
                item.creator || "",
                item.songCount > 0 ? `${item.songCount} 首` : "",
                listenText ? `${listenText}次播放` : "",
              ]
                .filter(Boolean)
                .join(" · ") || "精选歌单"}
            </Text>
          </VStack>
        </HStack>

        <PlaylistFavButton dissid={item.dissid} onError={alertLikeError} />
      </HStack>
    </BorderedCard>
  )
}

function HotPlaylistGridTile({ item, isDark, tileWidth, isPreview = false }: {
  item: PlaylistItem
  isDark: boolean
  tileWidth: number
  isPreview?: boolean
}) {
  const cover = useRemoteImage(item.coverUrl)
  const listenText = formatBrowseListenCount(item.listenCount)
  const borderTint = browseBorderColor(isDark)
  const favBackdrop: Color = isDark ? "rgba(38, 38, 42, 0.92)" : "rgba(255, 255, 255, 0.94)"

  return (
    <VStack
      alignment="leading"
      spacing={6}
      modifiers={modifiers().frame({ width: tileWidth, alignment: "leading" })}
    >
      <ZStack
        alignment="bottomTrailing"
        modifiers={modifiers().frame({ width: tileWidth, height: tileWidth })}
      >
        <HStack
          modifiers={modifiers()
            .padding(1)
            .background(borderTint)
            .clipShape({ type: "rect", cornerRadius: 15, style: "continuous" })
            .contentShape({ type: "rect", cornerRadius: 15, style: "continuous" })
            .onTapGesture(() => openBrowsePlaylistSheet(item))}
        >
          <CoverBox
            image={cover}
            size={tileWidth - 2}
            cornerRadius={14}
            fallbackSymbol="music.note.list"
          />
        </HStack>

        <HStack
          modifiers={modifiers()
            .padding(1)
            .background(borderTint)
            .clipShape("circle")
            .padding(7)}
        >
          <HStack
            modifiers={modifiers()
              .frame({ width: 28, height: 28 })
              .background(<Circle modifiers={modifiers().foregroundStyle(favBackdrop)} />)
              .clipShape("circle")}
          >
            <PlaylistFavButton dissid={item.dissid} onError={alertLikeError} />
          </HStack>
        </HStack>
      </ZStack>

      <VStack
        alignment="leading"
        spacing={3}
        modifiers={modifiers()
          .frame({ width: tileWidth, alignment: "leading" })
          .contentShape("rect")
          .onTapGesture(() => openBrowsePlaylistSheet(item))}
      >
        <Text
          font="subheadline"
          bold
          foregroundStyle="label"
          lineLimit={isPreview ? 1 : { min: 2, max: 2, reservesSpace: true }}
          modifiers={modifiers().frame({ width: tileWidth, alignment: "leading" })}
        >
          {item.name}
        </Text>
        <Text font="caption2" foregroundStyle="secondaryLabel" lineLimit={1}>
          {listenText ? `${listenText}次播放` : `${item.songCount || 0} 首`}
        </Text>
      </VStack>
    </VStack>
  )
}

export function BrowseSingersStageSection({
  singers,
  isDark,
}: {
  singers: SingerItem[]
  isDark: boolean
}) {
  if (!singers.length) return null
  const contentWidth = getSettingsContentWidth()
  const borderTint = browseBorderColor(isDark)
  const ringColor: Color = isDark ? "rgba(255, 69, 58, 0.42)" : "rgba(255, 59, 48, 0.28)"

  return (
    <VStack
      alignment="center"
      spacing={12}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
    >
      <BrowseSectionHeader icon="music.mic" iconTint={ACCENT} title="精选艺人" />
      <ScrollView
        axes="horizontal"
        scrollIndicator="hidden"
        modifiers={modifiers().frame({ width: contentWidth })}
      >
        <LazyHStack spacing={10} alignment="top">
          {singers.map(singer => (
            <BrowseSingerCard
              key={singer.singerMid || String(singer.singerId)}
              singer={singer}
              borderTint={borderTint}
              ringColor={ringColor}
            />
          ))}
        </LazyHStack>
      </ScrollView>
    </VStack>
  )
}

function BrowseSingerCard({
  singer,
  borderTint,
  ringColor,
}: {
  singer: SingerItem
  borderTint: Color
  ringColor: Color
}) {
  const avatar = useRemoteImage(singer.singerPic)

  return (
    <Button
      action={() => openBrowseSingerSheet(singer)}
      modifiers={modifiers().buttonStyle("plain").accessibilityLabel(`查看${singer.singerName}的艺人主页`)}
    >
      <VStack
        spacing={0}
        modifiers={modifiers()
          .padding(1)
          .background(borderTint)
          .clipShape({ type: "rect", cornerRadius: 18, style: "continuous" })}
      >
        <VStack
          alignment="center"
          spacing={8}
          modifiers={modifiers()
            .padding({ horizontal: 10, vertical: 12 })
            .frame({ width: 96, alignment: "center" })
            .background("secondarySystemBackground")
            .clipShape({ type: "rect", cornerRadius: 17, style: "continuous" })
            .contentShape({ type: "rect", cornerRadius: 17, style: "continuous" })}
        >
          <HStack
            modifiers={modifiers()
              .frame({ width: 64, height: 64 })
              .background(<Circle modifiers={modifiers().foregroundStyle(ringColor)} />)
              .clipShape("circle")}
          >
            <CoverBox
              image={avatar}
              size={60}
              cornerRadius={30}
              fallbackSymbol="person.fill"
              fallbackBackground="tertiarySystemBackground"
            />
          </HStack>

          <Text
            font="caption"
            bold
            foregroundStyle="label"
            lineLimit={1}
            modifiers={modifiers().frame({ width: 76, alignment: "center" })}
          >
            {singer.singerName}
          </Text>
        </VStack>
      </VStack>
    </Button>
  )
}

export function BrowseToplistHubSection({
  groups,
  selectedGroupIdx,
  isDark,
  onSelectGroupIdx,
}: {
  groups: ToplistGroup[]
  selectedGroupIdx: number
  isDark: boolean
  onSelectGroupIdx: (index: number) => void
}) {
  const nonEmptyGroups = useMemo(
    () => groups.filter(group => group.items.length > 0),
    [groups],
  )
  if (!nonEmptyGroups.length) return null

  const contentWidth = getSettingsContentWidth()
  const safeIndex = resolveActiveToplistGroupIndex(nonEmptyGroups, selectedGroupIdx)
  const activeGroup = nonEmptyGroups[safeIndex]
  const borderTint = browseBorderColor(isDark)
  const activeChipBg: Color = isDark ? "rgba(255, 69, 58, 0.22)" : "rgba(255, 59, 48, 0.12)"

  return (
    <VStack
      alignment="center"
      spacing={12}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
    >
      {nonEmptyGroups.length > 1 ? (
        <ScrollView
          axes="horizontal"
          scrollIndicator="hidden"
          modifiers={modifiers().frame({ width: contentWidth })}
        >
          <LazyHStack spacing={8} alignment="center">
            {nonEmptyGroups.map((group, idx) => {
              const active = idx === safeIndex
              return (
                <Button
                  key={`top-group-${group.groupName}-${idx}`}
                  action={() => onSelectGroupIdx(idx)}
                  modifiers={modifiers().buttonStyle("plain")}
                >
                  <HStack
                    modifiers={modifiers()
                      .padding({ horizontal: 13, vertical: 7 })
                      .background(active ? activeChipBg : "secondarySystemBackground")
                      .clipShape("capsule")
                      .contentShape("capsule")}
                  >
                    <Text
                      font="subheadline"
                      bold={active}
                      foregroundStyle={active ? ACCENT : "secondaryLabel"}
                      lineLimit={1}
                    >
                      {group.groupName}
                    </Text>
                  </HStack>
                </Button>
              )
            })}
          </LazyHStack>
        </ScrollView>
      ) : null}

      <VStack
        alignment="center"
        spacing={10}
        modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
      >
        {activeGroup.items.map(item => (
          <ToplistShowcaseRowCard
            key={`toplist-row-${item.topId}`}
            item={item}
            borderTint={borderTint}
            isDark={isDark}
          />
        ))}
      </VStack>
    </VStack>
  )
}

function ToplistShowcaseRowCard({
  item,
  borderTint,
  isDark,
}: {
  item: ToplistItem
  borderTint: Color
  isDark: boolean
}) {
  const cover = useRemoteImage(item.picUrl)
  const previewSongs = pickToplistPreviewSongs(item, 3)

  function openDetail() {
    Navigation.present({
      element: (
        <ToplistDetailView topId={item.topId} title={item.title} coverUrl={item.picUrl} />
      ),
      modalPresentationStyle: "pageSheet",
    })
  }

  return (
    <Button action={openDetail} modifiers={modifiers().buttonStyle("plain")}>
      <BorderedCard
        borderColor={borderTint}
        surfaceColor="secondarySystemBackground"
        borderWidth={SETTINGS_CARD_BORDER}
        cornerRadius={SETTINGS_CARD_RADIUS}
        contentPadding={12}
        spacing={0}
      >
        <HStack
          spacing={12}
          alignment="center"
          modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
        >
          <CoverBox
            image={cover}
            size={84}
            cornerRadius={14}
            fallbackSymbol="chart.bar.fill"
            fallbackBackground="tertiarySystemBackground"
          />

          <VStack
            alignment="leading"
            spacing={4}
            modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
          >
            <HStack spacing={6} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
              <Text font="headline" bold foregroundStyle="label" lineLimit={1}>
                {item.title}
              </Text>
              <Spacer />
              <Image systemName="chevron.right" font="caption" foregroundStyle="tertiaryLabel" />
            </HStack>

            {previewSongs.length > 0 ? (
              <VStack
                alignment="leading"
                spacing={2}
                modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
              >
                {previewSongs.map((line, idx) => (
                  <HStack key={`${item.topId}-song-${idx}`} spacing={4}>
                    <Text
                      font="caption2"
                      bold
                      monospacedDigit
                      foregroundStyle={idx === 0 ? ACCENT : isDark ? "secondaryLabel" : "tertiaryLabel"}
                      modifiers={modifiers().frame({ width: 13, alignment: "leading" })}
                    >
                      {`${idx + 1}`}
                    </Text>
                    <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
                      {line}
                    </Text>
                  </HStack>
                ))}
              </VStack>
            ) : (
              <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={2}>
                {item.intro || "查看完整实时榜单曲目"}
              </Text>
            )}
          </VStack>
        </HStack>
      </BorderedCard>
    </Button>
  )
}

export function ToplistDetailView({
  topId,
  title,
  coverUrl,
}: {
  topId: number
  title: string
  coverUrl: string
}) {
  const dismiss = Navigation.useDismiss()
  const [songs, setSongs] = useState<SongItem[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const cover = useRemoteImage(coverUrl)
  const playback = usePlaybackMarker()
  const songsRef = useRef(songs)
  songsRef.current = songs
  const playAtIndex = useCallback((idx: number) => {
    void musicPlayer.playQueue(songsRef.current, idx)
  }, [])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError(null)
    fetchToplistSongs(topId, 100)
      .then(res => {
        if (!cancelled) setSongs(res.songs)
      })
      .catch(err => {
        if (!cancelled) setError(getRequestFailureMessage(err, "榜单曲目暂未加载，请稍后再试。"))
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })
    return () => {
      cancelled = true
    }
  }, [topId])

  return (
    <ScrollView
      axes="vertical"
      modifiers={modifiers().background("systemBackground")}
    >
      <VStack
        alignment="leading"
        spacing={20}
        modifiers={modifiers()
          .padding({ horizontal: 16, top: 16, bottom: 32 })
          .frame({ maxWidth: "infinity", alignment: "leading" })}
      >
        <HStack spacing={14} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
          <CoverBox image={cover} size={92} cornerRadius={14} fallbackSymbol="chart.bar.fill" />
          <VStack
            alignment="leading"
            spacing={6}
            modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
          >
            <Text font="title2" bold foregroundStyle="label" lineLimit={2}>
              {title}
            </Text>
            <Text font="caption" foregroundStyle="secondaryLabel">
              {loading ? "正在加载…" : error ? "加载失败" : `共 ${songs.length} 首曲目`}
            </Text>
            <Button
              action={() => {
                if (songs.length) void musicPlayer.playQueue(songs, 0, { skipDisliked: true })
              }}
              modifiers={modifiers().buttonStyle("plain")}
            >
              <HStack
                spacing={5}
                modifiers={modifiers()
                  .padding({ horizontal: 12, vertical: 6 })
                  .background(ACCENT)
                  .clipShape("capsule")
                  .contentShape("capsule")}
              >
                <Image systemName="play.fill" font="caption2" bold foregroundStyle="white" />
                <Text font="caption" bold foregroundStyle="white">
                  播放全部
                </Text>
              </HStack>
            </Button>
          </VStack>

          <Button action={() => dismiss()} modifiers={modifiers().buttonStyle("plain")}>
            <HStack
              modifiers={modifiers()
                .frame({ width: 30, height: 30 })
                .background(<Circle modifiers={modifiers().foregroundStyle("tertiarySystemBackground")} />)
                .contentShape("circle")}
            >
              <Image systemName="xmark" font="caption" bold foregroundStyle="secondaryLabel" />
            </HStack>
          </Button>
        </HStack>

        {loading ? (
          <SkeletonList count={6} />
        ) : error ? (
          <EmptyState icon="wifi.exclamationmark" title="加载失败" message={error} />
        ) : (
          <LazyVStack alignment="leading" spacing={4} modifiers={modifiers().frame({ maxWidth: "infinity" })}>
            {songs.map((song, index) => (
              <PlayableSongRow
                key={`${song.mid}-${index}`}
                index={index}
                mid={song.mid}
                playState={playback?.mid === song.mid ? (playback.playing ? "playing" : "paused") : null}
                title={song.name}
                subtitle={formatToplistSongSubtitle(song)}
                onPlayIndex={playAtIndex}
                likeSong={song}
                onLikeError={alertLikeError}
              />
            ))}
          </LazyVStack>
        )}
      </VStack>
    </ScrollView>
  )
}
