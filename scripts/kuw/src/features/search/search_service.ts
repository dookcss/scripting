import { Track } from "../../domain/music/models"
import { SearchPlaylist, normalizeImageUrl } from "../../domain/music/models"
import {
  getHotKeywords,
  getSearchSuggestions,
  MixedSearchResult,
  searchMixed as searchMixedApi,
  SearchSuggestion,
  searchSongs,
  searchSpecial,
  SearchPlaylistRaw,
} from "../../infrastructure/kugou/api"
import { getSharedDeviceContext } from "../../infrastructure/kugou/sign"
import { database } from "../../infrastructure/persistence/music_database"
import { trackFromSearch } from "../catalog/track_mapper"
import { Session } from "../../domain/account/session"
import { log } from "../../core/logging/logger"

export type { MixedSinger, SearchSuggestion } from "../../infrastructure/kugou/api"

export const searchService = {
  async search(query: string): Promise<Track[]> {
    await database.addSearchHistory(query)
    const result = await searchSongs(getSharedDeviceContext(), query)
    return result?.candidates?.map((candidate) => trackFromSearch(candidate)) ?? []
  },

  async searchMixed(query: string, session: Session | null): Promise<MixedSearchResult | null> {
    await database.addSearchHistory(query)
    const ctx = getSharedDeviceContext()
    const result = await searchMixedApi(
      ctx,
      session?.userid ?? "0",
      session?.token ?? "",
      query
    )
    if (result && (result.singers.length > 0 || result.candidates.length > 0)) {
      return result
    }

    const fallback = await searchSongs(ctx, query)
    if (!fallback || fallback.candidates.length === 0) return null
    return { singers: [], candidates: fallback.candidates }
  },

  async suggest(keyword: string): Promise<SearchSuggestion[]> {
    if (!keyword.trim()) return []
    const list = await getSearchSuggestions(keyword.trim())
    return list ?? []
  },

  async hotKeywords(): Promise<string[]> {
    const list = await getHotKeywords()
    return list.map((it) => it.keyword)
  },

  async searchPlaylists(query: string, session: Session | null): Promise<SearchPlaylist[]> {
    const ctx = getSharedDeviceContext()
    const raw = await searchSpecial(
      ctx,
      session?.userid ?? "0",
      session?.token ?? "",
      query
    )
    if (!raw) return []
    log.info("search", "searchPlaylists 原始 img 明细:", raw.map((r) => `${r.specialname.replace(/<\/?em>/g, "").slice(0, 20)}(img=${r.img ? "有值:" + r.img.slice(0, 50) : "为空"})`).join(" | "))
    return raw.map((r: SearchPlaylistRaw) => ({
      specialid: r.specialid,
      name: r.specialname.replace(/<\/?em>/g, ""),
      songCount: r.song_count,
      img: normalizeImageUrl(r.img?.replace("{size}", "400")) ?? "",
      intro: r.intro || "",
      nickname: r.nickname || "",
      suid: r.suid || "",
      playCount: r.play_count || "0",
      totalPlayCount: r.total_play_count || "0",
      collectCount: r.collect_count || "0",
      publishTime: r.publish_time || "",
      highQuality: r.high_quality === 1,
      gid: r.gid || "",
    }))
  },

  getHistory(): Promise<string[]> {
    return database.getSearchHistory()
  },
  clearHistory(): Promise<void> {
    return database.clearSearchHistory()
  },
  removeHistory(keyword: string): Promise<void> {
    return database.removeSearchHistory(keyword)
  },
}
