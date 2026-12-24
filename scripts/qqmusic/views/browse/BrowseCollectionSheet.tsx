import {
  Button,
  Circle,
  EnvironmentValuesReader,
  HStack,
  Image,
  Navigation,
  Spacer,
  Text,
  modifiers,
  useRef,
  useState,
} from "scripting"
import { fetchRecommendPlaylists, fetchToplists } from "../../core/api"
import type { PlaylistItem } from "../../core/api"
import type { CookieJar } from "../../core/cookie"
import { createLogger } from "../../core/logger"
import { getSettingsContentWidth, splitColumns } from "../settings/settings-layout"
import { ACCENT, PageHeader, PageScroll } from "../ui"
import { BrowseHotPlaylistsSection, BrowseToplistHubSection } from "./BrowseCollectionsSection"
import { BrowseRequestNotice } from "./BrowsePrimitives"
import { HotPlaylistsSkeleton, ToplistDirectorySkeleton } from "./BrowseSkeletons"
import { BrowseCategoryMoodGrid } from "./BrowseRecommendShelves"
import { useBrowseResource } from "./useBrowseResource"

const log = createLogger("browse")

const COLLECTIONS = {
  recommendations: { title: "更多推荐", icon: "sparkles" },
  toplists: { title: "排行榜", icon: "chart.bar.fill" },
  categories: { title: "歌单分类", icon: "square.grid.2x2.fill" },
} as const

export type BrowseCollection = keyof typeof COLLECTIONS

const COLLECTION_LINK_GAP = 8
const COLLECTION_LINK_HEIGHT = 48
const HOT_PLAYLIST_LIMIT = 12

export function BrowseCollectionLinks({ kinds, hotPlaylists = null }: {
  kinds: readonly BrowseCollection[]
  hotPlaylists?: PlaylistItem[] | null
}) {
  const opening = useRef(false)
  const width = getSettingsContentWidth()
  const grid = splitColumns(width, kinds.length, COLLECTION_LINK_GAP)
  const isSingle = kinds.length === 1

  async function openCollection(kind: BrowseCollection) {
    if (opening.current) return
    opening.current = true
    try {
      await Navigation.present({
        element: <BrowseCollectionSheet kind={kind} hotPlaylists={hotPlaylists} />,
        modalPresentationStyle: "pageSheet",
      })
    } catch (error) {
      log.event("warn", "browse.collection_open_failed", { kind, error })
    } finally {
      opening.current = false
    }
  }

  return (
    <HStack spacing={grid.gap} modifiers={modifiers().frame({ width })}>
      {kinds.map(kind => (
        <Button
          key={kind}
          action={() => { void openCollection(kind) }}
          modifiers={modifiers().buttonStyle("plain").accessibilityLabel(COLLECTIONS[kind].title)}
        >
          <HStack
            spacing={6}
            modifiers={modifiers()
              .padding({ horizontal: isSingle ? 14 : 4 })
              .frame({ width: grid.itemWidth, height: COLLECTION_LINK_HEIGHT })
              .background("secondarySystemBackground")
              .clipShape({ type: "rect", cornerRadius: 12, style: "continuous" })
              .contentShape("rect")}
          >
            <Image systemName={COLLECTIONS[kind].icon} font="footnote" foregroundStyle={ACCENT} />
            <Text font="footnote" bold foregroundStyle="label" lineLimit={1}>{COLLECTIONS[kind].title}</Text>
            {isSingle ? <Spacer minLength={0} /> : null}
            {isSingle ? <Image systemName="chevron.right" font="caption2" foregroundStyle="secondaryLabel" /> : null}
          </HStack>
        </Button>
      ))}
    </HStack>
  )
}

export function BrowseCollectionSheet({ kind, hotPlaylists = null }: {
  kind: BrowseCollection
  hotPlaylists?: PlaylistItem[] | null
}) {
  const dismiss = Navigation.useDismiss()

  return (
    <EnvironmentValuesReader keys={["colorScheme"]}>
      {({ colorScheme }) => (
        <PageScroll>
          <PageHeader
            title={COLLECTIONS[kind].title}
            trailingAction={<CollectionCloseButton onClose={() => dismiss()} />}
          />
          <BrowseCollectionContents kind={kind} isDark={colorScheme === "dark"} hotPlaylists={hotPlaylists} />
        </PageScroll>
      )}
    </EnvironmentValuesReader>
  )
}

function CollectionCloseButton({ onClose }: { onClose: () => void }) {
  return (
    <Button action={onClose} modifiers={modifiers().buttonStyle("plain").accessibilityLabel("关闭")}>
      <HStack modifiers={modifiers()
        .frame({ width: 36, height: 36 })
        .background(<Circle foregroundStyle="secondarySystemBackground" />)
        .contentShape("circle")}
      >
        <Image systemName="xmark" font="subheadline" bold foregroundStyle="label" />
      </HStack>
    </Button>
  )
}

function BrowseCollectionContents({ kind, isDark, hotPlaylists }: {
  kind: BrowseCollection
  isDark: boolean
  hotPlaylists: PlaylistItem[] | null
}) {
  switch (kind) {
    case "recommendations": return <HotPlaylistDirectory isDark={isDark} hotPlaylists={hotPlaylists} />
    case "toplists": return <ToplistDirectory isDark={isDark} />
    case "categories": return <BrowseCategoryMoodGrid isDark={isDark} />
  }
}

function ToplistDirectory({ isDark }: { isDark: boolean }) {
  const [groupIndex, setGroupIndex] = useState(0)
  const charts = useBrowseResource(fetchToplists)
  if (charts.value?.some(group => group.items.length > 0)) {
    return (
      <BrowseToplistHubSection
        groups={charts.value}
        selectedGroupIdx={groupIndex}
        isDark={isDark}
        onSelectGroupIdx={setGroupIndex}
      />
    )
  }
  if (charts.pending) return <ToplistDirectorySkeleton />
  return <BrowseRequestNotice failure={charts.failure} message="暂时无法查看排行榜" onRetry={charts.reload} />
}

export async function loadHotPlaylists(jar: CookieJar) {
  return (await fetchRecommendPlaylists(0, HOT_PLAYLIST_LIMIT, jar)).items
}

function HotPlaylistDirectory({ isDark, hotPlaylists }: {
  isDark: boolean
  hotPlaylists: PlaylistItem[] | null
}) {
  const hot = useBrowseResource(loadHotPlaylists, hotPlaylists === null)
  const playlistItems = hotPlaylists ?? hot.value
  if (playlistItems?.length) return <BrowseHotPlaylistsSection items={playlistItems} isDark={isDark} />
  if (hot.pending) return <HotPlaylistsSkeleton tileWidth={132} count={4} />
  if (hot.failure) {
    return <BrowseRequestNotice failure={hot.failure} message="热门歌单暂未加载" onRetry={hot.reload} />
  }
  return <BrowseRequestNotice message="暂时没有热门歌单" />
}
