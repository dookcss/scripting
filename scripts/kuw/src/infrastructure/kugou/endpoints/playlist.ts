import { request } from "../../network/request"
import { buildSignature, baseParams, buildUrl, DeviceContext } from "../sign"
import { aesCbcEncryptZeroPad, aesCbcDecryptZeroPad } from "../aes"
import { md5 } from "../device"
import {
  commonHeaders,
  cloudlistHeaders,
  cloudlistDevId,
  cloudlistKeyParam,
  cloudlistPParam,
  cloudlistBodyKeyIv,
  base64ToBytes,
} from "./common"
import { log } from "../../../core/logging/logger"

export interface KugouPlaylist {
  list_create_listid: number
  list_create_gid: string
  name: string
  is_def: number
  create_time: number
  update_time: number

  music_count?: number

  pic?: string

  listid?: number
}

export interface KugouPlaylistsResult {
  status: number
  error_code: number
  data?: {
    info: (KugouPlaylist & {

      m_count?: number
      count?: number
    })[]
  }
}

export interface KugouTrackItem {
  hash: string
  filename: string
  singerinfo: { name: string; id: number }[]
  album_id: string

  audio_id?: string | number
  name?: string
  timelen: number
  trans_param?: {
    union_cover?: string
  }
}

export interface KugouPlaylistTracksResult {
  status: number
  error_code: number
  data?: {
    count: number
    info: KugouTrackItem[]
  }
}

export interface PlayHistoryItem {
  hash: string
  mixsongid: number

  ot: number
  filename?: string
  info?: {
    name?: string
    singername?: string
    cover?: string
  }
}

export interface PlayHistoryResult {
  status: number
  error_code: number
  data?: {
    userid: number
    has_more: number
    songs: PlayHistoryItem[]
  }
}

export async function getUserPlaylists(
  ctx: DeviceContext,
  userid: string,
  token: string
): Promise<KugouPlaylist[]> {
  const params = baseParams(ctx, userid, token)
  params.last_area = "gztx"
  params.last_time = String(Math.floor(Date.now() / 1000))

  const bodyObj = {
    userid: Number(userid),
    token: token,
    type: "2",
    page: 1,
    pagesize: 300,
    support_set: 0,
    support_per: 0,
    support_theme: 0,
    support_pub: 0,
  }
  const bodyStr = JSON.stringify(bodyObj)
  params.signature = buildSignature(params, bodyStr)

  const url = buildUrl(
    "https://gateway.kugou.com/cloudlist.service/v7/get_all_list",
    params
  )

  try {
    log.info("api", "getUserPlaylists 请求: userid=", userid)
    const resp = await request(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...cloudlistHeaders(ctx) },
      body: bodyStr,
    })
    if (!resp.ok) {
      log.warn("api", "getUserPlaylists HTTP", resp.status)
      return []
    }
    const json = (await resp.json()) as KugouPlaylistsResult

    const info = (json.data?.info || []).map((pl) => ({
      ...pl,
      music_count: pl.music_count ?? pl.m_count ?? pl.count ?? 0,
    }))
    log.info("api", "getUserPlaylists 结果: status=", json.status, "error_code=", json.error_code, "歌单数=", info.length)
    return info
  } catch (e) {
    log.error("api", "getUserPlaylists 异常:", e)
    return []
  }
}

export async function getPlaylistTracks(
  ctx: DeviceContext,
  listid: number,
  userid: string,
  token: string,
  gid?: string
): Promise<KugouTrackItem[]> {
  const bodyStr = JSON.stringify({
    listid: listid,
    show_relate_goods: 1,
    userid: userid,
    area_code: "1",
    allplatform: 1,
    pagesize: 300,
    type: 0,
    page: 1,
    token: token,
  })

  const requestOnce = async (listidParam: number): Promise<KugouTrackItem[]> => {
    const params = baseParams(ctx, userid, token)

    params.last_area = "gztx"
    params.last_time = String(Math.floor(Date.now() / 1000))
    params.signature = buildSignature(params, bodyStr)

    const url = buildUrl(
      "https://gateway.kugou.com/cloudlist.service/v3/get_list_all_file",
      params
    )

    try {
      log.info("api", "getPlaylistTracks 请求: listid=", listidParam)
      const resp = await request(url, {
        method: "POST",
        headers: { "Content-Type": "application/json", ...cloudlistHeaders(ctx) },
        body: bodyStr,
      })
      if (!resp.ok) {
        log.warn("api", "getPlaylistTracks HTTP", resp.status)
        return []
      }
      const json = (await resp.json()) as KugouPlaylistTracksResult
      log.info("api", "getPlaylistTracks 结果: status=", json.status, "error_code=", json.error_code, "歌曲数=", json.data?.info?.length ?? 0)
      return json.data?.info || []
    } catch (e) {
      log.error("api", "getPlaylistTracks 异常:", e)
      return []
    }
  }

  const songs = await requestOnce(listid)

  if (songs.length === 0 && gid) {
    const parts = String(gid).split("_")
    const gidListId = parts.length >= 4 && parts[3] !== "" ? Number(parts[3]) : NaN
    if (Number.isFinite(gidListId) && gidListId !== listid) {
      log.warn("api", "getPlaylistTracks 用 gid 第4段重试: listid=", gidListId, "gid=", gid)
      return requestOnce(gidListId)
    }
  }
  return songs
}

export async function getPlayHistory(
  ctx: DeviceContext,
  userid: string,
  token: string,
  type = "1"
): Promise<PlayHistoryItem[]> {
  const params = baseParams(ctx, userid, token)
  params.type = type
  params.signature = buildSignature(params)

  const url = buildUrl(
    "https://gateway.kugou.com/playhistory/youth/v1/get_songs",
    params
  )
  try {
    log.info("api", "getPlayHistory 请求: userid=", userid, "type=", type)
    const resp = await request(url, { headers: commonHeaders(ctx) })
    if (!resp.ok) {
      log.warn("api", "getPlayHistory HTTP", resp.status)
      return []
    }
    const json = (await resp.json()) as PlayHistoryResult
    const songs = json.data?.songs || []
    log.info("api", "getPlayHistory 结果: status=", json.status, "error_code=", json.error_code, "条数=", songs.length, "has_more=", json.data?.has_more)
    return songs
  } catch (e) {
    log.error("api", "getPlayHistory 异常:", e)
    return []
  }
}

export interface SpecialPlaylistSong {
  hash: string
  audio_id: number
  mixsongid: number
  add_mixsongid: number
  name: string
  timelen: number
  size: number
  extname: string
  singerinfo: Array<{ name: string; id: number }>
  albuminfo: { name: string; id: number }
  trans_param: { union_cover?: string; cid?: number; hash_multitrack?: string }
  album_id: string
  sort: number
}

export interface SpecialPlaylistInfo {
  name: string
  pic: string
  intro: string
  list_create_username: string
  list_create_userid: number
  specialid: number
  global_collection_id: string
  list_create_listid?: number
  count: number
  tags: string
  collect_total: number
}

export async function getSpecialPlaylistTracks(
  ctx: DeviceContext,
  globalCollectionId: string,
  creatorUserId: string | number,
  specialId = 0,
  beginIdx = 0,
  pagesize = 100
): Promise<{ info: SpecialPlaylistInfo | null; songs: SpecialPlaylistSong[]; total: number } | null> {
  const params: Record<string, string> = {
    algo_sort: "0",
    appid: "3114",
    begin_idx: String(beginIdx),
    clientver: "12440",
    global_collection_id: globalCollectionId,
    mode: "1",
    pagesize: String(pagesize),
    specialid: String(specialId),
    userid: String(creatorUserId),
  }
  params.signature = buildSignature(params)
  const url = buildUrl("https://gateway.kugou.com/pubsongs/v2/get_other_list_file_nofilt", params)
  log.info("api", "getSpecialPlaylistTracks: gid=", globalCollectionId, "begin_idx=", beginIdx)
  try {
    const resp = await request(url, {
      headers: {
        "User-Agent": "IPhone-12440-CloudPlayList",
        "KG-FAKE": String(creatorUserId),
        ...commonHeaders(ctx),
      },
    })
    if (!resp.ok) {
      log.warn("api", "getSpecialPlaylistTracks HTTP", resp.status)
      return null
    }
    const rawText = await resp.text()

    let json: {
      error_code?: number
      data?: {
        count?: number
        list_info?: SpecialPlaylistInfo
        songs?: SpecialPlaylistSong[]
      }
    }
    try {
      const b64 = rawText.replace(/-/g, "+").replace(/_/g, "/")
      const bin = atob(b64)
      const bytes = new Uint8Array(bin.length)
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i)
      json = JSON.parse(new TextDecoder().decode(bytes))
    } catch {
      json = JSON.parse(rawText)
    }
    const data = json.data
    const songs = data?.songs ?? []
    const info = data?.list_info ?? null
    log.info("api", "getSpecialPlaylistTracks 返回:", songs.length, "首, total=", data?.count)
    return { info, songs, total: data?.count ?? songs.length }
  } catch (e) {
    log.error("api", "getSpecialPlaylistTracks 异常:", e)
    return null
  }
}

export async function getCollectStatus(
  ctx: DeviceContext,
  userid: string,
  listCreateUserId: string,
  listCreateListId: string | number,
  listCreateGid: string
): Promise<{ total: number; isCollected: boolean } | null> {

  const gidParts = String(listCreateGid || "").split("_")
  const listId = gidParts.length >= 4 && gidParts[3] !== "" ? gidParts[3] : String(listCreateListId)
  const params: Record<string, string> = {
    appid: "3114",
    clientver: "12440",
    mid: ctx.mid,
    userid,
    source: "1",
    list_create_userid: listCreateUserId,
    list_create_listid: listId,
    list_create_gid: listCreateGid,
  }
  const url = buildUrl("https://gateway.kugou.com/cloudlist.service/v1/get_song_collect_status", params)
  const clienttimeMs = Date.now()
  try {
    const resp = await request(url, {
      headers: {
        "User-Agent": "IPhone-12440-CloudPlayList",
        "KG-FAKE": userid,
        "KG-DEVID": cloudlistDevId(ctx),
        "KG-CLIENTTIMEMS": String(clienttimeMs),
        "KG-THash": "000000010d42c314",
        ...commonHeaders(ctx),
      },
    })
    if (!resp.ok) return null
    const json = (await resp.json()) as {
      status?: number
      data?: { total?: number; is_collected?: number }
    }
    log.info("api", "getCollectStatus:", listCreateGid, "is_collected=", json.data?.is_collected, "total=", json.data?.total)
    return {
      total: json.data?.total ?? 0,
      isCollected: json.data?.is_collected === 1,
    }
  } catch (e) {
    log.warn("api", "getCollectStatus 异常:", e)
    return null
  }
}

export async function cloudlistGetVersion(
  ctx: DeviceContext,
  userid: string
): Promise<{ status?: number; error_code?: number } | null> {
  const clienttime = String(Math.floor(Date.now() / 1000))
  const params: Record<string, string> = {
    appid: "3114",
    clientver: "12440",
    mid: ctx.mid,
    clienttime,
    key: cloudlistKeyParam(clienttime),
    p: cloudlistPParam(clienttime),
  }
  const url = buildUrl("https://gateway.kugou.com/cloudlist.service/v1/get_version", params)
  const clienttimeMs = Date.now()
  try {
    const resp = await request(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "IPhone-12440-CloudPlayList",
        "KG-FAKE": userid,
        "KG-DEVID": cloudlistDevId(ctx),
        "KG-CLIENTTIMEMS": String(clienttimeMs),
        "KG-THash": "000000010d42c880",
        ...commonHeaders(ctx),
      },
      body: "",
    })
    const raw = await resp.text()
    log.info("api", "cloudlistGetVersion 诊断: http=", resp.status, "len=", raw.length, "前40=", raw.substring(0, 40))
    if (!resp.ok) return null

    try {
      const { key: bodyKey, iv: bodyIv } = cloudlistBodyKeyIv(clienttime)
      const ct = base64ToBytes(raw)
      const plainText = aesCbcDecryptZeroPad(ct, bodyKey, bodyIv)
      const json = JSON.parse(plainText) as { status?: number; error_code?: number }
      log.info("api", "cloudlistGetVersion 解密成功: status=", json.status, "error_code=", json.error_code)
      return json
    } catch {

      try {
        return JSON.parse(raw) as { status?: number; error_code?: number }
      } catch {
        return null
      }
    }
  } catch (e) {
    log.warn("api", "cloudlistGetVersion 异常:", e)
    return null
  }
}

export async function collectPlaylist(
  ctx: DeviceContext,
  userid: string,
  token: string,
  info: {
    list_create_userid: number | string
    list_create_listid: number | string
    list_create_gid: string
    name: string
    source?: number
    type?: number
    total_ver?: number
  }
): Promise<{ listid?: number; status?: number; error_code?: number } | null> {
  const clienttime = String(Math.floor(Date.now() / 1000))
  const { key: bodyKey, iv: bodyIv } = cloudlistBodyKeyIv(clienttime)

  const gidParts = String(info.list_create_gid || "").split("_")
  const listCreateListId =
    gidParts.length >= 4 && gidParts[3] !== ""
      ? Number(gidParts[3])
      : Number(info.list_create_listid)

  const plain = JSON.stringify({
    source: info.source ?? 1,
    list_create_gid: info.list_create_gid,
    list_create_userid: Number(info.list_create_userid),
    type: info.type ?? 1,
    list_create_listid: listCreateListId,
    name: info.name,
    total_ver: info.total_ver ?? 0,
  })
  const bodyBytes = aesCbcEncryptZeroPad(plain, bodyKey, bodyIv)

  let bodyB64 = ""
  for (let i = 0; i < bodyBytes.length; i += 3) {
    const a = bodyBytes[i]
    const b = i + 1 < bodyBytes.length ? bodyBytes[i + 1] : 0
    const c = i + 2 < bodyBytes.length ? bodyBytes[i + 2] : 0
    bodyB64 += "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"[a >> 2]
    bodyB64 += "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"[((a & 3) << 4) | (b >> 4)]
    bodyB64 += i + 1 < bodyBytes.length ? "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"[((b & 15) << 2) | (c >> 6)] : "="
    bodyB64 += i + 2 < bodyBytes.length ? "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"[c & 63] : "="
  }

  const params: Record<string, string> = {
    appid: "3114",
    clienttime,
    clientver: "12440",
    dfid: ctx.dfid,
    mid: ctx.mid,
    p: cloudlistPParam(clienttime),
  }
  params.signature = buildSignature(params, bodyB64)
  const url = buildUrl("https://gateway.kugou.com/cloudlist.service/v3/add_list", params)
  const clienttimeMs = Date.now()
  log.info("api", "collectPlaylist:", info.name, "clienttime=", clienttime, "p=", params.p.substring(0, 24), "…", "bodyB64Len=", bodyB64.length)
  try {
    const resp = await request(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "IPhone-12440-CloudPlayList",
        "Accept": "*/*",
        "Accept-Language": "zh-Hans-CN;q=1, en-CN;q=0.9",
        "KG-FAKE": userid,

        "KG-DEVID": cloudlistDevId(ctx),
        "KG-CLIENTTIMEMS": String(clienttimeMs),
        "KG-THash": "000000010d42c880",
        ...commonHeaders(ctx),
      },
      body: bodyB64,
    })
    if (!resp.ok) {
      log.warn("api", "collectPlaylist HTTP", resp.status)
      return null
    }
    const raw = await resp.text()
    log.info("api", "collectPlaylist 响应: len=", raw.length, "前40=", raw.substring(0, 40))
    let json: { data?: { info?: { listid?: number } }; status?: number; error_code?: number }

    try {
      json = JSON.parse(raw)
    } catch {

      try {
        const ct = base64ToBytes(raw)
        const plainText = aesCbcDecryptZeroPad(ct, bodyKey, bodyIv)
        json = JSON.parse(plainText)
      } catch (e2) {
        log.error("api", "collectPlaylist 响应解密失败:", e2, "raw=", raw.substring(0, 100))
        return null
      }
    }
    log.info("api", "collectPlaylist 返回: status=", json.status, "error_code=", json.error_code, "listid=", json.data?.info?.listid)
    return {
      listid: json.data?.info?.listid,
      status: json.status,
      error_code: json.error_code,
    }
  } catch (e) {
    log.error("api", "collectPlaylist 异常:", e)
    return null
  }
}

export interface PlayHistoryUploadSong {

  ot: number

  op: number

  mxid: number

  pc: number
}

export async function uploadPlayHistory(
  ctx: DeviceContext,
  userid: string,
  token: string,
  songs: PlayHistoryUploadSong[]
): Promise<boolean> {
  if (!userid || !token || songs.length === 0) return false
  const clienttime = String(Math.floor(Date.now() / 1000))
  const params: Record<string, string> = {
    appid: "3114",
    clienttime,
    clientver: "12440",
    dfid: ctx.dfid,
    mid: ctx.mid,
  }
  const body = { userid, type: 1, token, songs }
  const bodyStr = JSON.stringify(body)
  params.signature = buildSignature(params, bodyStr)
  const url = buildUrl("https://gateway.kugou.com/playhistory/youth/v1/upload_songs", params)
  try {
    const resp = await request(url, {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "IPhone-12440-upload_songs",
        "KG-FAKE": userid,
        ...commonHeaders(ctx),
      },
      body: bodyStr,
    })
    if (!resp.ok) {
      log.warn("api", "uploadPlayHistory HTTP", resp.status)
      return false
    }
    const json = (await resp.json()) as { status?: number; error_code?: number }
    const ok = json.status === 1
    log.info("api", "uploadPlayHistory: status=", json.status, "error_code=", json.error_code, "songs=", songs.length)
    return ok
  } catch (e) {
    log.error("api", "uploadPlayHistory 异常:", e)
    return false
  }
}
