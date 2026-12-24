import type { AlbumItem, SearchCategory, SingerItem, SongItem, SonglistItem } from "../../core/api"
import { STORAGE_KEY_SEARCH_HISTORY } from "../../core/config"

export type SearchViewTab = "all" | SearchCategory

export interface SearchResults {
  song: SongItem[]
  singer: SingerItem[]
  album: AlbumItem[]
  songlist: SonglistItem[]
}

export const EMPTY_SEARCH_RESULTS: SearchResults = {
  song: [],
  singer: [],
  album: [],
  songlist: [],
}

export const SEARCH_HISTORY_MAX = 12
export const SEARCH_DEBOUNCE_MS = 380

export const SEARCH_TABS: ReadonlyArray<{
  key: SearchViewTab
  label: string
  icon: string
}> = [
  { key: "all", label: "综合", icon: "sparkles" },
  { key: "song", label: "单曲", icon: "music.note" },
  { key: "singer", label: "歌手", icon: "music.mic" },
  { key: "album", label: "专辑", icon: "opticaldisc.fill" },
  { key: "songlist", label: "歌单", icon: "square.stack.fill" },
]

export const SEARCH_SUGGESTION_TERMS = [
  "周杰伦",
  "晴天",
  "陈奕迅",
  "告五人",
  "林俊杰",
  "邓紫棋",
  "陶喆",
  "方大同",
] as const

export function getSearchSuggestions(history: readonly string[]): string[] {
  const recentTerms = new Set(history.map(term => term.trim().toLowerCase()))
  return SEARCH_SUGGESTION_TERMS.filter(term => !recentTerms.has(term.toLowerCase()))
}

export function loadSearchHistory(): string[] {
  try {
    const raw = Storage.get<string>(STORAGE_KEY_SEARCH_HISTORY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return normalizeSearchHistory(parsed)
  } catch {
    return []
  }
}

export function saveSearchHistory(list: readonly string[]): void {
  try {
    const clean = normalizeSearchHistory(list)
    Storage.set(STORAGE_KEY_SEARCH_HISTORY, JSON.stringify(clean))
  } catch {

  }
}

export function normalizeSearchHistory(raw: readonly unknown[]): string[] {
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of raw) {
    if (typeof item !== "string") continue
    const trimmed = item.trim()
    if (!trimmed) continue
    const key = trimmed.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    result.push(trimmed)
    if (result.length >= SEARCH_HISTORY_MAX) break
  }
  return result
}

export function pushSearchHistory(history: readonly string[], keyword: string): string[] {
  const trimmed = keyword.trim()
  if (!trimmed) return [...history]
  const key = trimmed.toLowerCase()
  const filtered = history.filter(item => item.trim().toLowerCase() !== key)
  return [trimmed, ...filtered].slice(0, SEARCH_HISTORY_MAX)
}

export function removeSearchHistoryItem(history: readonly string[], keyword: string): string[] {
  const target = keyword.trim().toLowerCase()
  return history.filter(item => item.trim().toLowerCase() !== target)
}

export function getTabResultCount(results: SearchResults, tab: SearchViewTab): number {
  if (tab === "all") {
    return (
      results.song.length +
      results.singer.length +
      results.album.length +
      results.songlist.length
    )
  }
  return results[tab].length
}

export function isAllResultsEmpty(results: SearchResults): boolean {
  return (
    results.song.length === 0 &&
    results.singer.length === 0 &&
    results.album.length === 0 &&
    results.songlist.length === 0
  )
}

export function formatDurationSeconds(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds <= 0) return ""
  const total = Math.floor(seconds)
  const mins = Math.floor(total / 60)
  const secs = total % 60
  return `${mins}:${secs < 10 ? "0" : ""}${secs}`
}

export function formatListenCount(n: number): string {
  if (!Number.isFinite(n) || n <= 0) return ""
  if (n >= 100_000_000) return `${(n / 100_000_000).toFixed(1)}亿`
  if (n >= 10_000) return `${(n / 10_000).toFixed(1)}万`
  return String(Math.floor(n))
}

export function formatSongSubtitle(song: SongItem): string {
  const singer = song.singer.trim() || "未知歌手"
  const album = song.album.trim()
  return album ? `${singer} · ${album}` : singer
}

export function formatAlbumSubtitle(album: AlbumItem): string {
  const parts: string[] = [album.singer.trim() || "未知艺人"]
  const year = album.publicTime.trim().slice(0, 4)
  if (year) parts.push(year)
  if (album.songCount > 0) parts.push(`${album.songCount} 首`)
  return parts.join(" · ")
}

export function formatSonglistSubtitle(item: SonglistItem): string {
  const parts: string[] = [item.creator.trim() || "精选歌单", `${Math.max(0, item.songCount)} 首`]
  const plays = formatListenCount(item.listenCount)
  if (plays) parts.push(`${plays}次播放`)
  return parts.join(" · ")
}

export function buildAlbumCoverUrl(albumMid: string): string {
  const mid = albumMid.trim()
  return mid ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${mid}.jpg` : ""
}
