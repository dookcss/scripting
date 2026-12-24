import {
  Button,
  Circle,
  HStack,
  Image,
  LazyHStack,
  LazyVStack,
  ScrollView,
  Spacer,
  Text,
  VStack,
  ZStack,
  gradient,
  modifiers,
} from "scripting"
import type { Color } from "scripting"
import type { AlbumItem, SingerItem, SongItem, SonglistItem } from "../../core/api"
import { CoverBox } from "../CoverBox"
import { useRemoteImage } from "../useRemoteImage"
import {
  ACCENT,
  EmptyState,
  PlaylistFavButton,
  RowLikeButton,
  alertLikeError,
} from "../ui"
import {
  SETTINGS_CARD_BORDER,
  SETTINGS_CARD_RADIUS,
  getSettingsContentWidth,
  splitColumns,
} from "../settings/settings-layout"
import { BorderedCard, StatusPill } from "../settings/SettingsPrimitives"
import {
  SEARCH_TABS,
  SearchResults,
  SearchViewTab,
  buildAlbumCoverUrl,
  formatAlbumSubtitle,
  formatDurationSeconds,
  formatSongSubtitle,
  formatSonglistSubtitle,
  getTabResultCount,
  isAllResultsEmpty,
} from "./search-helpers"
import {
  SearchSectionHeader,
  openSearchAlbumSheet,
  openSearchSingerSheet,
  openSearchSonglistSheet,
  searchBorderColor,
} from "./SearchPrimitives"

export function SearchTabBar({
  activeTab,
  results,
  isDark,
  onSelectTab,
}: {
  activeTab: SearchViewTab
  results: SearchResults
  isDark: boolean
  onSelectTab: (tab: SearchViewTab) => void
}) {
  const contentWidth = getSettingsContentWidth()
  const grid = splitColumns(contentWidth, SEARCH_TABS.length, 6)
  const activeBg: Color = isDark ? "rgba(255, 59, 48, 0.22)" : "rgba(255, 59, 48, 0.12)"

  return (
    <HStack
      spacing={grid.gap}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
    >
      {SEARCH_TABS.map(tab => {
        const selected = activeTab === tab.key
        const count = getTabResultCount(results, tab.key)
        const title = tab.key !== "all" && count > 0 ? `${tab.label} ${count}` : tab.label
        return (
          <Button
            key={tab.key}
            action={() => onSelectTab(tab.key)}
            modifiers={modifiers().buttonStyle("plain")}
          >
            <HStack
              alignment="center"
              spacing={3}
              modifiers={modifiers()
                .padding({ horizontal: 4, vertical: 7 })
                .frame({ width: grid.itemWidth, height: 34, alignment: "center" })
                .background(selected ? activeBg : "secondarySystemBackground")
                .clipShape("capsule")
                .contentShape("capsule")}
            >
              <Text
                font="caption"
                bold={selected}
                monospacedDigit
                foregroundStyle={selected ? ACCENT : "secondaryLabel"}
                lineLimit={1}
              >
                {title}
              </Text>
            </HStack>
          </Button>
        )
      })}
    </HStack>
  )
}

export function SearchResultsSection({
  keyword,
  activeTab,
  results,
  playingMid,
  isPlaybackPlaying,
  isDark,
  onSelectTab,
  onPlaySong,
  onPlayAllSongs,
  onSelectSuggestion,
}: {
  keyword: string
  activeTab: SearchViewTab
  results: SearchResults
  playingMid: string
  isPlaybackPlaying: boolean
  isDark: boolean
  onSelectTab: (tab: SearchViewTab) => void
  onPlaySong: (song: SongItem, index: number) => void
  onPlayAllSongs: () => void
  onSelectSuggestion: (word: string) => void
}) {
  const contentWidth = getSettingsContentWidth()

  if (isAllResultsEmpty(results)) {
    return (
      <VStack
        alignment="center"
        spacing={14}
        modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
      >
        <EmptyState
          icon="magnifyingglass"
          title={`未找到与「${keyword}」相关的音乐`}
          message="试试精简关键词、更换歌手名，或点击下方热词"
        />
        <HStack spacing={8}>
          {["周杰伦", "晴天", "陈奕迅"].map(word => (
            <Button
              key={`suggest-${word}`}
              action={() => onSelectSuggestion(word)}
              modifiers={modifiers().buttonStyle("plain")}
            >
              <StatusPill
                icon="magnifyingglass"
                text={word}
                foreground="label"
                pillBackground="secondarySystemBackground"
              />
            </Button>
          ))}
        </HStack>
      </VStack>
    )
  }

  if (activeTab === "all") {
    return (
      <CompositeResultsView
        results={results}
        playingMid={playingMid}
        isPlaybackPlaying={isPlaybackPlaying}
        isDark={isDark}
        onSelectTab={onSelectTab}
        onPlaySong={onPlaySong}
        onPlayAllSongs={onPlayAllSongs}
      />
    )
  }

  if (activeTab === "song") {
    return results.song.length === 0 ? (
      <EmptyState icon="music.note" title="暂无匹配单曲" message="试试切换「综合」或更换关键词" />
    ) : (
      <VStack
        alignment="center"
        spacing={10}
        modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
      >
        <SearchSectionHeader
          icon="music.note"
          iconTint={ACCENT}
          title="单曲结果"
          count={results.song.length}
          trailing={
            <Button action={onPlayAllSongs} modifiers={modifiers().buttonStyle("plain")}>
              <HStack
                spacing={5}
                modifiers={modifiers()
                  .padding({ horizontal: 10, vertical: 5 })
                  .background(ACCENT)
                  .clipShape("capsule")}
              >
                <Image systemName="play.fill" font="caption2" foregroundStyle="white" />
                <Text font="caption2" bold foregroundStyle="white">
                  播放全部
                </Text>
              </HStack>
            </Button>
          }
        />

        <LazyVStack spacing={8} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
          {results.song.map((song, index) => (
            <SearchSongRow
              key={`${song.mid}-${index}`}
              song={song}
              index={index}
              playingState={playingMid === song.mid ? isPlaybackPlaying : null}
              isDark={isDark}
              onPlay={onPlaySong}
            />
          ))}
        </LazyVStack>
      </VStack>
    )
  }

  if (activeTab === "singer") {
    return results.singer.length === 0 ? (
      <EmptyState icon="music.mic" title="暂无匹配歌手" message="试试切换「综合」或更换关键词" />
    ) : (
      <LazyVStack spacing={8} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
        {results.singer.map((singer, index) => (
          <SearchSingerRow
            key={`${singer.singerMid}-${index}`}
            singer={singer}
            isDark={isDark}
          />
        ))}
      </LazyVStack>
    )
  }

  if (activeTab === "album") {
    return results.album.length === 0 ? (
      <EmptyState icon="opticaldisc.fill" title="暂无匹配专辑" message="试试切换「综合」或更换关键词" />
    ) : (
      <LazyVStack spacing={8} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
        {results.album.map((album, index) => (
          <SearchAlbumRow
            key={`${album.albumMid}-${index}`}
            album={album}
            isDark={isDark}
          />
        ))}
      </LazyVStack>
    )
  }

  return results.songlist.length === 0 ? (
    <EmptyState icon="square.stack.fill" title="暂无匹配歌单" message="试试切换「综合」或更换关键词" />
  ) : (
    <LazyVStack spacing={8} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
      {results.songlist.map((item, index) => (
        <SearchSonglistRow
          key={`${item.dissid}-${index}`}
          item={item}
          isDark={isDark}
        />
      ))}
    </LazyVStack>
  )
}

function CompositeResultsView({
  results,
  playingMid,
  isPlaybackPlaying,
  isDark,
  onSelectTab,
  onPlaySong,
  onPlayAllSongs,
}: {
  results: SearchResults
  playingMid: string
  isPlaybackPlaying: boolean
  isDark: boolean
  onSelectTab: (tab: SearchViewTab) => void
  onPlaySong: (song: SongItem, index: number) => void
  onPlayAllSongs: () => void
}) {
  const contentWidth = getSettingsContentWidth()
  const topSinger = results.singer[0] ?? null
  const topSong = !topSinger ? (results.song[0] ?? null) : null
  const songStartOffset = topSong ? 1 : 0
  const topSongs = results.song.slice(songStartOffset, songStartOffset + 6)
  const previewAlbums = results.album.slice(0, 10)
  const previewSonglists = results.songlist.slice(0, 10)

  return (
    <VStack
      alignment="center"
      spacing={22}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
    >

      {topSinger ? (
        <TopSingerSpotlightCard singer={topSinger} isDark={isDark} />
      ) : topSong ? (
        <TopSongSpotlightCard
          song={topSong}
          playingState={playingMid === topSong.mid ? isPlaybackPlaying : null}
          isDark={isDark}
          onPlay={() => onPlaySong(topSong, 0)}
        />
      ) : null}

      {topSongs.length > 0 ? (
        <VStack
          alignment="center"
          spacing={10}
          modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
        >
          <SearchSectionHeader
            icon="music.note"
            iconTint={ACCENT}
            title={topSong ? "更多单曲" : "单曲"}
            count={results.song.length}
            trailing={
              <HStack spacing={10}>
                <Button action={onPlayAllSongs} modifiers={modifiers().buttonStyle("plain")}>
                  <HStack spacing={4}>
                    <Image systemName="play.fill" font="caption2" bold foregroundStyle={ACCENT} />
                    <Text font="subheadline" bold foregroundStyle={ACCENT}>
                      播放
                    </Text>
                  </HStack>
                </Button>
                {results.song.length > songStartOffset + 6 ? (
                  <Button action={() => onSelectTab("song")} modifiers={modifiers().buttonStyle("plain")}>
                    <HStack spacing={3}>
                      <Text font="subheadline" foregroundStyle="secondaryLabel">
                        全部
                      </Text>
                      <Image systemName="chevron.right" font="caption2" foregroundStyle="tertiaryLabel" />
                    </HStack>
                  </Button>
                ) : null}
              </HStack>
            }
          />

          <VStack spacing={8} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
            {topSongs.map((song, idx) => {
              const realIndex = songStartOffset + idx
              return (
                <SearchSongRow
                  key={`top-${song.mid}-${realIndex}`}
                  song={song}
                  index={realIndex}
                  playingState={playingMid === song.mid ? isPlaybackPlaying : null}
                  isDark={isDark}
                  onPlay={onPlaySong}
                />
              )
            })}
          </VStack>
        </VStack>
      ) : null}

      {previewAlbums.length > 0 ? (
        <VStack
          alignment="center"
          spacing={12}
          modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
        >
          <SearchSectionHeader
            icon="opticaldisc.fill"
            title="专辑"
            count={results.album.length}
            trailing={
              results.album.length > 3 ? (
                <Button action={() => onSelectTab("album")} modifiers={modifiers().buttonStyle("plain")}>
                  <HStack spacing={3}>
                    <Text font="subheadline" foregroundStyle="secondaryLabel">
                      全部
                    </Text>
                    <Image systemName="chevron.right" font="caption2" foregroundStyle="tertiaryLabel" />
                  </HStack>
                </Button>
              ) : null
            }
          />
          <ScrollView axes="horizontal" scrollIndicator="hidden" modifiers={modifiers().frame({ width: contentWidth })}>
            <LazyHStack spacing={12} alignment="top">
              {previewAlbums.map(album => (
                <AlbumTileCard key={album.albumMid} album={album} />
              ))}
            </LazyHStack>
          </ScrollView>
        </VStack>
      ) : null}

      {previewSonglists.length > 0 ? (
        <VStack
          alignment="center"
          spacing={12}
          modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
        >
          <SearchSectionHeader
            icon="square.stack.fill"
            title="歌单"
            count={results.songlist.length}
            trailing={
              results.songlist.length > 3 ? (
                <Button action={() => onSelectTab("songlist")} modifiers={modifiers().buttonStyle("plain")}>
                  <HStack spacing={3}>
                    <Text font="subheadline" foregroundStyle="secondaryLabel">
                      全部
                    </Text>
                    <Image systemName="chevron.right" font="caption2" foregroundStyle="tertiaryLabel" />
                  </HStack>
                </Button>
              ) : null
            }
          />
          <ScrollView axes="horizontal" scrollIndicator="hidden" modifiers={modifiers().frame({ width: contentWidth })}>
            <LazyHStack spacing={12} alignment="top">
              {previewSonglists.map(item => (
                <SonglistTileCard key={item.dissid} item={item} isDark={isDark} />
              ))}
            </LazyHStack>
          </ScrollView>
        </VStack>
      ) : null}
    </VStack>
  )
}

function TopSingerSpotlightCard({ singer, isDark }: { singer: SingerItem; isDark: boolean }) {
  const avatar = useRemoteImage(singer.singerPic)
  const contentWidth = getSettingsContentWidth()
  const borderTint: Color = isDark ? "rgba(255, 92, 108, 0.30)" : "rgba(255, 59, 48, 0.20)"
  const surfaceGradient = gradient("linear", {
    colors: isDark ? ["#29151C", "#191922"] : ["#FFF6F7", "#F7F8FC"],
    startPoint: "topLeading",
    endPoint: "bottomTrailing",
  })

  return (
    <Button action={() => openSearchSingerSheet(singer)} modifiers={modifiers().buttonStyle("plain")}>
      <VStack
        spacing={0}
        modifiers={modifiers()
          .padding(1)
          .background(borderTint)
          .clipShape({ type: "rect", cornerRadius: SETTINGS_CARD_RADIUS, style: "continuous" })}
      >
        <HStack
          spacing={14}
          alignment="center"
          modifiers={modifiers()
            .padding(14)
            .frame({ width: contentWidth - 2, alignment: "leading" })
            .background(surfaceGradient)
            .clipShape({ type: "rect", cornerRadius: SETTINGS_CARD_RADIUS - 1, style: "continuous" })
            .contentShape({ type: "rect", cornerRadius: SETTINGS_CARD_RADIUS - 1, style: "continuous" })}
        >
          <CoverBox
            image={avatar}
            size={62}
            cornerRadius={31}
            fallbackSymbol="music.mic"
            fallbackBackground="tertiarySystemBackground"
          />

          <VStack
            alignment="leading"
            spacing={4}
            modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
          >
            <StatusPill
              icon="sparkles"
              text="最佳匹配 · 歌手主页"
              foreground={ACCENT}
              pillBackground={isDark ? "rgba(255, 69, 58, 0.22)" : "rgba(255, 59, 48, 0.12)"}
            />
            <Text font="headline" bold foregroundStyle="label" lineLimit={1}>
              {singer.singerName}
            </Text>
            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
              艺人主页 · 查看全部热门作品与歌手资料
            </Text>
          </VStack>

          <Image systemName="chevron.right" font="subheadline" bold foregroundStyle={ACCENT} />
        </HStack>
      </VStack>
    </Button>
  )
}

function TopSongSpotlightCard({
  song,
  playingState,
  isDark,
  onPlay,
}: {
  song: SongItem
  playingState: boolean | null
  isDark: boolean
  onPlay: () => void
}) {
  const cover = useRemoteImage(buildAlbumCoverUrl(song.albumMid))
  const contentWidth = getSettingsContentWidth()
  const borderTint: Color = isDark ? "rgba(255, 92, 108, 0.30)" : "rgba(255, 59, 48, 0.20)"
  const surfaceGradient = gradient("linear", {
    colors: isDark ? ["#29151C", "#191922"] : ["#FFF6F7", "#F7F8FC"],
    startPoint: "topLeading",
    endPoint: "bottomTrailing",
  })

  return (
    <VStack
      spacing={0}
      modifiers={modifiers()
        .padding(1)
        .background(borderTint)
        .clipShape({ type: "rect", cornerRadius: SETTINGS_CARD_RADIUS, style: "continuous" })}
    >
      <HStack
        spacing={12}
        alignment="center"
        modifiers={modifiers()
          .padding(14)
          .frame({ width: contentWidth - 2, alignment: "leading" })
          .background(surfaceGradient)
          .clipShape({ type: "rect", cornerRadius: SETTINGS_CARD_RADIUS - 1, style: "continuous" })}
      >
        <HStack
          spacing={12}
          modifiers={modifiers()
            .frame({ maxWidth: "infinity", alignment: "leading" })
            .contentShape("rect")
            .onTapGesture(onPlay)}
        >
          <CoverBox
            image={cover}
            size={60}
            cornerRadius={12}
            fallbackSymbol="music.note"
            fallbackBackground="tertiarySystemBackground"
          />

          <VStack
            alignment="leading"
            spacing={4}
            modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
          >
            <StatusPill
              icon="music.note"
              text={playingState !== null ? (playingState ? "正在播放" : "已暂停") : "最佳匹配 · 单曲"}
              foreground={ACCENT}
              pillBackground={isDark ? "rgba(255, 69, 58, 0.22)" : "rgba(255, 59, 48, 0.12)"}
            />
            <Text font="headline" bold foregroundStyle="label" lineLimit={1}>
              {song.name}
            </Text>
            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
              {formatSongSubtitle(song)}
            </Text>
          </VStack>
        </HStack>

        <RowLikeButton mid={song.mid} song={song} onError={alertLikeError} />

        <Button action={onPlay} modifiers={modifiers().buttonStyle("plain")}>
          <HStack
            modifiers={modifiers()
              .frame({ width: 34, height: 34 })
              .background(<Circle modifiers={modifiers().foregroundStyle(ACCENT)} />)
              .contentShape("circle")}
          >
            <Image
              systemName={playingState ? "pause.fill" : "play.fill"}
              font="caption"
              bold
              foregroundStyle="white"
            />
          </HStack>
        </Button>
      </HStack>
    </VStack>
  )
}

function SearchSongRow({
  song,
  index,
  playingState,
  isDark,
  onPlay,
}: {
  song: SongItem
  index: number
  playingState: boolean | null
  isDark: boolean
  onPlay: (song: SongItem, index: number) => void
}) {
  const cover = useRemoteImage(buildAlbumCoverUrl(song.albumMid))
  const borderTint = searchBorderColor(isDark)
  const durationText = formatDurationSeconds(song.duration)
  const handlePlay = () => onPlay(song, index)

  return (
    <BorderedCard
      borderColor={playingState !== null ? ACCENT : borderTint}
      surfaceColor="secondarySystemBackground"
      borderWidth={SETTINGS_CARD_BORDER}
      cornerRadius={16}
      contentPadding={{ horizontal: 11, vertical: 10 }}
      spacing={0}
    >
      <HStack
        spacing={10}
        alignment="center"
        modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
      >

        <HStack
          spacing={11}
          modifiers={modifiers()
            .frame({ maxWidth: "infinity", alignment: "leading" })
            .contentShape("rect")
            .onTapGesture(handlePlay)}
        >
          <ZStack alignment="center" modifiers={modifiers().frame({ width: 48, height: 48 })}>
            <CoverBox
              image={cover}
              size={48}
              cornerRadius={10}
              fallbackSymbol="music.note"
              fallbackBackground="tertiarySystemBackground"
            />
            {playingState !== null ? (
              <HStack
                modifiers={modifiers()
                  .frame({ width: 48, height: 48 })
                  .background("rgba(0, 0, 0, 0.36)")
                  .clipShape({ type: "rect", cornerRadius: 10 })}
              >
                <HStack
                  modifiers={modifiers()
                    .frame({ width: 24, height: 24 })
                    .background(<Circle modifiers={modifiers().foregroundStyle(ACCENT)} />)
                    .contentShape("circle")}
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
            spacing={3}
            modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
          >
            <Text
              font="subheadline"
              bold={playingState !== null}
              foregroundStyle={playingState !== null ? ACCENT : "label"}
              lineLimit={1}
            >
              {song.name}
            </Text>
            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
              {durationText ? `${formatSongSubtitle(song)} · ${durationText}` : formatSongSubtitle(song)}
            </Text>
          </VStack>
        </HStack>

        <RowLikeButton mid={song.mid} song={song} onError={alertLikeError} />

        <Button action={handlePlay} modifiers={modifiers().buttonStyle("plain")}>
          <HStack modifiers={modifiers().frame({ width: 28, height: 28 }).contentShape("circle")}>
            <Image
              systemName={playingState ? "waveform" : "play.circle.fill"}
              font="title3"
              foregroundStyle={ACCENT}
            />
          </HStack>
        </Button>
      </HStack>
    </BorderedCard>
  )
}

function SearchSingerRow({ singer, isDark }: { singer: SingerItem; isDark: boolean }) {
  const avatar = useRemoteImage(singer.singerPic)
  const borderTint = searchBorderColor(isDark)

  return (
    <Button
      action={() => openSearchSingerSheet(singer)}
      modifiers={modifiers().buttonStyle("plain")}
    >
      <BorderedCard
        borderColor={borderTint}
        surfaceColor="secondarySystemBackground"
        borderWidth={SETTINGS_CARD_BORDER}
        cornerRadius={16}
        contentPadding={{ horizontal: 12, vertical: 10 }}
        spacing={0}
      >
        <HStack
          spacing={12}
          alignment="center"
          modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
        >
          <CoverBox
            image={avatar}
            size={48}
            cornerRadius={24}
            fallbackSymbol="music.mic"
            fallbackBackground="tertiarySystemBackground"
          />

          <VStack
            alignment="leading"
            spacing={3}
            modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
          >
            <Text font="subheadline" bold foregroundStyle="label" lineLimit={1}>
              {singer.singerName}
            </Text>
            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
              歌手主页
            </Text>
          </VStack>

          <Image systemName="chevron.right" font="caption" foregroundStyle="tertiaryLabel" />
        </HStack>
      </BorderedCard>
    </Button>
  )
}

function SearchAlbumRow({ album, isDark }: { album: AlbumItem; isDark: boolean }) {
  const cover = useRemoteImage(album.coverUrl)
  const borderTint = searchBorderColor(isDark)

  return (
    <Button
      action={() => openSearchAlbumSheet(album)}
      modifiers={modifiers().buttonStyle("plain")}
    >
      <BorderedCard
        borderColor={borderTint}
        surfaceColor="secondarySystemBackground"
        borderWidth={SETTINGS_CARD_BORDER}
        cornerRadius={16}
        contentPadding={{ horizontal: 12, vertical: 10 }}
        spacing={0}
      >
        <HStack
          spacing={12}
          alignment="center"
          modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
        >
          <CoverBox
            image={cover}
            size={48}
            cornerRadius={10}
            fallbackSymbol="opticaldisc"
            fallbackBackground="tertiarySystemBackground"
          />

          <VStack
            alignment="leading"
            spacing={3}
            modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
          >
            <Text font="subheadline" bold foregroundStyle="label" lineLimit={1}>
              {album.name}
            </Text>
            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
              {formatAlbumSubtitle(album)}
            </Text>
          </VStack>

          <Image systemName="chevron.right" font="caption" foregroundStyle="tertiaryLabel" />
        </HStack>
      </BorderedCard>
    </Button>
  )
}

function SearchSonglistRow({ item, isDark }: { item: SonglistItem; isDark: boolean }) {
  const cover = useRemoteImage(item.coverUrl)
  const borderTint = searchBorderColor(isDark)
  const handleOpen = () => openSearchSonglistSheet(item)

  return (
    <BorderedCard
      borderColor={borderTint}
      surfaceColor="secondarySystemBackground"
      borderWidth={SETTINGS_CARD_BORDER}
      cornerRadius={16}
      contentPadding={{ horizontal: 12, vertical: 10 }}
      spacing={0}
    >
      <HStack
        spacing={10}
        alignment="center"
        modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
      >

        <HStack
          spacing={12}
          modifiers={modifiers()
            .frame({ maxWidth: "infinity", alignment: "leading" })
            .contentShape("rect")
            .onTapGesture(handleOpen)}
        >
          <CoverBox
            image={cover}
            size={48}
            cornerRadius={10}
            fallbackSymbol="music.note.list"
            fallbackBackground="tertiarySystemBackground"
          />

          <VStack
            alignment="leading"
            spacing={3}
            modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
          >
            <Text font="subheadline" bold foregroundStyle="label" lineLimit={1}>
              {item.name}
            </Text>
            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
              {formatSonglistSubtitle(item)}
            </Text>
          </VStack>
        </HStack>

        <PlaylistFavButton dissid={item.dissid} onError={alertLikeError} />

        <Button action={handleOpen} modifiers={modifiers().buttonStyle("plain")}>
          <HStack modifiers={modifiers().frame({ width: 24, height: 28 }).contentShape("circle")}>
            <Image systemName="chevron.right" font="caption" foregroundStyle="tertiaryLabel" />
          </HStack>
        </Button>
      </HStack>
    </BorderedCard>
  )
}

function AlbumTileCard({ album }: { album: AlbumItem }) {
  const cover = useRemoteImage(album.coverUrl)

  return (
    <Button action={() => openSearchAlbumSheet(album)} modifiers={modifiers().buttonStyle("plain")}>
      <VStack
        alignment="leading"
        spacing={6}
        modifiers={modifiers().frame({ width: 120, alignment: "leading" })}
      >
        <CoverBox
          image={cover}
          size={120}
          cornerRadius={14}
          fallbackSymbol="opticaldisc"
          fallbackBackground="secondarySystemBackground"
        />
        <VStack
          alignment="leading"
          spacing={3}
          modifiers={modifiers().frame({ width: 120, alignment: "leading" })}
        >
          <Text font="subheadline" bold foregroundStyle="label" lineLimit={1}>
            {album.name}
          </Text>
          <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
            {album.singer}
          </Text>
        </VStack>
      </VStack>
    </Button>
  )
}

function SonglistTileCard({ item, isDark }: { item: SonglistItem; isDark: boolean }) {
  const cover = useRemoteImage(item.coverUrl)
  const open = () => openSearchSonglistSheet(item)
  const badgeBackdrop: Color = isDark ? "rgba(28, 28, 30, 0.86)" : "rgba(255, 255, 255, 0.92)"

  return (
    <VStack
      alignment="leading"
      spacing={6}
      modifiers={modifiers().frame({ width: 120, alignment: "leading" })}
    >
      <ZStack alignment="bottomTrailing" modifiers={modifiers().frame({ width: 120, height: 120 })}>
        <HStack
          modifiers={modifiers()
            .frame({ width: 120, height: 120 })
            .contentShape({ type: "rect", cornerRadius: 14, style: "continuous" })
            .onTapGesture(open)}
        >
          <CoverBox
            image={cover}
            size={120}
            cornerRadius={14}
            fallbackSymbol="music.note.list"
            fallbackBackground="secondarySystemBackground"
          />
        </HStack>

        <HStack
          modifiers={modifiers()
            .padding(4)
            .frame({ width: 30, height: 30 })
            .background(<Circle modifiers={modifiers().foregroundStyle(badgeBackdrop)} />)
            .offset({ x: -6, y: -6 })}
        >
          <PlaylistFavButton dissid={item.dissid} onError={alertLikeError} />
        </HStack>
      </ZStack>

      <VStack
        alignment="leading"
        spacing={3}
        modifiers={modifiers()
          .frame({ width: 120, alignment: "leading" })
          .contentShape("rect")
          .onTapGesture(open)}
      >
        <Text font="subheadline" bold foregroundStyle="label" lineLimit={1}>
          {item.name}
        </Text>
        <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
          {`${item.songCount} 首 · ${item.creator || "精选歌单"}`}
        </Text>
      </VStack>
    </VStack>
  )
}
