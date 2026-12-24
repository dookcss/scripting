import { fetch } from "scripting"
import {
  APP_BASE,
  APP_COMMON_QUERY,
  APP_USER_AGENT,
  MEDIA_USER_AGENT,
  MEDIA_REFERER,
  REQUEST_TIMEOUT_SECONDS,
} from "./config"
import { base64Decode, gzipEncode, popCount, utf8Bytes, utf8String } from "./bytes"
import { signAppRequest } from "./metasec"
import { HttpError } from "./http"
import { getDeviceIdentity, rotateDeviceIdentity } from "./deviceIdentity"
import { logDebug, logError, logInfo, logWarn } from "./logger"

interface VideoDefinition {

  quality_type?: number

  video_meta?: {

    codec_type?: string
    vwidth?: number
    vheight?: number

    bitrate?: number
    size?: number

    duration?: number
  }

  codec_type?: string
  vwidth?: number
  vheight?: number
  bitrate?: number
  size?: number
  duration?: number

  main_url?: string
  backup_url?: string
  backup_url_1?: string
  url_list?: string[]

  spade_a?: string
  kid?: string

  encrypt_info?: {

    spade_a?: string

    kid?: string
  }
}

interface VideoModelPayload {
  video_duration?: number

  video_list?: VideoDefinition[] | Record<string, VideoDefinition>
}

interface MultiVideoModelEntry {

  video_model?: string
  video_width?: number
  video_height?: number
  expire_time?: number
}

class EmptyResponseError extends HttpError {}

async function appPostOnce<T>(path: string, payload: unknown): Promise<T> {
  const startedAt = Date.now()
  const body = gzipEncode(utf8Bytes(JSON.stringify(payload)))
  const base = `${APP_BASE}${path}`
  const identity = getDeviceIdentity()

  const signed = signAppRequest(
    { ...APP_COMMON_QUERY, device_id: identity.deviceId, iid: identity.iid },
    body,
    base,
    { deviceId: identity.deviceId, versionName: APP_COMMON_QUERY.version_name }
  )

  logDebug(
    "app-api",
    `POST ${path} 载荷 ${utf8Bytes(JSON.stringify(payload)).length}B → gzip ${body.length}B，` +
      `khronos=${signed.khronos} gorgon=${signed.headers["x-gorgon"]}`
  )

  let response: Awaited<ReturnType<typeof fetch>>
  try {
    response = await fetch(`${base}?${signed.query}`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Content-Encoding": "gzip",
        Accept: "application/json",
        "User-Agent": APP_USER_AGENT,
        ...signed.headers,
      },
      body,
      timeout: REQUEST_TIMEOUT_SECONDS,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    logError("app-api", `POST ${path} 网络失败（${Date.now() - startedAt}ms）:`, error)
    throw new HttpError(`App 接口请求失败：${message}`, 0)
  }

  if (!response.ok) {
    logError("app-api", `POST ${path} 返回 HTTP ${response.status}（${Date.now() - startedAt}ms）`)
    throw new HttpError(`App 接口返回 HTTP ${response.status}`, response.status)
  }

  const text = await response.text()
  if (!text) {

    logError("app-api", `POST ${path} 返回空响应（${Date.now() - startedAt}ms）`)
    throw new EmptyResponseError(`App 接口返回空响应（${path}）`, 0)
  }

  logDebug("app-api", `POST ${path} 响应 ${text.length} 字符（${Date.now() - startedAt}ms）`)

  let json: { code?: number; message?: string; data?: unknown }
  try {
    json = JSON.parse(text) as { code?: number; message?: string; data?: unknown }
  } catch {
    throw new HttpError(`App 接口返回了非 JSON 内容（${path}）`, 0)
  }

  if (json.code !== 0) {
    logError("app-api", `POST ${path} 业务错误 code=${json.code} ${json.message ?? ""}`)
    throw new HttpError(json.message ?? `App 接口错误（code ${json.code}）`, 0)
  }

  return json.data as T
}

async function appPost<T>(path: string, payload: unknown): Promise<T> {
  try {
    return await appPostOnce<T>(path, payload)
  } catch (error) {
    if (!(error instanceof EmptyResponseError)) throw error

    const identity = rotateDeviceIdentity()
    logWarn(
      "app-api",
      `空响应，已轮换设备身份 device_id=${identity.deviceId.slice(0, 6)}…，重试一次`
    )
    return await appPostOnce<T>(path, payload)
  }
}

export function deriveContentKey(spadeA: string): Uint8Array | null {
  if (!spadeA) return null

  const raw = base64Decode(spadeA)
  if (raw.length < 4) return null

  const tagLength = (raw[0] ^ raw[1] ^ raw[2]) - 48
  const contentLength = raw.length - tagLength - 1
  if (tagLength < 1 || contentLength < 33 || contentLength >= raw.length) return null

  const decoded = new Uint8Array(contentLength)
  let evenPrev = 250
  let oddPrev = 85

  for (let i = 0; i < contentLength; i++) {
    const current = raw[1 + i]
    let previous: number
    if (i % 2 === 0) {
      previous = evenPrev
      evenPrev = current
    } else {
      previous = oddPrev
      oddPrev = current
    }
    decoded[i] = (previous ^ current) - 21 - popCount(i)
  }

  const padding = parseInt(String.fromCharCode(decoded[0]), 36)
  if (Number.isNaN(padding) || contentLength - padding - 1 !== 32) return null

  const keyChars = decoded.slice(1, 33)
  const key = new Uint8Array(16)
  for (let i = 0; i < 16; i++) {
    key[i] = parseInt(utf8String(keyChars.slice(i * 2, i * 2 + 2)), 16)
  }
  return key
}

export interface EncryptedStream {

  url: string

  codec: string
  width: number
  height: number

  duration: number

  size: number

  contentKey: Uint8Array

  kid: string
}

function resolveUrl(value: string | undefined): string {
  const trimmed = (value ?? "").trim()
  if (!trimmed) return ""
  if (/^https?:/i.test(trimmed)) return trimmed

  try {
    const decoded = utf8String(base64Decode(trimmed))
    return /^https?:/i.test(decoded) ? decoded : ""
  } catch {
    return ""
  }
}

function toEncryptedStream(
  definition: VideoDefinition,
  fallbackDuration: number
): EncryptedStream | null {

  const codec = definition.video_meta?.codec_type ?? definition.codec_type ?? ""

  if (codec !== "bytevc1") return null

  const spadeA = definition.encrypt_info?.spade_a ?? definition.spade_a
  if (!spadeA) return null
  const contentKey = deriveContentKey(spadeA)
  if (!contentKey) return null

  const url =
    resolveUrl(definition.main_url) ||
    resolveUrl(definition.backup_url) ||
    resolveUrl(definition.backup_url_1) ||
    resolveUrl(definition.url_list?.[0])
  if (!url) return null

  const durationMs = definition.video_meta?.duration ?? definition.duration

  return {
    url,
    codec,
    width: definition.video_meta?.vwidth ?? definition.vwidth ?? 0,
    height: definition.video_meta?.vheight ?? definition.vheight ?? 0,
    duration: durationMs ? durationMs / 1000 : fallbackDuration,
    size: definition.video_meta?.size ?? definition.size ?? 0,
    contentKey,
    kid: definition.encrypt_info?.kid ?? definition.kid ?? "",
  }
}

function normalizeDefinitions(
  raw: VideoDefinition[] | Record<string, VideoDefinition> | undefined
): VideoDefinition[] {
  if (Array.isArray(raw)) return raw
  if (raw && typeof raw === "object") return Object.values(raw)
  return []
}

export async function fetchEncryptedStreams(videoId: string): Promise<EncryptedStream[]> {
  logDebug("app-api", `取流 videoId=${videoId}`)

  const data = await appPost<Record<string, MultiVideoModelEntry>>(
    "/novel/player/multi_video_model/preload/v1",
    {
      biz_param: { need_all_video_definition: true, video_platform: 1024 },
      dr_scene: "preload",

      mixed_video_id_map: { "1004": [videoId] },
    }
  )

  const embedded = data?.[videoId]?.video_model
  if (!embedded) throw new HttpError("该集暂无可播放内容", 404)

  let payload: VideoModelPayload
  try {
    payload = JSON.parse(embedded) as VideoModelPayload
  } catch {
    throw new HttpError("播放信息解析失败", 0)
  }

  const definitions = normalizeDefinitions(payload.video_list)
  const streams = definitions
    .map(definition => toEncryptedStream(definition, payload.video_duration ?? 0))
    .filter((stream): stream is EncryptedStream => stream !== null)

  logDebug(
    "app-api",
    `取流 videoId=${videoId} 共 ${definitions.length} 档，可解密 ${streams.length} 档` +
      (streams.length > 0
        ? `，最高 ${streams.reduce((top, s) => (s.height > top.height ? s : top)).height}p`
        : "")
  )

  return streams.sort((a, b) => b.height - a.height)
}

export async function downloadStream(url: string): Promise<Uint8Array> {
  const startedAt = Date.now()
  logDebug("media", `开始下载 ${url.slice(0, 120)}`)

  let response: Awaited<ReturnType<typeof fetch>>
  try {
    response = await fetch(url, {
      headers: {
        "User-Agent": MEDIA_USER_AGENT,
        Referer: MEDIA_REFERER,
      },
      timeout: 120,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    logError("media", `下载失败（${Date.now() - startedAt}ms）:`, error)
    throw new HttpError(`媒体下载失败：${message}`, 0)
  }

  if (!response.ok) {
    logError("media", `下载返回 HTTP ${response.status}（${Date.now() - startedAt}ms）`)
    throw new HttpError(`媒体下载返回 HTTP ${response.status}`, response.status)
  }

  const bytes = new Uint8Array(await response.arrayBuffer())
  logInfo(
    "media",
    `下载完成 ${(bytes.length / 1024 / 1024).toFixed(2)} MB，耗时 ${Date.now() - startedAt}ms`
  )
  return bytes
}
