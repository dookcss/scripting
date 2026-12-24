import { request } from "../../network/request"
import { buildSignature, baseParams, buildUrl, DeviceContext } from "../sign"
import { trackerKey, md5 } from "../device"
import { commonHeaders, decodeBase64 } from "./common"
import { log } from "../../../core/logging/logger"

export interface PlayUrlResult {
  status: number
  hash: string
  url: string[]
}

export interface LyricsResult {
  status: number
  fmt: string
  content: string
}

export interface AuthInfo {
  hash: string
  mixsongid: string
  module_id: number
  auth: string
  open_time: number
}

export interface AuthListResult {
  status: number
  error_code: number
  data?: AuthInfo[]
}

export interface DownloadQuota {

  consume: number

  total: number

  remain: number
}

export async function getLyricsMetaByHash(
  ctx: DeviceContext,
  hash: string
): Promise<{ id: string; accesskey: string } | null> {

  const params: Record<string, string> = {
    appid: "3114",
    clientver: "12440",
    keyword: "",
    duration: "0",
    lrctxt: "1",
    man: "no",
    hash: hash.toLowerCase(),
  }
  params.signature = buildSignature(params)
  const url = buildUrl("https://lyrics2.kugou.com/v1/search", params)
  try {
    const resp = await request(url, { headers: commonHeaders(ctx) })
    if (!resp.ok) {
      log.warn("api", "歌词反查 HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as {
      status: number
      candidates?: { id?: string; accesskey?: string }[]
    }
    const c = json.candidates?.[0]
    if (!c?.id || !c?.accesskey) {
      log.warn("api", "歌词元数据反查失败: hash=", hash.slice(0, 12), "…", "候选数=", json.candidates?.length ?? 0)
      return null
    }
    log.info("api", "歌词元数据反查成功: hash=", hash.slice(0, 12), "…", "lyricId=", c.id, "accesskey=", c.accesskey.slice(0, 8), "…")
    return { id: c.id, accesskey: c.accesskey }
  } catch (e) {
    log.error("api", "歌词元数据反查异常:", e)
    return null
  }
}

export async function getPlayUrl(
  ctx: DeviceContext,
  hash: string,
  albumAudioId: string,
  quality: "128" | "320" | "high" | "flac" = "320",
  userid = "0",
  token = "",
  tracker?: { auth?: string; module_id?: number; open_time?: string }
): Promise<PlayUrlResult | null> {
  return getTrackerUrl(ctx, hash, albumAudioId, quality, userid, token, "play", tracker)
}

export async function getDownloadUrl(
  ctx: DeviceContext,
  hash: string,
  albumAudioId: string,
  quality: "128" | "320" | "high" | "flac" = "320",
  userid = "0",
  token = "",
  albumId?: string | number
): Promise<PlayUrlResult | null> {
  return getTrackerUrl(ctx, hash, albumAudioId, quality, userid, token, "download", undefined, albumId)
}

async function getTrackerUrl(
  ctx: DeviceContext,
  hash: string,
  albumAudioId: string,
  quality: "128" | "320" | "high" | "flac",
  userid: string,
  token: string,
  behavior: "play" | "download",
  tracker?: { auth?: string; module_id?: number; open_time?: string },
  albumId?: string | number
): Promise<PlayUrlResult | null> {
  const params = baseParams(ctx, userid, token)

  params.hash = hash.toLowerCase()
  params.album_audio_id = albumAudioId
  params.quality = quality
  params.behavior = behavior

  params.pid = "412"
  params.pidversion = "3001"
  params.cmd = "26"
  params.area_code = "1"
  params.kcard = "0"
  params.mtype = "3"

  params.need_m = "0"
  params.need_ogg = "0"
  params.page_id = "1006"
  params.ppage_id = "866776017"
  params.ptype = "0"
  params.version = "12440"
  params.vipType = "6"

  if (behavior === "download") {
    params.vipdl = "1"
  }

  if (tracker?.auth) params.auth = tracker.auth
  if (tracker?.module_id !== undefined) params.module_id = String(tracker.module_id)
  if (tracker?.open_time) params.open_time = tracker.open_time
  if (albumId !== undefined) params.album_id = String(albumId)

  params.key = trackerKey(hash.toLowerCase(), ctx.mid, userid)
  params.signature = buildSignature(params)

  const url = buildUrl("https://gateway.kugou.com/tracker/v5/url", params)
  log.info("api", "getTrackerUrl hash=", params.hash, "album_audio_id=", params.album_audio_id, "quality=", quality, "behavior=", behavior, "userid=", userid)
  log.debug("api", "getTrackerUrl url=", url)
  try {
    const resp = await request(url, { headers: commonHeaders(ctx) })
    if (!resp.ok) {
      log.warn("api", "getTrackerUrl HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as PlayUrlResult
    log.info("api", "getTrackerUrl 响应: status=", json.status, "url数=", json.url?.length ?? 0)
    if (json.url && json.url.length > 0) {
      log.info("api", "getTrackerUrl 首个直链:", json.url[0].slice(0, 150))
    } else {
      log.warn("api", "getTrackerUrl 未返回直链，完整响应:", JSON.stringify(json).slice(0, 500))
    }
    return json
  } catch (e) {
    log.error("api", "getTrackerUrl 异常:", e)
    return null
  }
}

export async function getRemainQuota(
  ctx: DeviceContext,
  userid: string,
  token: string
): Promise<DownloadQuota | null> {
  const body = {
    vip: 6,
    appid: "3114",
    userid,
    clientver: "12440",
    token,
  }
  const bodyStr = JSON.stringify(body)
  try {
    const resp = await request("http://media.store.kugou.com/v1/get_remain_quota", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "IPhone-12440-KGQueryRemainVipCombo",
        "KG-FAKE": userid,
        ...commonHeaders(ctx),
      },
      body: bodyStr,
    })
    if (!resp.ok) {
      log.warn("api", "getRemainQuota HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as {
      status: number
      data?: { consume?: number; total?: number; remain?: number }
    }
    if (json.status !== 1 || !json.data) {
      log.warn("api", "getRemainQuota 异常: status=", json.status)
      return null
    }
    log.info("api", "getRemainQuota: 已用=", json.data.consume, "总数=", json.data.total, "剩余=", json.data.remain)
    return {
      consume: json.data.consume ?? 0,
      total: json.data.total ?? 0,
      remain: json.data.remain ?? 0,
    }
  } catch (e) {
    log.error("api", "getRemainQuota 异常:", e)
    return null
  }
}

export async function buyResVip(
  ctx: DeviceContext,
  userid: string,
  token: string,
  track: { hash: string; albumAudioId: string; albumId?: string | number; title: string; artist: string },
  id: number | string
): Promise<boolean> {
  const body = {
    userid,
    time: Math.floor(Date.now() / 1000),
    lists: [
      {
        album_id: track.albumId !== undefined ? String(track.albumId) : "",
        hash: track.hash.toUpperCase(),
        modleID: 0,
        id,
        album_audio_id: Number(track.albumAudioId) || 0,
        type: "audio",
        name: encodeURIComponent(`${track.artist} - ${track.title}`),
      },
    ],
    clientver: "12440",
    vip: 6,
    token,
    num: 1,
    appid: "3114",
  }
  const bodyStr = JSON.stringify(body)
  try {
    const resp = await request("http://media.store.kugou.com/v1/buy_res_vip", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded",
        "User-Agent": "IPhone-12440-KGBuyUseVipCombo",
        "KG-FAKE": userid,
        ...commonHeaders(ctx),
      },
      body: bodyStr,
    })
    if (!resp.ok) {
      log.warn("api", "buyResVip HTTP", resp.status)
      return false
    }
    const json = (await resp.json()) as { status: number; error_code?: number; message?: string }
    const ok = json.status === 1
    log.info("api", "buyResVip: status=", json.status, "error_code=", json.error_code, "message=", json.message)
    return ok
  } catch (e) {
    log.error("api", "buyResVip 异常:", e)
    return false
  }
}

export async function getLyrics(
  ctx: DeviceContext,
  id: string,
  accesskey: string,
  fmt: "krc" | "lrc" = "lrc"
): Promise<LyricsResult | null> {

  const params: Record<string, string> = {
    appid: "3114",
    clientver: "12440",
    id,
    accesskey,
    fmt,
    client: "mobi",
    ver: "1",
  }
  params.signature = buildSignature(params)

  const url = buildUrl("http://lyrics2.kugou.com/download", params)
  log.info("api", "getLyrics id=", id, "accesskey=", accesskey.slice(0, 8), "…", "fmt=", fmt)
  try {
    const resp = await request(url, { headers: commonHeaders(ctx) })
    if (!resp.ok) {
      log.warn("api", "getLyrics HTTP", resp.status)
      return null
    }
    const json = (await resp.json()) as LyricsResult
    log.debug("api", "getLyrics 响应: status=", json.status, "content长度=", json.content?.length ?? 0)
    return json
  } catch (e) {
    log.error("api", "getLyrics 异常:", e)
    return null
  }
}

export async function getAuthList(
  ctx: DeviceContext,
  userid: string,
  token: string,
  songs: { hash: string; mixsongid: string }[]
): Promise<AuthInfo[]> {
  if (songs.length === 0) return []
  const params = baseParams(ctx, userid, token)
  const bodyObj = {
    data: songs.map((s) => ({
      hash: s.hash.toLowerCase(),
      mixsongid: s.mixsongid,
    })),
  }
  const bodyStr = JSON.stringify(bodyObj)
  params.signature = buildSignature(params, bodyStr)

  const url = buildUrl(
    "https://gateway.kugou.com/youth/api/song/v1/get_auth_list",
    params
  )

  try {
    log.info("api", "getAuthList 请求: 歌曲数=", songs.length, "userid=", userid)
    const resp = await request(url, {
      method: "POST",
      headers: { "Content-Type": "application/json", ...commonHeaders(ctx) },
      body: bodyStr,
    })
    if (!resp.ok) {
      log.warn("api", "getAuthList HTTP", resp.status)
      return []
    }
    const json = (await resp.json()) as AuthListResult
    const list = json.data || []
    log.info("api", "getAuthList 结果: status=", json.status, "error_code=", json.error_code, "鉴权数=", list.length)
    if (list.length === 0) {
      log.warn("api", "getAuthList 无数据，完整响应:", JSON.stringify(json).slice(0, 500))
    }
    return list
  } catch (e) {
    log.error("api", "getAuthList 异常:", e)
    return []
  }
}

export function decodeLyricsContent(content: string): string {
  try {

    const raw = typeof atob === "function" ? atob(content) : decodeBase64(content)

    let text: string
    try {
      text = decodeURIComponent(escape(raw))
    } catch (e) {
      log.warn("api", "歌词 UTF-8 解码失败，返回原始字节串:", e)
      text = raw
    }

    if (text.charCodeAt(0) === 0xfeff) {
      text = text.slice(1)
    }
    return text
  } catch (e) {
    log.warn("api", "歌词 Base64 解码失败:", e)
    return ""
  }
}
