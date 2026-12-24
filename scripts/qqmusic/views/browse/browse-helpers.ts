import type {
  FocusItem,
  PlaylistItem,
  RecommendFeedSongItem,
  RecommendSongShelf,
  SongItem,
  ToplistGroup,
  ToplistItem,
} from "../../core/api"

export const BROWSE_FOCUS_AUTOPLAY_MS = 4500

export const BROWSE_DAILY_TOPLIST_ID = 62

export const BROWSE_SHELF_ROWS_PER_COL = 3

export interface BrowseCategoryShortcut {
  id: number
  title: string
  subtitle: string
  icon: string
  lightColors: [string, string]
  darkColors: [string, string]
}

export const BROWSE_CATEGORY_SHORTCUTS: BrowseCategoryShortcut[] = [
  {
    id: 165,
    title: "华语精选",
    subtitle: "经典与新声",
    icon: "music.note",
    lightColors: ["#FFE7EB", "#FFD2D9"],
    darkColors: ["#3A1822", "#521E2D"],
  },
  {
    id: 6,
    title: "流行风向",
    subtitle: "都市节奏感",
    icon: "waveform.path.ecg",
    lightColors: ["#E8F1FF", "#D3E3FF"],
    darkColors: ["#17253D", "#1E345A"],
  },
  {
    id: 78,
    title: "夜间助眠",
    subtitle: "轻柔白噪音",
    icon: "moon.fill",
    lightColors: ["#EFEAFF", "#DFD3FF"],
    darkColors: ["#241B40", "#34245C"],
  },
  {
    id: 39,
    title: "二次元声",
    subtitle: "热燃番剧金曲",
    icon: "gamecontroller.fill",
    lightColors: ["#FFF2DF", "#FFE0B5"],
    darkColors: ["#382814", "#4D3418"],
  },
  {
    id: 24,
    title: "电子节拍",
    subtitle: "律动与合成器",
    icon: "bolt.fill",
    lightColors: ["#E3FAF6", "#C4F2EA"],
    darkColors: ["#13312D", "#18453E"],
  },
  {
    id: 28,
    title: "民谣诗行",
    subtitle: "吉他与远方",
    icon: "guitars.fill",
    lightColors: ["#E7F8E8", "#CDF0D0"],
    darkColors: ["#18301B", "#1F4223"],
  },
]

export function formatBrowseDate(date: Date = new Date()): string {
  const weekdays = ["周日", "周一", "周二", "周三", "周四", "周五", "周六"]
  return `${date.getMonth() + 1}月${date.getDate()}日 · ${weekdays[date.getDay()]}`
}

export function formatBrowseListenCount(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return ""
  if (count >= 100_000_000) return `${(count / 100_000_000).toFixed(1)}亿`
  if (count >= 10_000) return `${(count / 10_000).toFixed(1)}万`
  return String(Math.round(count))
}

export function buildBrowseAlbumCoverUrl(albumMid: string): string {
  if (!albumMid) return ""
  return `https://y.gtimg.cn/music/photo_new/T002R300x300M000${albumMid}.jpg`
}

export function cleanRecommendReason(reason: string): string {
  return String(reason || "").replace(/["“”]/g, "").trim()
}

export function formatRecommendLikeCount(raw: string): string {
  const clean = String(raw || "").trim()
  if (!clean) return ""
  return clean.replace(/([0-9.]+)\s*[wW](\+?)/g, "$1万$2")
}

export function chunkBrowseShelfSongs(
  songs: RecommendFeedSongItem[],
  rowsPerColumn: number = BROWSE_SHELF_ROWS_PER_COL,
): RecommendFeedSongItem[][] {
  const safeSize = Math.max(1, rowsPerColumn)
  const columns: RecommendFeedSongItem[][] = []
  for (let i = 0; i < songs.length; i += safeSize) {
    columns.push(songs.slice(i, i + safeSize))
  }
  return columns
}

export function computeRefreshedShelfState(
  prev: RecommendSongShelf[],
  shelfIndex: number,
  freshShelves: RecommendSongShelf[],
): RecommendSongShelf[] {
  const current = prev[shelfIndex]
  if (!current) return prev
  const sibling = prev.find((_, idx) => idx !== shelfIndex)
  const siblingMids = new Set((sibling?.songs || []).map(s => s.mid))

  const candidate =
    freshShelves.find(
      s =>
        s.title !== sibling?.title &&
        s.songs[0]?.mid !== current.songs[0]?.mid,
    ) ??
    freshShelves[shelfIndex] ??
    freshShelves[0]

  const filteredSongs = (candidate?.songs || []).filter(s => !siblingMids.has(s.mid))
  const hasFreshBatch =
    Boolean(candidate) &&
    filteredSongs.length >= BROWSE_SHELF_ROWS_PER_COL &&
    filteredSongs[0]?.mid !== current.songs[0]?.mid

  const nextShelf: RecommendSongShelf = hasFreshBatch && candidate
    ? {
        ...candidate,
        title: candidate.title === sibling?.title ? current.title : candidate.title,
        songs: filteredSongs,
      }
    : {
        ...current,
        songs:
          current.songs.length > BROWSE_SHELF_ROWS_PER_COL
            ? [
                ...current.songs.slice(BROWSE_SHELF_ROWS_PER_COL),
                ...current.songs.slice(0, BROWSE_SHELF_ROWS_PER_COL),
              ]
            : current.songs,
      }

  return prev.map((item, idx) => (idx === shelfIndex ? nextShelf : item))
}

export function pickDailyHeroCover(
  dailySongs: SongItem[],
  focusItems: FocusItem[],
): string {
  const songWithAlbum = dailySongs.find(item => Boolean(item.albumMid))
  if (songWithAlbum) return buildBrowseAlbumCoverUrl(songWithAlbum.albumMid)
  return focusItems[0]?.picUrl ?? ""
}

export function formatDailyHeroSummary(songs: SongItem[]): string {
  if (!songs.length) return "为你精选每日好歌"
  const singers: string[] = []
  const seen = new Set<string>()
  for (const song of songs) {
    const lead = (song.singer || "").split("/")[0]?.trim() || ""
    if (!lead || seen.has(lead)) continue
    seen.add(lead)
    singers.push(lead)
    if (singers.length >= 3) break
  }
  const singerText = singers.join(" / ")
  if (singerText) return `${singerText} 等 ${songs.length} 首心动曲目`
  return `今日精选 ${songs.length} 首心动曲目`
}

export function splitHotPlaylists(items: PlaylistItem[]): {
  lead: PlaylistItem | null
  rest: PlaylistItem[]
} {
  if (!items.length) return { lead: null, rest: [] }
  return { lead: items[0], rest: items.slice(1) }
}

export function pickToplistPreviewSongs(item: ToplistItem, limit: number = 3): string[] {
  return (item.songs || [])
    .map(line => String(line || "").trim())
    .filter(Boolean)
    .slice(0, Math.max(1, limit))
}

export function resolveActiveToplistGroupIndex(
  groups: ToplistGroup[],
  selectedIndex: number,
): number {
  if (!groups.length) return 0
  if (selectedIndex < 0 || selectedIndex >= groups.length) return 0
  return selectedIndex
}

export function formatToplistSongSubtitle(song: SongItem): string {
  const singer = song.singer || "未知歌手"
  return song.album ? `${singer} · ${song.album}` : singer
}

export function formatFocusAccessibility(item: FocusItem): string {
  return item.tag ? `${item.tag} ${item.title}` : item.title
}
