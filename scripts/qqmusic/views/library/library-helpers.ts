import type { FollowedItem, PlaylistItem } from "../../core/api"
import { findLikedPlaylist } from "../../core/liked-playlist"

export type PlaylistScopeFilter = "all" | "mine" | "collected"
export type PlaylistViewMode = "list" | "grid"
export type PlaylistSortOrder = "default" | "songCount" | "name"

export interface LibraryPartitionResult {
  likedPlaylist: PlaylistItem | null
  otherPlaylists: PlaylistItem[]
  totalSongs: number
}

export interface FollowedBreakdown {
  singers: FollowedItem[]
  friends: FollowedItem[]
}

export const PLAYLIST_SCOPE_TABS: ReadonlyArray<{
  key: PlaylistScopeFilter
  label: string
}> = [
  { key: "all", label: "全部" },
  { key: "mine", label: "自建" },
  { key: "collected", label: "收藏" },
]

export const PLAYLIST_SORT_OPTIONS: ReadonlyArray<{
  key: PlaylistSortOrder
  label: string
  icon: string
}> = [
  { key: "default", label: "默认顺序", icon: "line.3.horizontal.decrease" },
  { key: "songCount", label: "曲目最多", icon: "music.note.list" },
  { key: "name", label: "名称排序", icon: "textformat" },
]

export function partitionLibraryPlaylists(
  playlists: PlaylistItem[],
  likedDissidHint?: string,
): LibraryPartitionResult {
  const likedPlaylist = findLikedPlaylist(playlists, likedDissidHint) ?? null
  const otherPlaylists: PlaylistItem[] = []
  let totalSongs = 0

  for (const item of playlists) {
    if (!item.dissid) continue
    totalSongs += Math.max(0, Number(item.songCount) || 0)
    if (item !== likedPlaylist) otherPlaylists.push(item)
  }

  return {
    likedPlaylist,
    otherPlaylists,
    totalSongs,
  }
}

export function filterAndSortPlaylists(
  playlists: PlaylistItem[],
  options: {
    scope: PlaylistScopeFilter
    query: string
    sort: PlaylistSortOrder
  },
): PlaylistItem[] {
  const keyword = options.query.trim().toLowerCase()
  const filtered = playlists.filter(item => {
    if (options.scope === "mine" && !item.isMine) return false
    if (options.scope === "collected" && item.isMine) return false
    if (!keyword) return true
    const nameMatch = item.name.toLowerCase().includes(keyword)
    const creatorMatch = item.creator.toLowerCase().includes(keyword)
    return nameMatch || creatorMatch
  })

  if (options.sort === "default") return filtered

  const sorted = [...filtered]
  if (options.sort === "songCount") {
    sorted.sort((a, b) => (b.songCount - a.songCount) || a.name.localeCompare(b.name, "zh-Hans-CN"))
  } else if (options.sort === "name") {
    sorted.sort((a, b) => a.name.localeCompare(b.name, "zh-Hans-CN"))
  }
  return sorted
}

export function splitFollowedItems(items: FollowedItem[]): FollowedBreakdown {
  const singers: FollowedItem[] = []
  const friends: FollowedItem[] = []
  for (const item of items) {
    if (item.singerId > 0 && item.singerMid !== "") {
      singers.push(item)
    } else {
      friends.push(item)
    }
  }
  return { singers, friends }
}

export function formatCompactNumber(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return ""
  if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(1)}亿`
  if (n >= 10_000) return `${(n / 10_000).toFixed(1)}万`
  return String(Math.floor(n))
}

export function formatPlaylistSubtitle(item: PlaylistItem): string {
  const parts: string[] = [`${Math.max(0, item.songCount)} 首`]
  if (item.isMine) {
    parts.push("自建歌单")
  } else if (item.creator.trim()) {
    parts.push(item.creator.trim())
  } else {
    parts.push("收藏歌单")
  }
  const plays = formatCompactNumber(item.listenCount)
  if (plays && !item.isMine) parts.push(`${plays}次播放`)
  return parts.join(" · ")
}

export function countScopeTotals(playlists: PlaylistItem[]): {
  all: number
  mine: number
  collected: number
} {
  let mine = 0
  let collected = 0
  for (const item of playlists) {
    if (item.isMine) mine += 1
    else collected += 1
  }
  return { all: playlists.length, mine, collected }
}
