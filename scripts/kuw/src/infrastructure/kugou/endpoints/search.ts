import { request } from "../../network/request"
import { buildSignature, baseParams, buildUrl, DeviceContext } from "../sign"
import { commonHeaders } from "./common"
import { log } from "../../../core/logging/logger"

export interface SearchCandidate {

  id: string

  accesskey: string
  singer: string
  song: string

  duration: number

  albumAudioId?: string

  album?: string

  coverUrl?: string
}

export interface SearchResult {
  status: number
  keyword: string
  candidates: SearchCandidate[]
}

export interface SearchSuggestion {
  type: string
  title: string
  imgurl?: string
  singerId?: string
  songcount?: string
  albumcount?: string
  mvcount?: string
}

export interface HotKeyword {
  keyword: string
  sort: number
}

export interface MixedSinger {
  singerId: string
  name: string
  imgurl?: string
  songcount?: string
  albumcount?: string
  mvcount?: string
  fans?: string
}

export interface MixedSearchResult {
  singers: MixedSinger[]
  candidates: SearchCandidate[]
}

export interface SearchPlaylistRaw {
  specialid: number
  song_count: number
  specialname: string
  img: string
  intro: string
  nickname: string
  suid: string
  play_count: string
  total_play_count: string
  collect_count: string
  publish_time: string
  high_quality: number
  gid: string
}

export async function searchSongs(
  ctx: DeviceContext,
  keyword: string,
  duration = 0,
  hash = ""
): Promise<SearchResult | null> {
  const params: Record<string, string> = {
    keyword,
    page: "1",
    pagesize: "20",
    platform: "iPhone",
    tag: "em",
    filter: "2",
    iscorrection: "1",
    privilege_filter: "0",
  }
  if (duration > 0) params.duration = String(duration)
  if (hash) params.hash = hash

  const url = buildUrl("https://msearch.kugou.com/api/v3/search/song", params)
  log.info("api", "searchSongs keyword=", keyword, "duration=", duration, "hash=", hash || "(无)")
  log.debug("api", "searchSongs url=", url)
  try {
    const resp = await request(url, { headers: commonHeaders(ctx) })
    if (!resp.ok) {
      log.warn("api", "searchSongs HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as {
      status: number
      data?: {
        total?: number
        info?: {
          hash?: string
          songname?: string
          singername?: string
          album_name?: string
          album_id?: string | number
          album_audio_id?: string | number
          duration?: number
          filename?: string
          trans_param?: {
            union_cover?: string
          }
        }[]
      }
    }
    const list = json.data?.info || []
    const candidates: SearchCandidate[] = list
      .filter((it) => it.hash)
      .map((it) => ({
        id: it.hash!,
        accesskey: "",
        singer: it.singername || it.filename?.split(" - ")[0] || "未知歌手",
        song: it.songname || it.filename?.split(" - ")[1] || "未知歌曲",
        duration: (it.duration || 0) * 1000,
        albumAudioId: it.album_audio_id !== undefined ? String(it.album_audio_id) : String(it.album_id ?? "0"),
        album: it.album_name || "",

        coverUrl: it.trans_param?.union_cover,
      }))
    log.info("api", "searchSongs 结果: status=", json.status, "候选数=", candidates.length, "total=", json.data?.total ?? 0)
    return { status: json.status, keyword, candidates }
  } catch (e) {
    log.error("api", "searchSongs 异常:", e)
    return null
  }
}

export async function getSearchSuggestions(
  keyword: string
): Promise<SearchSuggestion[] | null> {
  const url = buildUrl("http://msearchcdn.kugou.com/api/v3/search/keyword_recommend_multi", {
    plat: "2",
    version: "12440",
    keyword,
    apiver: "5",
  })
  try {
    const resp = await request(url, {
      headers: {
        "User-Agent": "IPhone-12440-Artist",
      },
    })
    if (!resp.ok) {
      log.warn("api", "getSearchSuggestions HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as {
      status: number
      data?: {
        info?: {
          type?: string
          title?: string
          imgurl?: string
          unique_id?: string
          extra?: {
            singerid?: string | number
            songcount?: string | number
            albumcount?: string | number
            mvcount?: string | number
          }
        }[]
      }
    }
    const info = json.data?.info ?? []
    return info
      .filter((it) => it.type === "4")
      .map((it) => ({
        type: it.type ?? "",
        title: it.title ?? "",
        imgurl: it.imgurl,
        singerId: String(it.extra?.singerid ?? it.unique_id ?? ""),
        songcount: it.extra?.songcount !== undefined ? String(it.extra.songcount) : undefined,
        albumcount: it.extra?.albumcount !== undefined ? String(it.extra.albumcount) : undefined,
        mvcount: it.extra?.mvcount !== undefined ? String(it.extra.mvcount) : undefined,
      }))
  } catch (e) {
    log.error("api", "getSearchSuggestions 异常:", e)
    return null
  }
}

export async function getHotKeywords(): Promise<HotKeyword[]> {
  try {
    const resp = await request("http://mobilecdn.kugou.com/api/v3/search/hot?format=json&plat=0&count=30", {
      headers: {
        "User-Agent": "IPhone-12440-Artist",
      },
    })
    if (!resp.ok) {
      log.warn("api", "getHotKeywords HTTP", resp.status)
      return []
    }
    const json = (await resp.json()) as {
      status?: number
      data?: {
        info?: {
          keyword?: string
          sort?: number
        }[]
      }
    }
    if (json.status !== 1 || !json.data?.info) return []
    return json.data.info
      .filter((it) => it.keyword)
      .map((it) => ({ keyword: it.keyword as string, sort: it.sort ?? 0 }))
  } catch (e) {
    log.error("api", "getHotKeywords 异常:", e)
    return []
  }
}

export async function searchMixed(
  ctx: DeviceContext,
  userid: string,
  token: string,
  keyword: string
): Promise<MixedSearchResult | null> {
  const params = baseParams(ctx, userid, token)
  params.ability = "1"
  params.apiver = "22"
  params.area_code = "1"
  params.iscorrection = "1"
  params.keyword = keyword
  params.osversion = "17.4"
  params.platform = "IOSFilter"
  params.search_ability = "128"
  params.tag = "em"
  params.uuid = ctx.mid
  params.vip_status = "1"
  params.signature = buildSignature(params)
  const url = buildUrl("https://gateway.kugou.com/complexsearch/v4/search/mixed", params)
  log.info("api", "searchMixed: keyword=", keyword)
  try {
    const resp = await request(url, {
      headers: {
        "User-Agent": "IPhone-12440-SearchGeneralInfoWithKeyWordV6",
        "KG-FAKE": userid,
        ...commonHeaders(ctx),
      },
    })
    if (!resp.ok) {
      log.warn("api", "searchMixed HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as {
      data?: {
        lists?: {
          type?: string
          lists?: {
            type?: string
            title?: string
            imgurl?: string
            extra?: {
              singerid?: string | number
              singername?: string
              fans?: string | number
              songcount?: string | number
              albumcount?: string | number
              mvcount?: string | number
            }
            FileHash?: string
            FileName?: string
            SingerName?: string
            SongName?: string
            MixSongID?: string | number
            Auditoid?: string | number
            AlbumID?: string | number
            AlbumName?: string
            Duration?: number
            trans_param?: { union_cover?: string }
          }[]
        }[]
      }
    }
    const lists = json.data?.lists ?? []
    const singers: MixedSinger[] = []
    const candidates: SearchCandidate[] = []
    for (const group of lists) {
      const items = group.lists ?? []
      for (const it of items) {
        if (group.type === "recommend" && it.type === "4" && it.extra?.singerid) {
          singers.push({
            singerId: String(it.extra.singerid),
            name: it.extra.singername || it.title || "未知歌手",
            imgurl: it.imgurl,
            songcount: it.extra.songcount !== undefined ? String(it.extra.songcount) : undefined,
            albumcount: it.extra.albumcount !== undefined ? String(it.extra.albumcount) : undefined,
            mvcount: it.extra.mvcount !== undefined ? String(it.extra.mvcount) : undefined,
            fans: it.extra.fans !== undefined ? String(it.extra.fans) : undefined,
          })
        } else if (group.type === "song" && it.FileHash) {
          candidates.push({
            id: it.FileHash,
            accesskey: "",
            singer: it.SingerName?.replace(/<\/?em>/g, "") || it.FileName?.split(" - ")[0] || "未知歌手",
            song: it.SongName?.replace(/<\/?em>/g, "") || it.FileName?.split(" - ")[1] || "未知歌曲",
            duration: (it.Duration || 0) * 1000,
            albumAudioId: String(it.MixSongID ?? it.Auditoid ?? it.AlbumID ?? "0"),
            album: it.AlbumName || "",
            coverUrl: it.trans_param?.union_cover,
          })
        }
      }
    }
    log.info("api", "searchMixed 返回: 歌手=", singers.length, "歌曲=", candidates.length)
    return { singers, candidates }
  } catch (e) {
    log.error("api", "searchMixed 异常:", e)
    return null
  }
}

export async function searchSpecial(
  ctx: DeviceContext,
  userid: string,
  token: string,
  keyword: string,
  page = 1,
  pagesize = 20
): Promise<SearchPlaylistRaw[] | null> {
  const clienttime = String(Math.floor(Date.now() / 1000))
  const params: Record<string, string> = {
    appid: "3114",
    clienttime,
    clientver: "12440",
    dfid: ctx.dfid,
    filter: "0",
    keyword,
    mid: ctx.mid,
    page: String(page),
    pagesize: String(pagesize),
    platform: "IOSFilter",
    req_custom: "1",
    req_multi: "0",
    searchsong: "1",
    tag: "em",
    token,
    userid,
  }
  params.signature = buildSignature(params)
  const url = buildUrl("http://complexsearch.kugou.com/v1/search/special", params)
  log.info("api", "searchSpecial: keyword=", keyword, "page=", page)
  try {
    const resp = await request(url, {
      headers: {
        "User-Agent": "IPhone-12440-search_special",
        "KG-FAKE": userid,
        ...commonHeaders(ctx),
      },
    })
    if (!resp.ok) {
      log.warn("api", "searchSpecial HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as {
      status?: number
      error_code?: number
      data?: {
        total?: number
        lists?: SearchPlaylistRaw[]
      }
    }
    const lists = json.data?.lists ?? []
    log.info("api", "searchSpecial 返回: ", lists.length, "个歌单, total=", json.data?.total)
    return lists
  } catch (e) {
    log.error("api", "searchSpecial 异常:", e)
    return null
  }
}
