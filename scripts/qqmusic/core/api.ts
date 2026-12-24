import { observeOperation, OperationLog } from "./operation-log"
import { GUID, MUSICU_SIGN, MUSICU_URL } from "./config"
import { CookieJar } from "./cookie"
import { NetError, qs, requestJSON } from "./http"
import { createLogger } from "./logger"
import { ApiError, buildComm, coverUrl, musicu, readMusicuBlock, readResponseCode, requireRecord, secureUrl } from "./music-rpc"
export { ApiError, coverUrl, musicu, secureUrl } from "./music-rpc"
import { writeEncrypted } from "./web-write"
import { decryptQrcHex } from "./qrc"

const log = createLogger("api")

interface MusicuModule {
  module: string
  method: string
  param: Record<string, unknown>
}

export interface SongItem {
  mid: string
  name: string
  singer: string
  album: string
  albumMid: string
  duration: number

  songId?: number
}

export interface PlaylistItem {
  dissid: string
  dirId?: number
  name: string
  coverUrl: string
  songCount: number
  listenCount: number
  creator: string
  isMine: boolean
}

export const verifyLogin = observeOperation("api", "verifyLogin", async function verifyLogin(diagnostic: OperationLog, jar: CookieJar = CookieJar.load()): Promise<boolean> {
  if (!jar.hasLogin()) return false
  try {
    const data = await musicu<any>(
      "music.musicasset.PlaylistBaseRead",
      "GetPlaylistByUin",
      { uin: jar.uin(), hostuin: jar.uin(), sin: 0, size: 1 },
      jar,
      diagnostic.id,
    )
    return typeof data?.total === "number"
  } catch (_) {
    return false
  }
}, { falseIsFailure: true })

export const fetchMyPlaylists = observeOperation("api", "fetchMyPlaylists", async function fetchMyPlaylists(diagnostic: OperationLog, jar: CookieJar = CookieJar.load()): Promise<PlaylistItem[]> {
  const data = await musicu<any>(
    "music.musicasset.PlaylistBaseRead",
    "GetPlaylistByUin",
    { uin: jar.uin(), hostuin: jar.uin(), sin: 0, size: 200 },
    jar,
    diagnostic.id,
  )

  const raw = data?.v_playlist ?? data?.playlist ?? data?.v_list
  if (!Array.isArray(raw)) throw new ApiError("自建歌单列表格式无效", -1)
  return raw.map(item => normalizePlaylist(item, true)).filter(item => item.dissid)
})

export const fetchRecommendPlaylists = observeOperation("api", "fetchRecommendPlaylists", async function fetchRecommendPlaylists(
  diagnostic: OperationLog,
  from: number = 0,
  size: number = 20,
  jar: CookieJar = CookieJar.load(),
): Promise<{ items: PlaylistItem[]; hasMore: boolean }> {
  const data = await musicu<any>(
    "music.playlist.PlaylistSquare",
    "GetRecommendWhole",
    { IsReqFeed: true, FeedReq: { From: from, Size: size } },
    jar,
    diagnostic.id,
  )

  const feed = data?.FeedRsp || {}
  if (!Array.isArray(feed.List)) throw new ApiError("推荐歌单列表格式无效", -1)
  const list: any[] = feed.List
  const items = list
    .map(entry => normalizeFeedPlaylist(entry))
    .filter((item): item is PlaylistItem => item !== null)

  return { items, hasMore: Boolean(feed.HasMore) }
})

function normalizeFeedPlaylist(entry: any): PlaylistItem | null {
  const basic = entry?.Playlist?.basic ?? entry?.basic
  if (!basic?.tid) return null

  const cover = basic.cover || {}
  return {
    dissid: String(basic.tid),
    name: String(basic.title || "未命名歌单"),
    coverUrl: secureUrl(cover.medium_url || cover.default_url || cover.small_url || ""),
    songCount: Number(basic.song_cnt ?? 0),
    listenCount: Number(basic.play_cnt ?? 0),
    creator: String(basic.creator?.nick || ""),
    isMine: false,
  }
}

export interface PlaylistTagCategory {
  groupId: number
  groupName: string

  tags: { id: number; name: string }[]
}

const PLAYLIST_TAGS_TTL_MS = 600_000
let playlistTagsCache: { items: PlaylistTagCategory[]; fetchedAt: number } | null = null

export const fetchPlaylistTags = observeOperation("api", "fetchPlaylistTags", async function fetchPlaylistTags(
  diagnostic: OperationLog,
  jar: CookieJar = CookieJar.load(),
): Promise<PlaylistTagCategory[]> {
  if (playlistTagsCache && Date.now() - playlistTagsCache.fetchedAt < PLAYLIST_TAGS_TTL_MS) {
    return playlistTagsCache.items.map(group => ({
      ...group,
      tags: group.tags.map(tag => ({ ...tag })),
    }))
  }

  const data = await musicu<any>(
    "music.musicasset.PlaylistTag",
    "getPlaylistTag",
    {},
    jar,
    diagnostic.id,
  )

  if (!Array.isArray(data?.categories)) throw new ApiError("歌单分类格式无效", -1)
  const groups: any[] = data.categories
  const result: PlaylistTagCategory[] = groups.map(g => ({
    groupId: Number(g.groupId ?? 0),
    groupName: String(g.categoryGroupName || "分类"),
    tags: (Array.isArray(g?.items) ? g.items : [])

      .filter((it: any) => it && it.usable !== 0 && it.categoryId)
      .map((it: any) => ({ id: Number(it.categoryId), name: String(it.categoryName || "") })),
  })).filter(g => g.tags.length > 0)

  playlistTagsCache = { items: result, fetchedAt: Date.now() }
  return result.map(group => ({
    ...group,
    tags: group.tags.map(tag => ({ ...tag })),
  }))
})

export const fetchCategoryPlaylists = observeOperation("api", "fetchCategoryPlaylists", async function fetchCategoryPlaylists(
  diagnostic: OperationLog,
  categoryId: number,
  page: number = 0,
  size: number = 20,
  jar: CookieJar = CookieJar.load(),
): Promise<PlaylistItem[]> {
  const data = await musicu<any>(
    "music.playlist.PlayListCategory",
    "get_category_content",
    { caller: jar.uin() || "0", category_id: categoryId, size, page, use_page: 1 },
    jar,
    diagnostic.id,
  )

  if (!Array.isArray(data?.content?.v_item)) throw new ApiError("分类歌单列表格式无效", -1)
  const items: any[] = data.content.v_item
  return items
    .map(entry => normalizeFeedPlaylist(entry))
    .filter((item): item is PlaylistItem => item !== null)
})

export const fetchCollectedPlaylists = observeOperation("api", "fetchCollectedPlaylists", async function fetchCollectedPlaylists(
  diagnostic: OperationLog,
  jar: CookieJar = CookieJar.load(),
): Promise<PlaylistItem[]> {
  const data = await musicu<any>(
    "music.musicasset.PlaylistFavRead",
    "GetPlaylistFavList",
    { uin: jar.uin(), hostuin: jar.uin(), sin: 0, size: 200 },
    jar,
    diagnostic.id,
  )

  if (!Array.isArray(data?.v_tids)) throw new ApiError("收藏歌单列表格式无效", -1)
  const tids: number[] = data.v_tids
    .map((t: any) => Number(t))
    .filter((n: number) => Number.isFinite(n) && n > 0)
  if (!tids.length) return []

  const items = await mapLimit(tids, COLLECTED_CONCURRENCY, tid =>
    fetchDissInfo(String(tid), jar, diagnostic.id).catch(error => {
      diagnostic.event("warn", "item_skipped", { error })
      return null
    }),
  )
  return items.filter((item): item is PlaylistItem => item !== null)
})

const COLLECTED_CONCURRENCY = 8

async function fetchDissInfo(dissid: string, jar: CookieJar, traceId?: string): Promise<PlaylistItem | null> {
  const data = await musicu<any>(
    "music.srfDissInfo.aiDissInfo",
    "uniform_get_Dissinfo",
    { disstid: Number(dissid), enc_host_uin: "", tag: 1, userinfo: 1, song_begin: 0, song_num: 1 },
    jar,
    traceId,
  )
  const dirinfo = data?.dirinfo
  if (!dirinfo) return null

  return {
    dissid,
    name: String(dirinfo.title || "未命名歌单"),
    coverUrl: String(dirinfo.picurl || ""),
    songCount: Number(dirinfo.songnum ?? 0),
    listenCount: Number(dirinfo.listennum ?? dirinfo.visitnum ?? 0),
    creator: String(dirinfo.nick || dirinfo.host_nick || ""),
    isMine: false,
  }
}

async function mapLimit<T, R>(
  items: T[],
  limit: number,
  worker: (item: T) => Promise<R>,
): Promise<R[]> {
  const results: R[] = new Array(items.length)
  let cursor = 0

  async function runner(): Promise<void> {
    while (true) {
      const index = cursor++
      if (index >= items.length) return
      results[index] = await worker(items[index])
    }
  }

  const runners: Promise<void>[] = []
  for (let i = 0; i < Math.min(limit, items.length); i++) runners.push(runner())
  await Promise.all(runners)
  return results
}

export const setPlaylistFav = observeOperation("api", "setPlaylistFav", async function setPlaylistFav(
  diagnostic: OperationLog,
  dissid: string,
  fav: boolean,
  jar: CookieJar = CookieJar.load(),
): Promise<{ ok: boolean; message: string }> {
  if (!jar.isCurrentSession()) return { ok: false, message: "会话已变化，请重新登录" }
  const uin = jar.uin()
  if (!uin) return { ok: false, message: "需要登录后才能收藏歌单" }

  const numId = Number(dissid)
  if (!Number.isSafeInteger(numId) || numId <= 0) {
    return { ok: false, message: "这个歌单没有可收藏的数字 id" }
  }

  const payload = {
    comm: buildComm(jar),
    req_0: {
      module: "music.musicasset.PlaylistFavWrite",
      method: fav ? "FavPlaylist" : "CancelFavPlaylist",
      param: { uin, v_playlistId: [numId] },
    } as MusicuModule,
    loginUin: uin,
  }

  const url = `${MUSICU_URL}?${qs({
    format: "json",
    sign: MUSICU_SIGN,
    data: JSON.stringify(payload),
  })}`

  log.info(`歌单${fav ? "收藏" : "取消收藏"} dissid=${numId}`)

  let res: any
  try {
    res = await requestJSON<any>(url, { traceId: diagnostic.id, jar })
  } catch (error) {
    diagnostic.event("warn", "request_failed", { error })
    return { ok: false, message: "网络异常，请重试" }
  }

  if (!jar.isCurrentSession()) return { ok: false, message: "会话已变化，请刷新状态" }
  const outerCode = readResponseCode(res?.code)
  if (outerCode !== 0) return { ok: false, message: `接口错误 code=${outerCode ?? -1}` }
  const block = res?.req_0
  const code = block && typeof block === "object" && !Array.isArray(block)
    ? readResponseCode(block.code) ?? -1 : -1
  if (code === 0) return { ok: true, message: "" }
  if (code === 1000) return { ok: false, message: "登录态已失效，请重新登录" }

  log.warn(`歌单收藏返回 code=${code}`)
  return { ok: false, message: `收藏失败 code=${code}` }
})

export const fetchPlaylistFanIds = observeOperation("api", "fetchPlaylistFanIds", async function fetchPlaylistFanIds(
  diagnostic: OperationLog,
  dissids: string[],
  jar: CookieJar = CookieJar.load(),
): Promise<Set<string>> {
  const ids = [...new Set(dissids.map(d => Number(d)).filter(n => Number.isSafeInteger(n) && n > 0))]
  if (!ids.length || !jar.uin()) return new Set()

  const payload = {
    comm: buildComm(jar),
    req_0: {
      module: "music.musicasset.PlaylistFavRead",
      method: "IsPlaylistFan",
      param: { v_tid: ids },
    } as MusicuModule,
    loginUin: jar.uin(),
  }

  const url = `${MUSICU_URL}?${qs({
    format: "json",
    sign: MUSICU_SIGN,
    data: JSON.stringify(payload),
  })}`

  const res = await requestJSON<unknown>(url, { traceId: diagnostic.id, jar })
  const data = readMusicuBlock(res, "req_0")
  const fan = requireRecord(data.m_fan, "歌单收藏状态")
  return new Set(Object.keys(fan).filter(key => fan[key] === true || fan[key] === 1 || fan[key] === "1"))
})

function normalizePlaylist(item: any, isMine: boolean): PlaylistItem {
  if (!item || typeof item !== "object" || Array.isArray(item)) throw new ApiError("歌单条目格式无效", -1)
  const dirinfo = item.dirinfo ?? {}
  const dissid = String(item.tid ?? item.dissid ?? item.dirId ?? item.dirid ?? dirinfo.id ?? "")
  const rawDirId = Number(item.dirId ?? item.dirid ?? 0)
  const dirId = Number.isFinite(rawDirId) && rawDirId > 0 ? rawDirId : undefined
  const cover = item.picUrl || item.bigpicUrl || item.logo || item.picurl || item.coverUrl || dirinfo.picurl || ""
  const name =
    item.dirName ||
    item.dirname ||
    item.dissname ||
    item.title ||
    dirinfo.title ||
    item.name ||
    "未命名歌单"
  const songCount = Number(
    item.songNum ?? item.songnum ?? item.song_cnt ?? item.songCount ?? dirinfo.songnum ?? 0,
  )
  const listenCount = Number(
    item.play_cnt ?? item.listennum ?? item.visitnum ?? dirinfo.listennum ?? 0,
  )

  return {
    dissid,
    dirId,
    name,
    coverUrl: cover.startsWith("http") ? cover : "",
    songCount,
    listenCount,
    creator: item.nick || item.creator?.nick || dirinfo.nick || "",
    isMine,
  }
}

export interface PlaylistDetail {
  name: string
  coverUrl: string
  songCount: number
  reportedSongCount: number | null
  songs: SongItem[]
}

export function isRepeatedPlaylistPage(previous: readonly SongItem[], incoming: readonly SongItem[]): boolean {
  return incoming.length === previous.length && incoming.every((song, index) =>
    song.mid === previous[index].mid && song.songId === previous[index].songId,
  )
}

export const fetchPlaylistSongs = observeOperation("api", "fetchPlaylistSongs", async function fetchPlaylistSongs(
  diagnostic: OperationLog,
  dissid: string,
  jar: CookieJar = CookieJar.load(),
  offset: number = 0,
  limit: number = 1000,
): Promise<PlaylistDetail> {
  if (!Number.isSafeInteger(offset) || offset < 0 || !Number.isSafeInteger(limit) || limit < 1 || limit > 1000) {
    throw new ApiError("歌单分页参数无效", -1)
  }
  const data = await musicu<any>(
    "music.srfDissInfo.aiDissInfo",
    "uniform_get_Dissinfo",
    {
      disstid: Number(dissid),
      enc_host_uin: "",
      tag: 1,
      userinfo: 1,
      song_begin: Math.max(0, offset),
      song_num: Math.max(1, limit),
    },
    jar,
    diagnostic.id,
  )

  const dirinfo = data?.dirinfo ?? {}
  if (!Array.isArray(data?.songlist)) throw new ApiError("歌单曲目格式无效", -1)
  const songs: SongItem[] = data.songlist.map((raw: unknown) => {
    const s = requireRecord(raw, "歌单曲目") as any
    return {
      mid: String(s.mid || s.songmid || ""),
      name: String(s.name || s.title || s.songname || ""),
      singer: (Array.isArray(s.singer) ? s.singer : []).map((x: any) => x?.name || "").join(" / "),
      album: String(s.album?.name || s.albumname || ""),
      albumMid: String(s.album?.mid || s.albummid || ""),
      duration: Number(s.interval ?? 0),
      songId: Number(s.id ?? s.songid ?? 0) || undefined,
    }
  })

  const rawTotal = dirinfo.songnum ?? data?.total_song_num
  const reportedSongCount = rawTotal == null || rawTotal === "" ? null : Number(rawTotal)
  if (reportedSongCount !== null && (!Number.isSafeInteger(reportedSongCount) || reportedSongCount < 0)) {
    throw new ApiError("歌单总数无效", -1)
  }

  return {
    name: dirinfo.title || data?.dissname || data?.dirname || "",
    coverUrl: dirinfo.picurl || "",
    songCount: reportedSongCount ?? songs.length,
    reportedSongCount,
    songs,
  }
})

export interface PlayUrlResult {
  url: string

  playable: boolean
  reason: string

  quality: QualityKey
}

export type QualityKey = "m4a" | "q128" | "q320" | "flac"

export interface QualitySpec {
  key: QualityKey

  prefix: string
  ext: string
  label: string

  hint: string
}

export const QUALITY_SPECS: QualitySpec[] = [
  { key: "m4a", prefix: "C400", ext: ".m4a", label: "标准", hint: "约 96 kbps" },
  { key: "q128", prefix: "M500", ext: ".mp3", label: "流畅", hint: "约 128 kbps" },
  { key: "q320", prefix: "M800", ext: ".mp3", label: "高品质", hint: "约 320 kbps" },
  { key: "flac", prefix: "F000", ext: ".flac", label: "无损", hint: "FLAC" },
]

const QUALITY_BY_KEY: Record<string, QualitySpec> = {}
for (const spec of QUALITY_SPECS) QUALITY_BY_KEY[spec.key] = spec

export function qualitySpec(key: QualityKey): QualitySpec {
  return QUALITY_BY_KEY[key] ?? QUALITY_BY_KEY.q320
}

const QUALITY_ORDER: QualityKey[] = ["flac", "q320", "q128", "m4a"]

const PLAY_URL_CACHE_TTL_MS = 10 * 60_000
const PLAY_URL_CACHE_MAX = 80
const playUrlCache = new Map<string, { result: PlayUrlResult; cachedAt: number }>()
const pendingPlayUrls = new Map<string, Promise<PlayUrlResult>>()

export function invalidatePlayUrlCache(songMid: string): void {
  if (!songMid) return
  const prefix = `:${songMid}:`
  for (const key of playUrlCache.keys()) {
    if (key.includes(prefix)) playUrlCache.delete(key)
  }
}

export async function fetchPlayUrl(
  song: SongItem,
  quality: QualityKey = "q320",
  jar: CookieJar = CookieJar.load(),
  allowFallback = true,
  traceId?: string,
): Promise<PlayUrlResult> {
  const cacheKey = `${jar.uin() || "anon"}:${song.mid}:${quality}:${allowFallback ? 1 : 0}`
  const cached = playUrlCache.get(cacheKey)
  if (cached && Date.now() - cached.cachedAt < PLAY_URL_CACHE_TTL_MS) {
    playUrlCache.delete(cacheKey)
    playUrlCache.set(cacheKey, cached)
    log.event("debug", "vkey.cache_hit", { traceId, songMid: song.mid, requestedQuality: quality, actualQuality: cached.result.quality })
    return { ...cached.result }
  }
  if (cached) playUrlCache.delete(cacheKey)

  const inflight = pendingPlayUrls.get(cacheKey)
  if (inflight) {
    const resolved = await inflight
    return { ...resolved }
  }

  const task = (async (): Promise<PlayUrlResult> => {
    const startIdx = Math.max(0, QUALITY_ORDER.indexOf(quality))
    const chain = allowFallback ? QUALITY_ORDER.slice(startIdx) : [quality]

    let lastReason = "无法获取播放地址"
    for (const key of chain) {
      log.event("debug", "vkey.attempt", { traceId, songMid: song.mid, requestedQuality: quality, quality: key })
      const attempt = await fetchPlayUrlOnce(song, key, jar, traceId)
      if (attempt.playable) {
        if (playUrlCache.size >= PLAY_URL_CACHE_MAX) {
          const oldest = playUrlCache.keys().next().value
          if (oldest) playUrlCache.delete(oldest)
        }
        playUrlCache.set(cacheKey, { result: attempt, cachedAt: Date.now() })
        log.event("info", "vkey.resolved", { traceId, songMid: song.mid, requestedQuality: quality, actualQuality: key, degraded: key !== quality })
        return attempt
      }
      lastReason = attempt.reason

      if (/需要登录/.test(attempt.reason)) break
    }

    log.event("warn", "vkey.unavailable", { traceId, songMid: song.mid, requestedQuality: quality, reason: lastReason })
    return { url: "", playable: false, reason: lastReason, quality }
  })().finally(() => {
    pendingPlayUrls.delete(cacheKey)
  })

  pendingPlayUrls.set(cacheKey, task)
  const resolved = await task
  return { ...resolved }
}

async function fetchPlayUrlOnce(
  song: SongItem,
  quality: QualityKey,
  jar: CookieJar,
  traceId?: string,
): Promise<PlayUrlResult> {
  const q = qualitySpec(quality)
  const filename = `${q.prefix}${song.mid}${song.mid}${q.ext}`

  const data = await musicu<any>(
    "vkey.GetVkeyServer",
    "CgiGetVkey",
    {
      filename: [filename],
      guid: GUID,
      songmid: [song.mid],
      songtype: [0],
      uin: jar.uin() || "0",
      loginflag: 1,
      platform: "20",
    },
    jar,
    traceId,
  )

  const info = data?.midurlinfo?.[0]
  const sip: string[] = data?.sip || []
  const purl: string = info?.purl || ""

  log.event("debug", "vkey.result", { traceId, songMid: song.mid, quality, resultCode: info?.result, playable: !!purl })

  if (!purl) {
    return {
      url: "",
      playable: false,
      reason: describeVkeyFailure(Number(info?.result ?? 0)),
      quality,
    }
  }

  const domain = sip.find(d => !d.includes("ws")) || sip[0] || ""
  return { url: `${domain}${purl}`, playable: true, reason: "", quality }
}

function describeVkeyFailure(result: number): string {
  switch (result) {
    case 104003:
      return "该曲目无版权或当前音质不可用"
    case 103001:
      return "需要登录后播放"
    case 101404:
      return "曲目不存在或已下架"
    default:
      return result ? `无法获取播放地址（result=${result}）` : "无法获取播放地址"
  }
}

export type SearchCategory = "song" | "singer" | "album" | "songlist"

const SEARCH_TYPE: Record<SearchCategory, number> = {
  song: 0,
  singer: 1,
  album: 2,
  songlist: 3,
}

export interface AlbumItem {
  albumMid: string
  albumId: number
  name: string
  singer: string
  coverUrl: string
  songCount: number
  publicTime: string
}

export interface SonglistItem {
  dissid: string
  name: string
  coverUrl: string
  songCount: number
  listenCount: number
  creator: string
}

async function searchRaw(
  category: SearchCategory,
  keyword: string,
  page: number,
  pageSize: number,
  jar: CookieJar,
  traceId?: string,
): Promise<any> {
  const trimmed = keyword.trim()
  if (!trimmed) return null
  log.event("debug", "search.request", { traceId, category, queryLength: trimmed.length, page, pageSize })

  const payload = {
    comm: { ct: 24, cv: 0, format: "json", platform: "yqq" },
    req: {
      module: "music.search.SearchCgiService",
      method: "DoSearchForQQMusicDesktop",
      param: {
        query: trimmed,
        page_num: page,
        num_per_page: pageSize,
        search_type: SEARCH_TYPE[category],
      },
    },
  }

  const res = await requestJSON<any>(MUSICU_URL, {
    jar,
    traceId,
    referer: "https://y.qq.com/",
    method: "POST",
    headers: { "Content-Type": "application/json" },

    jsonBody: payload,
  })

  return readMusicuBlock(res, "req").body ?? null
}

export const searchSongs = observeOperation("api", "searchSongs", async function searchSongs(
  diagnostic: OperationLog,
  keyword: string,
  page: number = 1,
  pageSize: number = 50,
  jar: CookieJar = CookieJar.load(),
): Promise<SongItem[]> {
  const body = await searchRaw("song", keyword, page, pageSize, jar, diagnostic.id)
  return normalizeSongList(body?.song?.list || [])
})

export const searchSingers = observeOperation("api", "searchSingers", async function searchSingers(
  diagnostic: OperationLog,
  keyword: string,
  page: number = 1,
  pageSize: number = 30,
  jar: CookieJar = CookieJar.load(),
): Promise<SingerItem[]> {
  const body = await searchRaw("singer", keyword, page, pageSize, jar, diagnostic.id)
  const list: any[] = body?.singer?.list || []
  return list
    .map(s => ({
      singerId: Number(s.singerID ?? 0),
      singerMid: s.singerMID || "",
      singerName: stripHilight(s.singerName),
      singerPic: secureUrl((s.singerPic || "").replace(".webp", ".jpg")),
    }))
    .filter(item => item.singerMid)
})

export const searchAlbums = observeOperation("api", "searchAlbums", async function searchAlbums(
  diagnostic: OperationLog,
  keyword: string,
  page: number = 1,
  pageSize: number = 30,
  jar: CookieJar = CookieJar.load(),
): Promise<AlbumItem[]> {
  const body = await searchRaw("album", keyword, page, pageSize, jar, diagnostic.id)
  const list: any[] = body?.album?.list || []
  return list
    .map(a => ({
      albumMid: a.albumMID || "",
      albumId: Number(a.albumID ?? 0),
      name: stripHilight(a.albumName),
      singer: stripHilight(a.singerName),
      coverUrl: secureUrl((a.albumPic || "").replace("R180x180", "R300x300").replace(".webp", ".jpg")),
      songCount: Number(a.song_count ?? 0),
      publicTime: a.publicTime || "",
    }))
    .filter(item => item.albumMid)
})

export const searchSonglists = observeOperation("api", "searchSonglists", async function searchSonglists(
  diagnostic: OperationLog,
  keyword: string,
  page: number = 1,
  pageSize: number = 30,
  jar: CookieJar = CookieJar.load(),
): Promise<SonglistItem[]> {
  const body = await searchRaw("songlist", keyword, page, pageSize, jar, diagnostic.id)
  const list: any[] = body?.songlist?.list || []
  return list
    .map(d => ({
      dissid: String(d.dissid ?? ""),
      name: stripHilight(d.dissname),
      coverUrl: secureUrl(d.imgurl || ""),
      songCount: Number(d.song_count ?? 0),
      listenCount: Number(d.listennum ?? 0),
      creator: d.creator?.name || "",
    }))
    .filter(item => item.dissid)
})

function stripHilight(text: string): string {
  return (text || "").replace(/<\/?em>/g, "")
}

function normalizeSongList(list: any[]): SongItem[] {
  return list
    .map(s => ({
      mid: s.mid || s.songmid || "",
      name: stripHilight(s.name || s.title || s.songname || ""),
      singer: Array.isArray(s.singer)
        ? s.singer.map((x: any) => x.name).join(" / ")
        : String(s.singer || ""),
      album: s.album?.name || s.albumname || "",
      albumMid: s.album?.mid || s.albummid || "",
      duration: Number(s.interval ?? 0),
      songId: Number(s.id ?? s.songid ?? 0) || undefined,
    }))
    .filter(item => item.mid)
}

export interface LyricResult {
  text: string
  translation: string
  format?: "qrc" | "lrc"
}

const LYRIC_CACHE_MAX = 48
const lyricCache = new Map<string, LyricResult>()
const pendingLyricLoads = new Map<string, Promise<LyricResult>>()

async function tryFetchQrcLyric(
  songMid: string,
  songId: number | undefined,
  traceId: string,
): Promise<LyricResult | null> {
  try {
    const jar = CookieJar.load()
    const param: Record<string, unknown> = {
      crypt: 1,
      lrc_t: 0,
      qrc: 1,
      qrc_t: 0,
      roma: 0,
      roma_t: 0,
      trans: 1,
      trans_t: 0,
      type: 1,
      songMid,
    }
    if (typeof songId === "number" && songId > 0) {
      param.songId = songId
    }
    const payload = {
      comm: buildComm(jar),
      req_0: {
        module: "music.musichallSong.PlayLyricInfo",
        method: "GetPlayLyricInfo",
        param,
      },
    }
    const headers: Record<string, string> = { "Content-Type": "application/json" }
    const cookieHeader = jar.header()
    if (cookieHeader) headers.Cookie = cookieHeader

    const res = await requestJSON<any>(MUSICU_URL, {
      method: "POST",
      body: JSON.stringify(payload),
      headers,
      referer: "https://y.qq.com/",
      traceId,
    })
    const block = res?.req_0
    const data = block?.code === 0 ? block?.data : null
    const rawLyric = typeof data?.lyric === "string" ? data.lyric.trim() : ""
    if (!rawLyric) {
      log.info("fetchLyric.qrc_empty", { songMid, code: block?.code ?? res?.code ?? -1 })
      return null
    }

    const isHex = /^[0-9a-fA-F]{32,}$/.test(rawLyric)
    const decoded = isHex ? decryptQrcHex(rawLyric) : decodeBase64Text(rawLyric) || rawLyric
    if (!decoded || !/\[\d+,\d+\]/.test(decoded)) {
      log.info("fetchLyric.qrc_fallback", { songMid, isHex, rawLen: rawLyric.length, decodedLen: decoded.length })
      return null
    }

    const rawTrans = typeof data?.trans === "string" ? data.trans.trim() : ""
    const translation = rawTrans
      ? (/^[0-9a-fA-F]{32,}$/.test(rawTrans) ? decryptQrcHex(rawTrans) : decodeBase64Text(rawTrans))
      : ""

    log.info("fetchLyric.qrc_hit", { songMid, length: decoded.length })
    return { text: decoded, translation, format: "qrc" }
  } catch (err) {
    log.info("fetchLyric.qrc_fallback", { songMid, reason: String(err) })
    return null
  }
}

export const fetchLyric = observeOperation("api", "fetchLyric", async function fetchLyric(
  diagnostic: OperationLog,
  songMid: string,
  songId?: number,
): Promise<LyricResult> {
  if (!songMid) return { text: "", translation: "", format: "lrc" }
  const cached = lyricCache.get(songMid)
  if (cached) {
    lyricCache.delete(songMid)
    lyricCache.set(songMid, cached)
    return { ...cached }
  }

  const inflight = pendingLyricLoads.get(songMid)
  if (inflight) return inflight

  const task = (async () => {
    const qrc = await tryFetchQrcLyric(songMid, songId, diagnostic.id)
    if (qrc) {
      if (lyricCache.size >= LYRIC_CACHE_MAX) {
        const oldest = lyricCache.keys().next().value
        if (oldest) lyricCache.delete(oldest)
      }
      lyricCache.set(songMid, qrc)
      return { ...qrc }
    }

    const url =
      "https://c.y.qq.com/lyric/fcgi-bin/fcg_query_lyric_new.fcg?" +
      qs({ songmid: songMid, format: "json", nobase64: 0, g_tk: 5381 })

    const res = await requestJSON<any>(url, { traceId: diagnostic.id, referer: "https://y.qq.com/portal/player.html" })
    if (res.retcode !== 0) {
      throw new ApiError(`歌词接口返回 retcode=${res.retcode}`, res.retcode)
    }

    const result: LyricResult = {
      text: decodeBase64Text(res.lyric || ""),
      translation: decodeBase64Text(res.trans || ""),
      format: "lrc",
    }
    if (lyricCache.size >= LYRIC_CACHE_MAX) {
      const oldest = lyricCache.keys().next().value
      if (oldest) lyricCache.delete(oldest)
    }
    lyricCache.set(songMid, result)
    return { ...result }
  })().finally(() => {
    pendingLyricLoads.delete(songMid)
  })

  pendingLyricLoads.set(songMid, task)
  return task
})

function decodeBase64Text(b64: string): string {
  if (!b64) return ""
  try {
    const bytes = Data.fromBase64String(b64)
    return bytes ? bytes.toDecodedString("utf8") : ""
  } catch (_) {
    return ""
  }
}

export interface ToplistItem {
  topId: number
  title: string
  intro: string
  picUrl: string
  songs: string[]
}

export interface SingerItem {
  singerId: number
  singerMid: string
  singerName: string
  singerPic: string
}

export interface FollowedItem {

  encUin: string
  name: string
  avatarUrl: string

  singerMid: string

  singerId: number

  fanNum: number

  desc: string
}

export const fetchFollowedList = observeOperation("api", "fetchFollowedList", async function fetchFollowedList(
  diagnostic: OperationLog,
  from: number = 0,
  size: number = 20,
  jar: CookieJar = CookieJar.load(),
): Promise<{ items: FollowedItem[]; hasMore: boolean }> {
  const data = await musicu<any>(
    "music.concern.RelationList",
    "GetFollowList",
    { From: from, Size: size, HostUin: "" },
    jar,
    diagnostic.id,
  )

  if (!Array.isArray(data?.List)) throw new ApiError("关注列表格式无效", -1)
  const list: any[] = data.List
  const items = list.map(entry => ({
    encUin: String(entry?.EncUin || entry?.MID || ""),
    name: String(entry?.Name || ""),
    avatarUrl: secureUrl(String(entry?.AvatarUrl || "")),
    singerMid: String(entry?.MID || ""),
    singerId: Number(entry?.OtherInfo?.SingerID ?? 0) || 0,
    fanNum: Number(entry?.FanNum ?? 0),
    desc: String(entry?.Desc || ""),
  })).filter(item => item.encUin || item.name)

  const more = data?.HasMore
  if (more !== true && more !== false && more !== 0 && more !== 1 && more !== "0" && more !== "1") {
    throw new ApiError("关注列表分页状态无效", -1)
  }
  return { items, hasMore: more === true || more === 1 || more === "1" }
})

export const setFollowUser = observeOperation("api", "setFollowUser", async function setFollowUser(
  diagnostic: OperationLog,
  userId: string,
  follow: boolean,
  jar: CookieJar = CookieJar.load(),
): Promise<{ ok: boolean; message: string }> {
  if (!userId) return { ok: false, message: "缺少用户标识" }
  if (!jar.uin()) return { ok: false, message: "需要登录后才能关注" }

  const result = await writeEncrypted(
    "Concern.ConcernSystemServer",
    "cgi_concern_user_v2",
    {
      opertype: follow ? 0 : 1,
      source: 0,
      userinfo: { usertype: FOLLOW_USERTYPE, userid: userId },
    },
    jar,
  )

  if (!jar.isCurrentSession()) return { ok: false, message: "会话已变化，请刷新状态" }
  if (result.ok) {
    if (followCache && followCache.sessionToken === jar.sessionToken) {
      if (follow) followCache.mids.add(userId)
      else followCache.mids.delete(userId)
    }
    for (const listener of followListeners) {
      try { listener() } catch (error) { log.warn(`关注变更回调异常：${String(error)}`) }
    }
    return { ok: true, message: "" }
  }
  if (result.code === 1000) return { ok: false, message: "登录态已失效，请重新登录" }
  return { ok: false, message: result.message || `操作失败 code=${result.code}` }
})

const FOLLOW_USERTYPE = 10013

const followListeners = new Set<() => void>()

export function subscribeFollowChanged(listener: () => void): () => void {
  followListeners.add(listener)
  return () => {
    followListeners.delete(listener)
  }
}

const FOLLOW_CACHE_TTL_MS = 3 * 60_000
let followCache: { sessionToken: string; mids: Set<string>; complete: boolean; updatedAt: number } | null = null
let pendingFollowFullLoad: { sessionToken: string; promise: Promise<Set<string>> } | null = null

export const isFollowing = observeOperation("api", "isFollowing", async function isFollowing(
  diagnostic: OperationLog,
  singerMid: string,
  jar: CookieJar = CookieJar.load(),
): Promise<boolean> {
  if (!singerMid || !jar.uin()) return false
  const sessionToken = jar.sessionToken
  const now = Date.now()
  if (followCache && followCache.sessionToken === sessionToken && now - followCache.updatedAt < FOLLOW_CACHE_TTL_MS) {
    if (followCache.mids.has(singerMid)) return true
    if (followCache.complete) return false
  }

  if (pendingFollowFullLoad && pendingFollowFullLoad.sessionToken === sessionToken) {
    const mids = await pendingFollowFullLoad.promise
    if (!jar.isCurrentSession()) throw new ApiError("会话已变化，请重试", -1)
    return mids.has(singerMid)
  }

  const scanPromise = (async () => {
    const mids = new Set<string>()
    for (let page = 0; page < 40; page++) {
      const { items, hasMore } = await fetchFollowedList(page * 100, 100, jar)
      if (!jar.isCurrentSession()) throw new ApiError("会话已变化，请重试", -1)
      for (const item of items) {
        if (item.singerMid) mids.add(item.singerMid)
      }
      if (!hasMore) {
        followCache = { sessionToken, mids, complete: true, updatedAt: Date.now() }
        return mids
      }
      if (!items.length) throw new ApiError("关注列表分页未完成", -1)
    }
    throw new ApiError("关注列表超出分页上限", -1)
  })().finally(() => {
    if (pendingFollowFullLoad?.promise === scanPromise) pendingFollowFullLoad = null
  })

  pendingFollowFullLoad = { sessionToken, promise: scanPromise }
  const mids = await scanPromise
  return mids.has(singerMid)
})

export interface ToplistGroup {
  groupName: string
  items: ToplistItem[]
}

export const fetchSingerSongs = observeOperation("api", "fetchSingerSongs", async function fetchSingerSongs(
  diagnostic: OperationLog,
  singerName: string,
  pageSize: number = 40,
  jar: CookieJar = CookieJar.load(),
): Promise<SongItem[]> {
  if (!singerName.trim()) return []
  const songs = await searchSongs(singerName, 1, pageSize, jar)

  return songs.filter(song => (song.singer || "").includes(singerName))
})

export interface AlbumDetail {
  name: string
  coverUrl: string
  singer: string
  publishDate: string
  songCount: number
  songs: SongItem[]
}

export const fetchAlbumSongs = observeOperation("api", "fetchAlbumSongs", async function fetchAlbumSongs(
  diagnostic: OperationLog,
  albumMid: string,
  jar: CookieJar = CookieJar.load(),
): Promise<AlbumDetail> {
  const data = await musicu<any>(
    "music.musichallAlbum.AlbumSongList",
    "GetAlbumSongList",
    { albummid: albumMid, begin: 0, num: 200 },
    jar,
    diagnostic.id,
  )

  const songs: SongItem[] = (data?.songList || []).map((row: any) => {
    const s = row?.songInfo ?? row
    return {
      mid: s.mid || "",
      name: s.name || s.title || "",
      singer: (Array.isArray(s.singer) ? s.singer : []).map((x: any) => x?.name || "").join(" / "),
      album: s.album?.name || "",
      albumMid: s.album?.mid || albumMid,
      duration: Number(s.interval ?? 0),
      songId: Number(s.id ?? 0) || undefined,
    }
  })

  return {
    name: songs[0]?.album || "专辑",
    coverUrl: secureUrl(coverUrl(albumMid)),
    singer: songs[0]?.singer || "",
    publishDate: "",
    songCount: Number(data?.totalNum ?? songs.length),
    songs,
  }
})

export const fetchToplists = observeOperation("api", "fetchToplists", async function fetchToplists(diagnostic: OperationLog, jar: CookieJar = CookieJar.load()): Promise<ToplistGroup[]> {
  const data = await musicu<any>(
    "musicToplist.ToplistInfoServer",
    "GetAll",
    {},
    jar,
    diagnostic.id,
  )
  const groups: any[] = data?.group || []
  return groups.map(g => ({
    groupName: g.groupName || "榜单",
    items: (g.toplist || []).map((t: any) => ({
      topId: Number(t.topId),
      title: t.title || "",
      intro: (t.intro || "").replace(/<br\s*\/?>/gi, " "),
      picUrl: secureUrl(t.frontPicUrl || t.headPicUrl || ""),
      songs: (t.song || []).map((s: any) => `${s.title} - ${s.singerName}`),
    })),
  }))
})

export const fetchToplistSongs = observeOperation("api", "fetchToplistSongs", async function fetchToplistSongs(
  diagnostic: OperationLog,
  topId: number,
  limit: number = 50,
  jar: CookieJar = CookieJar.load(),
): Promise<{ title: string; songs: SongItem[] }> {
  const data = await musicu<any>(
    "musicToplist.ToplistInfoServer",
    "GetDetail",
    { topId, offset: 0, num: limit },
    jar,
    diagnostic.id,
  )
  const title = data?.data?.data?.title || data?.data?.title || "排行榜"
  const rawSongs: any[] = data?.songInfoList || data?.data?.songInfoList || []
  const songs: SongItem[] = rawSongs.map(s => ({
    mid: s.mid || s.songmid || "",
    name: s.name || s.title || "",
    singer: (Array.isArray(s.singer) ? s.singer : []).map((x: any) => x?.name || "").join(" / "),
    album: s.album?.name || "",
    albumMid: s.album?.mid || "",
    duration: Number(s.interval ?? 0),
    songId: Number(s.id ?? s.songid ?? 0) || undefined,
  }))
  return { title, songs }
})

export interface FocusItem {

  id: string
  title: string

  tag: string

  picUrl: string

  webUrl: string

  useAppUserAgent: boolean
}

export const fetchFocusList = observeOperation("api", "fetchFocusList", async function fetchFocusList(diagnostic: OperationLog, jar: CookieJar = CookieJar.load()): Promise<FocusItem[]> {
  const data = await musicu<any>(
    "music.musicHall.MusicHallPlatformSvr",
    "GetFocus",
    { ForceBig: 1 },
    jar,
    diagnostic.id,
  )
  const niches: any[] = data?.shelf?.v_niche || []
  const cards: any[] = niches.flatMap(n => n?.v_card || [])
  return cards
    .map((c, index) => ({

      id: String(c.id || `focus-${index}`),
      title: String(c.title || c.miscellany?.tag || ""),
      tag: String(c.miscellany?.tag || ""),
      picUrl: secureUrl(c.cover || c.img || ""),
      webUrl: focusWebUrl(c),
      useAppUserAgent: needsAppUserAgent(c),
    }))
    .filter(item => item.picUrl && item.title)
})

export function focusWebUrl(card: any): string {
  const scheme = String(card?.scheme || "")

  if (scheme.includes("qq.com/ui/openUrl")) {
    const inner = extractQueryJson(scheme, "url")
    if (/^https?:\/\//.test(inner)) return secureUrl(inner)
  }

  if (scheme.includes("qq.com/ui/album")) {
    const mid = String(card?.subid || "")
    if (mid) return `https://y.qq.com/n/ryqq/albumDetail/${mid}`
  }

  const target = String(card?.target || "")
  if (/^https?:\/\//.test(target)) return secureUrl(target)
  return ""
}

export function needsAppUserAgent(card: any): boolean {
  return String(card?.scheme || "").includes("qq.com/ui/openUrl")
}

function extractQueryJson(scheme: string, key: string): string {
  const marker = scheme.indexOf("?p=")
  if (marker < 0) return ""
  const raw = scheme.slice(marker + 3)
  let parsed: any = null
  try {
    parsed = JSON.parse(decodeURIComponent(raw))
  } catch (_) {
    return ""
  }
  const value = parsed?.[key]
  return typeof value === "string" ? value : ""
}

export const fetchFeaturedSingers = observeOperation("api", "fetchFeaturedSingers", async function fetchFeaturedSingers(
  diagnostic: OperationLog,
  limit: number = 8,
  jar: CookieJar = CookieJar.load(),
): Promise<SingerItem[]> {
  const data = await musicu<any>(
    "music.musichallSinger.SingerList",
    "GetSingerListIndex",
    { area: -100, sex: -100, genre: -100, index: -100, sin: 0, cur_page: 1 },
    jar,
    diagnostic.id,
  )
  const list: any[] = data?.singerlist || []
  return list.slice(0, limit).map(s => ({
    singerId: Number(s.singer_id),
    singerMid: s.singer_mid || "",
    singerName: s.singer_name || "",
    singerPic: secureUrl((s.singer_pic || "").replace(".webp", ".jpg")),
  }))
})

export function avatarUrl(uin: string, size = 140): string {
  const digits = (uin || "").replace(/\D/g, "")
  if (!digits) return ""
  return `https://q1.qlogo.cn/g?b=qq&nk=${digits}&s=${snapAvatarSize(size)}`
}

const AVATAR_SIZES = [40, 100, 140, 640]

function snapAvatarSize(size: number): number {
  let best = AVATAR_SIZES[0]
  let bestGap = Math.abs(size - best)
  for (const candidate of AVATAR_SIZES) {
    const gap = Math.abs(size - candidate)
    if (gap < bestGap) {
      best = candidate
      bestGap = gap
    }
  }
  return best
}

export {
  fetchRecommendSongShelves,
  type RecommendFeedSongItem,
  type RecommendSongShelf,
} from "./recommend"

export function assertLogin(jar: CookieJar): void {
  if (!jar.hasLogin()) {
    throw new ApiError("尚未登录或登录已失效", -1000)
  }
}

export { NetError }

export function getApiCacheStats(): {
  playUrlCount: number
  playUrlMax: number
  lyricCount: number
  lyricMax: number
} {
  return {
    playUrlCount: playUrlCache.size,
    playUrlMax: PLAY_URL_CACHE_MAX,
    lyricCount: lyricCache.size,
    lyricMax: LYRIC_CACHE_MAX,
  }
}

export function clearApiCaches(): { playUrlCleared: number; lyricCleared: number } {
  const playUrlCleared = playUrlCache.size
  const lyricCleared = lyricCache.size
  playUrlCache.clear()
  lyricCache.clear()
  return { playUrlCleared, lyricCleared }
}
