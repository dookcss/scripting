import { request } from "../../network/request"
import { buildSignature, baseParams, buildUrl, DeviceContext } from "../sign"
import { commonHeaders, zlibCompress } from "./common"
import { log } from "../../../core/logging/logger"

export interface RecommendSong {
  official_songname: string
  filename?: string
  songname?: string
  hash: string
  hash_128?: string
  hash_320?: string
  hash_flac?: string
  filesize_flac: number
  album_id?: string
  time_length?: number
  singerinfo: { name: string; id: string }[]
  tracker_info: {
    auth: string
    module_id?: number
    open_time?: string
  }

  relate_goods?: {
    hash?: string
    album_audio_id?: number
    trans_param?: {
      union_cover?: string
    }
  }[]
}

export interface RecommendResult {
  status: number
  data: {
    song_list: RecommendSong[]
  }
}

export interface CardSong {
  hash?: string
  author_name?: string
  ori_audio_name?: string
  album_audio_id?: string | number
  mixsongid?: string | number
  audio_info?: {
    hash?: string
    timelength?: string
    timelength_128?: string
    trans_param?: { union_cover?: string }
  }
  album_info?: {
    album_name?: string
    sizable_cover?: string
  }
  cover_pic?: string
  user_pic?: string
  tracker_info?: {
    auth?: string
    open_time?: number | string
    module_id?: number | string
  }
  is_ai?: number
  nick_name?: string
  suffix_audio_name?: string
}

export interface CardInfo {
  card_id?: number | string
  card_title?: string
  song_name?: string
  start_day?: string
  end_day?: string
}

export type HomeCard = {
  module: string
  card: CardInfo
  songs: CardSong[]
}

export interface HomeBannerItem {
  id: number
  redirect: string
  title?: string
  image?: string

  unified_url?: string
}

const HOME_CARD_RANK = [
  3001, 3101, 3004,
]

function moduleNameForCard(cardId: number): string {
  if (cardId === 3101) return "y_hot"
  if (cardId === 3102) return "y_tag"
  if (cardId === 3103) return "y_style"
  if (cardId === 3104) return "y_channel"
  if (cardId === 3106) return "y_lab"
  if (cardId === 3107) return "y_aisong"
  if (cardId === 3032) return "y_song_module_32"
  return `y_song_module_${cardId % 100}`
}

function buildSpecialSubRequest(
  ctx: DeviceContext,
  clienttime: string,
  userid: string,
  token: string,
  cardId: number
): {
  body: string
  method: string
  module: string
  headers: Record<string, string>
  url: string
} {
  const base: Record<string, string> = {
    appid: "3114",
    area_code: "1",
    card_id: String(cardId),
    clienttime,
    clientver: "12440",
    dfid: ctx.dfid,
    mid: ctx.mid,
    module_id: "1",
    platform: "ios",
    userid,
    token,
    uuid: ctx.uuid,
    ver: "v2",
  }
  let url: string
  let method = "POST"
  let body = '{"tagid":""}'
  let sigParams: Record<string, string>
  if (cardId === 3106) {
    sigParams = { ...base, pagesize: "10" }
    url = buildUrl("https://gateway.kugou.com/youth/v1/recommend/lab_feature_list", sigParams)
    method = "GET"
    body = ""
  } else if (cardId === 3107) {

    sigParams = {
      appid: "3114",
      clienttime,
      clientver: "12440",
      dfid: ctx.dfid,
      mid: ctx.mid,
      token,
      userid,
      uuid: ctx.uuid,
    }
    url = buildUrl("https://gateway.kugou.com/concepts/v1/ai/recommend_song", sigParams)
    body = JSON.stringify({ apiver: 2, source: 1, pagesize: 6, page: 1 })
  } else if (cardId === 3103) {
    sigParams = { ...base, pagesize: "30" }
    url = buildUrl("https://gateway.kugou.com/youth/v1/youth/card_tag_recommend", sigParams)
  } else {
    sigParams = { ...base, pagesize: "10" }
    url = buildUrl("https://gateway.kugou.com/youth/api/channel/v3/get_featured_channel", sigParams)
  }

  const sig = buildSignature({ ...sigParams }, body)
  url = `${url}&signature=${encodeURIComponent(sig)}`
  return {
    body,
    method,
    module: moduleNameForCard(cardId),
    headers: {
      "Content-Type": "application/json;charset=utf-8",
      "User-Agent": `IPhone-12440-${cardId}`,
    },
    url,
  }
}

function buildCardSubRequest(
  ctx: DeviceContext,
  clienttime: string,
  userid: string,
  token: string,
  cardId: number,
  pagesize: number,
  tagid = ""
) {
  const subParams: Record<string, string> = {
    appid: "3114",
    clienttime,
    clientver: "12440",
    dfid: ctx.dfid,
    mid: ctx.mid,
    token,
    userid,
    area_code: "1",
    card_id: String(cardId),
    module_id: "1",
    pagesize: String(pagesize),
    platform: "ios",
    uuid: ctx.uuid,
    ver: "v2",
  }
  const bodyStr = JSON.stringify({ tagid: tagid })
  const sig = buildSignature({ ...subParams }, bodyStr)
  const url = `${buildUrl(
    "https://gateway.kugou.com/youth/v1/song/single_card_recommend",
    subParams
  )}&signature=${encodeURIComponent(sig)}`
  return {
    body: bodyStr,
    method: "POST",
    module: moduleNameForCard(cardId),
    headers: {
      "Content-Type": "application/json;charset=utf-8",
      "User-Agent": `IPhone-12440-${cardId}`,
    },
    url,
  }
}

function parseCardPayload(bodyStr: string): {
  error_msg: string
  data?: { song_list?: CardSong[]; card_info?: CardInfo; song_count?: number }
  status?: number
} {
  try {
    return JSON.parse(bodyStr)
  } catch (e) {
    log.warn("api", "卡片 body 解析失败:", e)
    return { error_msg: "parse_error" }
  }
}

export async function getHomeCards(
  ctx: DeviceContext,
  userid = "0",
  token = "",
  cardSize = 3
): Promise<HomeCard[] | null> {
  const clienttime = String(Math.floor(Date.now() / 1000))
  const params: Record<string, string> = {
    appid: "3114",
    clienttime,
    clientver: "12440",
    dfid: ctx.dfid,
    mid: ctx.mid,
    token,
    userid,
    card_rank: HOME_CARD_RANK.join(","),
    card_size: String(cardSize),
  }
  const requests = HOME_CARD_RANK.map((cardId) =>
    cardId === 3103 || cardId === 3104 || cardId === 3106 || cardId === 3107
      ? buildSpecialSubRequest(ctx, clienttime, userid, token, cardId)
      : buildCardSubRequest(ctx, clienttime, userid, token, cardId, cardSize)
  )
  const bodyStr = JSON.stringify({ requests })
  params.signature = buildSignature(params, bodyStr)

  const url = buildUrl(
    "https://gateway.kugou.com/card/v1/pxy/youth_recommend",
    params
  )
  log.info("api", "getHomeCards 请求: userid=", userid, "card_ranks=", HOME_CARD_RANK.length, "card_size=", cardSize)
  try {
    const compressed = zlibCompress(bodyStr)
    const resp = await request(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/json;charset=utf-8",

        "Content-Encoding": "gzip",
        "User-Agent": "IPhone-12440-requestRecSortFirstPage",
        "KG-FAKE": userid,

        "KG-Scene": "concept",
        ...commonHeaders(ctx),
      },
      body: compressed,
    })
    if (!resp.ok) {
      log.warn("api", "getHomeCards HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as {
      status: number
      errcode: number
      data?: {
        responses?: {
          module?: string
          status?: number
          body?: string
        }[]
        card_rank?: number[]
      }
    }
    const responses = json.data?.responses || []
    const cards: HomeCard[] = []
    for (const r of responses) {
      if (r.status !== 200 || !r.body) continue
      const payload = parseCardPayload(r.body)

      const inner = payload.data as {
        song_list?: CardSong[]
        card_info?: CardInfo
        tag_list?: { song_list?: CardSong[]; label_desc?: string }[]
        list?: CardSong[]
      }
      const list =
        inner?.song_list ??
        inner?.tag_list?.[0]?.song_list ??
        inner?.list ??
        []
      if (list.length === 0) continue
      cards.push({
        module: r.module ?? "",
        card: inner?.card_info ?? {},
        songs: list,
      })
    }
    log.info("get_youth_recommend 响应: status=", json.status, "errcode=", json.errcode, "返回卡数=", cards.length)
    return cards
  } catch (e) {
    log.error("api", "getHomeCards 异常:", e)
    return null
  }
}

export async function getCardTracks(
  ctx: DeviceContext,
  userid: string,
  token: string,
  cardId: number,
  pagesize = 30,
  tag = "",
  page = 1
): Promise<CardSong[] | null> {
  const clienttime = String(Math.floor(Date.now() / 1000))
  const params: Record<string, string> = {
    appid: "3114",
    clienttime,
    clientver: "12440",
    dfid: ctx.dfid,
    mid: ctx.mid,
    token,
    userid,
    area_code: "1",
    card_id: String(cardId),
    module_id: "1",
    pagesize: String(pagesize),
    platform: "ios",
    ver: "v2",
  }

  if (page > 1) {
    params.page = String(page)
  }
  const bodyStr = JSON.stringify({ tagid: tag })
  params.signature = buildSignature(params, bodyStr)

  const url = buildUrl(
    "https://gateway.kugou.com/youth/v1/song/single_card_recommend",
    params
  )
  try {
    const resp = await request(url, {
      method: "POST",
      headers: {

        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "IPhone-12440-single_card_recommend",
        "KG-FAKE": userid,
        ...commonHeaders(ctx),
      },
      body: bodyStr,
    })
    if (!resp.ok) {
      log.warn("api", "getCardTracks HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as {
      data?: { song_list?: CardSong[] }
    }
    const list = json.data?.song_list ?? []
    log.info("api", "getCardTracks card_id=", cardId, "tag=", tag || "(默认)", "歌曲数=", list.length)
    return list
  } catch (e) {
    log.error("api", "getCardTracks 异常:", e)
    return null
  }
}

export async function getHomeBanner(
  ctx: DeviceContext,
  userid = "0"
): Promise<HomeBannerItem[] | null> {
  const clienttime = String(Math.floor(Date.now() / 1000))
  const params: Record<string, string> = {
    appid: "3114",
    clienttime,
    clientver: "12440",
    dfid: ctx.dfid,
    mid: ctx.mid,
  }
  const body = {
    userid,
    device: { phonebrand: "iPhone", osversion: "16.6.1", sysmodel: "iPhone 12" },
    networktype: 2,
    mode: "normal",
    plat: 1071,
    operator: 7,
    vip_status: 1,
    clientver: "12440",
    own_ads: {},
    tags: { val30: 328, val21: 0, val12: 1048576, val6: 553648128, val10: 0, val2: 1073742976, val37: 1179648, val28: 0, val19: 0, val7: 1073741824, val35: 25174016, val17: 0, val26: 1073741824, val34: 1179648 },
  }
  const bodyStr = JSON.stringify(body)
  params.signature = buildSignature(params, bodyStr)

  const url = buildUrl(
    "https://gateway.kugou.com/ads.gateway/v2/lite_v_youth_home_banner",
    params
  )
  try {
    const resp = await request(url, {
      method: "POST",
      headers: {

        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "IPhone-12440-lite_v_youth_home_baner",
        "KG-FAKE": userid,
        ...commonHeaders(ctx),
      },
      body: bodyStr,
    })
    if (!resp.ok) {
      log.warn("api", "getHomeBanner HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as {
      status: number
      data?: {
        ads?: { lite_v_youth_home_banner?: HomeBannerItem[] }
      }
    }
    const list = json.data?.ads?.lite_v_youth_home_banner ?? []
    log.info("api", "getHomeBanner 返回: status=", json.status, "banner 数=", list.length)
    return list
  } catch (e) {
    log.error("api", "getHomeBanner 异常:", e)
    return null
  }
}

export interface SpecialCard {

  id: string
  title: string
  cover?: string
  kind: "song" | "h5"

  song?: { musichash: string; albumAudioId: string }

  url?: string
  gSort?: number
}

export async function getSpecialRecommend(
  ctx: DeviceContext,
  userid: string,
  token: string,
  page = 1,
  pagesize = 30
): Promise<SpecialCard[] | null> {
  const clienttime = String(Math.floor(Date.now() / 1000))
  const params: Record<string, string> = {
    appid: "3114",
    clienttime,
    clientver: "12440",
    dfid: ctx.dfid,
    mid: ctx.mid,
  }
  const body = {
    appid: "3114",
    mid: ctx.mid,
    module_id: 1,
    clientver: "12440",
    clienttime,
    pagesize,
    userid,
    special_recommend: {
      sort: "3",
      area_code: "1",
      categoryid: 0,
      withsong: 0,
      is_selected: 0,
      ugc: 1,
      withtag: 1,
    },
    key: "dde4315e6647040b15d30768917def6d",
    platform: "ios",
    req_multi: 1,
    return_min: 5,
    page,
    return_special_flag: 1,
  }
  const bodyStr = JSON.stringify(body)
  params.signature = buildSignature(params, bodyStr)
  const url = buildUrl("https://gateway.kugou.com/specialrec.service/v2/special_recommend", params)
  try {
    const resp = await request(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "IPhone-12440-SpecailChannel",
        "KG-FAKE": userid,
        ...commonHeaders(ctx),
      },
      body: bodyStr,
    })
    if (!resp.ok) {
      log.warn("api", "getSpecialRecommend HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as {
      data?: {
        list?: {
          id?: string
          g_sort?: number
          data?: {
            title?: string
            pic?: string
            target_type?: string
            target?: {
              url?: string
              mixsongid?: number
              musichash?: string
            }
          }
        }[]
      }
    }
    const list = json.data?.list ?? []
    log.info("api", "getSpecialRecommend 返回: ", list.length, "个推荐位")
    return list.map((it) => {
      const d = it.data ?? {}
      const t = d.target ?? {}
      if (d.target_type === "youth_song_play_page" && t.musichash) {
        return {
          id: String(it.id ?? ""),
          title: d.title ?? "推荐单曲",
          cover: d.pic,
          kind: "song" as const,
          song: { musichash: t.musichash, albumAudioId: String(t.mixsongid ?? "") },
          gSort: it.g_sort,
        }
      }
      return {
        id: String(it.id ?? ""),
        title: d.title ?? "运营活动",
        cover: d.pic,
        kind: "h5" as const,
        url: t.url,
        gSort: it.g_sort,
      }
    })
  } catch (e) {
    log.error("api", "getSpecialRecommend 异常:", e)
    return null
  }
}

export async function getRecommendations(
  ctx: DeviceContext,
  userid = "0",
  _token = ""
): Promise<RecommendResult | null> {
  const clienttime = String(Math.floor(Date.now() / 1000))
  const params: Record<string, string> = {
    appid: "3114",
    clientver: "12440",
    clienttime,
    dfid: ctx.dfid,
    mid: ctx.mid,
  }

  const bodyObj = {
    userid,
    appid: "3114",
    client_playlist_flag: 0,
    clienttime,
    playlist_ver: 2,
    mid: ctx.mid,
    vip_type: 6,
    new_sync_point: Math.floor(Date.now() / 1000),
    client_playlist: [{ A: 1, T: 55, C: 1, f: 32, m: 32204446 }],
    action: "login",
    vip_flags: 3,
    recommend_source_locked: "0",
    song_pool_id: 0,
    u_info: "2f2a05fbab07515683e2918300e8da61d8074173f861d801bcc7c967f104398534574eb3743c1b01ef263636e5235e66a271152ba9c55cbfbf54617cb5ceecee537c418f70e75bf457ec6175476b69ef",
    callerid: 0,
    m_type: 1,
    kguid: userid,
    platform: "ios",
    area_code: "1",
    fakem: "cac33f5e6ac6a81ee9b7015b000013515409",
    clientver: "12440",
    dfid: ctx.dfid,
    mode: "normal",
    active_swtich: "on",
    key: "c227ff84a00fb604724a723c642c38ae",
  }
  const bodyStr = JSON.stringify(bodyObj)
  params.signature = buildSignature(params, bodyStr)

  const url = buildUrl(
    "https://gateway.kugou.com/persnfm.service/v2/personal_recommend",
    params
  )

  try {
    const compressed = zlibCompress(bodyStr)
    log.info("api", "getRecommendations 请求: userid=", userid, "压缩前长度=", bodyStr.length, "压缩后长度=", compressed.length)
    const resp = await request(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        mid: ctx.mid,
        dfid: ctx.dfid,
        clienttime,
        "Content-Encoding": "gzip",
        "KG-FAKE": userid,
        "User-Agent": "IPhone-12440-GuessFavorLogin",
        ...commonHeaders(ctx),
      },
      body: compressed,
    })
    if (!resp.ok) {
      log.warn("api", "getRecommendations HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as RecommendResult
    log.info("api", "getRecommendations 响应: status=", json.status, "歌曲数=", json.data?.song_list?.length ?? 0)
    if (!json.data?.song_list) {
      log.warn("api", "getRecommendations 无 song_list，完整响应:", JSON.stringify(json).slice(0, 500))
    }
    return json
  } catch (e) {
    log.error("api", "getRecommendations 异常:", e)
    return null
  }
}

export interface RankSong {
  hash?: string
  hash_320?: string
  songname?: string
  filename?: string
  author_name?: string
  album_id?: number | string
  audio_id?: number | string
  album_audio_id?: number | string
  album_name?: string

  album_sizable_cover?: string
  timelength?: number
  publish_date?: string
  addtime?: string
  authors?: { sizable_avatar?: string; author_name?: string }[]
  trans_obj?: Record<string, unknown>
}

export async function getRankSongs(
  ctx: DeviceContext,
  userid: string,
  token: string,
  rankId: number | string,
  page = 1,
  pagesize = 100
): Promise<{ total: number; songs: RankSong[] } | null> {
  const params = baseParams(ctx, userid, token)
  params.area_code = "1"
  params.page = String(page)
  params.pagesize = String(pagesize)
  params.rank_id = String(rankId)
  params.scence = "1"
  params.signature = buildSignature(params)
  const url = buildUrl("https://gateway.kugou.com/youth/api/rank/v1/song", params)
  log.info("api", "getRankSongs: rank_id=", rankId, "page=", page)
  try {
    const resp = await request(url, {
      headers: {
        "User-Agent": "IPhone-12440-getRankSong",
        "KG-FAKE": userid,
        ...commonHeaders(ctx),
      },
    })
    if (!resp.ok) {
      log.warn("api", "getRankSongs HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as {
      status: number
      total?: number
      data?: RankSong[]
    }
    if (json.status !== 1 || !json.data) {
      log.warn("api", "getRankSongs 异常: status=", json.status)
      return null
    }
    log.info("api", "getRankSongs 返回: total=", json.total, "歌曲数=", json.data.length)
    return { total: json.total ?? json.data.length, songs: json.data }
  } catch (e) {
    log.error("api", "getRankSongs 异常:", e)
    return null
  }
}
