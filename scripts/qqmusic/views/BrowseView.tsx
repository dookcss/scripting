import {
  EnvironmentValuesReader,
  ScrollView,
  VStack,
  modifiers,
  useEffect,
  useState,
} from "scripting"
import type { VirtualNode } from "scripting"
import { fetchFeaturedSingers, fetchFocusList, fetchToplistSongs } from "../core/api"
import type { FocusItem, SongItem } from "../core/api"
import type { CookieJar } from "../core/cookie"
import { setImageLoadsPaused } from "../core/image"
import { musicPlayer } from "../core/player-manager"
import { isBrowseFocusBannerEnabled, subscribeBrowseFocusBanner } from "../core/preferences"
import { BrowseRecommendationsLink, loadHotPlaylists } from "./browse/BrowseCollectionSheet"
import { BrowseHotPlaylistsSection, BrowseSingersStageSection } from "./browse/BrowseCollectionsSection"
import { BrowseFocusCarousel } from "./browse/BrowseFocusCarousel"
import { BrowseHeaderBar, BrowseRequestNotice, BrowseSectionHeader } from "./browse/BrowsePrimitives"
import {
  DailySpotlightSkeleton,
  HotPlaylistsSkeleton,
  SingersStageSkeleton,
} from "./browse/BrowseSkeletons"
import { BrowseSongChannels, useBrowseSongChannels } from "./browse/BrowseSongChannels"
import { BROWSE_DAILY_TOPLIST_ID } from "./browse/browse-helpers"
import { DailySpotlightCard } from "./browse/DailySpotlightCard"
import { useBrowseResource } from "./browse/useBrowseResource"
import { SETTINGS_PAGE_H_PADDING } from "./settings/settings-layout"
import { useIsHomeMode, useViewVisible } from "./ViewActivity"
import { ACCENT, usePlaybackMarker } from "./ui"

const DAILY_SONG_LIMIT = 20
const FEATURED_ARTIST_LIMIT = 10
const NO_FOCUS_ITEMS: FocusItem[] = []

async function loadDailySongs(jar: CookieJar) {
  return (await fetchToplistSongs(BROWSE_DAILY_TOPLIST_ID, DAILY_SONG_LIMIT, jar)).songs
}

function loadFeaturedArtists(jar: CookieJar) {
  return fetchFeaturedSingers(FEATURED_ARTIST_LIMIT, jar)
}

function useFocusBannerPreference() {
  const visible = useViewVisible()
  const [enabled, setEnabled] = useState(isBrowseFocusBannerEnabled)

  useEffect(() => subscribeBrowseFocusBanner(setEnabled), [])
  useEffect(() => {
    if (visible) setEnabled(isBrowseFocusBannerEnabled())
  }, [visible])

  return enabled
}

export function BrowseView({ trailingAction }: { trailingAction?: VirtualNode } = {}) {
  const inHome = useIsHomeMode()
  const showFocusBanner = useFocusBannerPreference()
  const daily = useBrowseResource(loadDailySongs)
  const hot = useBrowseResource(loadHotPlaylists)
  const artists = useBrowseResource(loadFeaturedArtists)
  const focus = useBrowseResource(fetchFocusList, showFocusBanner)
  const channels = useBrowseSongChannels()
  const resources = [daily, hot, artists, focus, channels]
  const isRefreshing = resources.some(resource => resource.pending)
  const hasExpiredSession = resources.some(resource => resource.failure === "expired")

  useEffect(() => () => setImageLoadsPaused(false), [])

  function refresh() {
    if (isRefreshing) return
    void Haptics.transient(0.45, 0.45).catch(() => {})
    daily.reload()
    hot.reload()
    artists.reload()
    channels.reloadAll()
    if (showFocusBanner) focus.reload()
  }

  return (
    <EnvironmentValuesReader keys={["colorScheme"]}>
      {({ colorScheme }) => {
        const isDark = colorScheme === "dark"
        const focusItems = showFocusBanner ? focus.value ?? NO_FOCUS_ITEMS : NO_FOCUS_ITEMS

        return (
          <ScrollView
            axes="vertical"
            modifiers={modifiers()
              .frame({ maxWidth: "infinity", maxHeight: "infinity" })
              .background("systemBackground")
              .onScrollPhaseChange((_oldPhase, newPhase) => setImageLoadsPaused(newPhase !== "idle"))}
          >
            <VStack
              alignment="center"
              spacing={inHome ? 18 : 20}
              modifiers={modifiers()
                .frame({ maxWidth: "infinity", alignment: "center" })
                .padding({ horizontal: SETTINGS_PAGE_H_PADDING, top: 8, bottom: inHome ? 104 : 36 })}
            >
              <BrowseHeaderBar
                refreshing={isRefreshing}
                onRefresh={refresh}
                trailingAction={trailingAction}
              />
              {hasExpiredSession ? <BrowseRequestNotice failure="expired" /> : null}
              <BrowseFeatured isDark={isDark} daily={daily} focusItems={focusItems} showNotice={!hasExpiredSession} />
              <BrowseSongChannels channels={channels} isDark={isDark} hasExpiredSession={hasExpiredSession} />
              <VStack spacing={6}>
                <BrowseSectionHeader
                  icon="music.note.list"
                  iconTint={ACCENT}
                  title="热门歌单"
                  trailing={<BrowseRecommendationsLink hotPlaylists={hot.value} />}
                />
                {hot.value?.length ? (
                  <BrowseHotPlaylistsSection items={hot.value} isDark={isDark} variant="preview" />
                ) : hot.pending ? <HotPlaylistsSkeleton /> : hot.failure !== "expired" ? (
                  <BrowseRequestNotice message={hot.failure ? "热门歌单暂未加载" : "暂时没有热门歌单"} onRetry={hot.reload} />
                ) : null}
              </VStack>
              {artists.value?.length ? <BrowseSingersStageSection singers={artists.value} isDark={isDark} /> : artists.pending ? <SingersStageSkeleton /> : null}
              {focusItems.length > 0 ? <BrowseFocusCarousel items={focusItems} isDark={isDark} /> : null}
            </VStack>
          </ScrollView>
        )
      }}
    </EnvironmentValuesReader>
  )
}

function BrowseFeatured({ isDark, daily, focusItems, showNotice }: {
  isDark: boolean
  daily: ReturnType<typeof useBrowseResource<SongItem[]>>
  focusItems: FocusItem[]
  showNotice: boolean
}) {
  const playback = usePlaybackMarker()
  const songs = daily.value

  return (
    <VStack spacing={10}>
      {songs?.length ? (
        <DailySpotlightCard
          songs={songs}
          focusItems={focusItems}
          playingMid={playback?.mid ?? ""}
          isDark={isDark}
          onPlayAll={() => { void musicPlayer.playQueue(songs, 0, { skipDisliked: true }) }}
          onShufflePlay={() => {
            void Haptics.transient(0.45, 0.5).catch(() => {})
            void musicPlayer.playQueue(songs, 0, { skipDisliked: true, randomStart: true })
          }}
          onPlayAt={index => { void musicPlayer.playQueue(songs, index) }}
        />
      ) : daily.pending ? <DailySpotlightSkeleton /> : null}
      {showNotice && daily.failure === "request" ? (
        <BrowseRequestNotice failure={daily.failure} message="每日推荐暂未加载" onRetry={daily.reload} />
      ) : showNotice && !daily.pending && !songs?.length ? (
        <BrowseRequestNotice message="暂时没有每日推荐" />
      ) : null}
    </VStack>
  )
}
