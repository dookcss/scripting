import { VStack, useRef } from "scripting"
import { fetchRecommendSongShelves } from "../../core/api"
import type { CookieJar } from "../../core/cookie"
import { usePlaybackMarker } from "../ui"
import { BrowseRequestNotice } from "./BrowsePrimitives"
import { RecommendShelfSkeleton } from "./BrowseSkeletons"
import { BrowseRecommendShelfSection } from "./BrowseRecommendShelves"
import { computeRefreshedShelfState } from "./browse-helpers"
import { useBrowseResource } from "./useBrowseResource"

const SONG_CHANNEL_LIMIT = 2

async function loadSongChannels(jar: CookieJar) {
  const shelves = await fetchRecommendSongShelves(jar)
  return shelves.filter(shelf => shelf.songs.length > 0).slice(0, SONG_CHANNEL_LIMIT)
}

export function useBrowseSongChannels() {
  const resource = useBrowseResource(loadSongChannels)
  const requestedIndex = useRef<number | null>(null)

  function reloadAll() {
    requestedIndex.current = null
    resource.reload()
  }

  function refreshShelf(index: number) {
    const previous = resource.value
    if (!previous?.[index] || resource.pending || resource.failure === "expired") return
    requestedIndex.current = index
    void Haptics.transient(0.5, 0.5).catch(() => {})
    resource.reload(async jar => computeRefreshedShelfState(previous, index, await loadSongChannels(jar)))
  }

  function retry() {
    if (requestedIndex.current === null) reloadAll()
    else refreshShelf(requestedIndex.current)
  }

  return {
    shelves: resource.value,
    pending: resource.pending,
    failure: resource.failure,
    refreshingIndex: resource.pending ? requestedIndex.current : null,
    reloadAll,
    refreshShelf,
    retry,
  }
}

export function BrowseSongChannels({ channels, isDark, hasExpiredSession }: {
  channels: ReturnType<typeof useBrowseSongChannels>
  isDark: boolean
  hasExpiredSession: boolean
}) {
  const playback = usePlaybackMarker()
  const showFailure = !hasExpiredSession && channels.failure === "request"
  if (!channels.shelves?.length && !showFailure) {
    return channels.pending ? <RecommendShelfSkeleton /> : null
  }

  return (
    <VStack spacing={18}>
      {channels.shelves?.map((shelf, index) => (
        <BrowseRecommendShelfSection
          key={`${shelf.id}-${index}`}
          shelf={shelf}
          shelfIndex={index}
          activeSongMid={playback?.mid ?? ""}
          activeSongPlaying={playback?.playing ?? false}
          refreshing={channels.refreshingIndex === index}
          isDark={isDark}
          {...(!hasExpiredSession ? { onRefreshIndex: channels.refreshShelf } : {})}
        />
      )) ?? null}
      {showFailure ? (
        <BrowseRequestNotice failure="request" message="推荐歌曲暂未更新" onRetry={channels.retry} />
      ) : null}
    </VStack>
  )
}
