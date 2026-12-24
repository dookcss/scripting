import { MUSICU_SIGN, MUSICU_URL } from "./config"
import { CookieJar } from "./cookie"
import { qs, requestJSON } from "./http"
import { createLogger, newTraceId } from "./logger"

const log = createLogger("rpc")

export class ApiError extends Error {
  constructor(message: string, readonly code: number) {
    super(message)
    this.name = "ApiError"
  }
}

const LOGIN_EXPIRED_CODE = 1000
const LOGIN_REQUIRED_CODE = -1000

export function isLoginExpiredError(error: unknown): boolean {
  return error instanceof ApiError && (error.code === LOGIN_EXPIRED_CODE || error.code === LOGIN_REQUIRED_CODE)
}

export function requireRecord(value: unknown, context: string): Record<string, unknown> {
  if (!value || typeof value !== "object" || Array.isArray(value)) throw new ApiError(`${context}格式无效`, -1)
  return value as Record<string, unknown>
}

export function readResponseCode(value: unknown): number | null {
  if (typeof value !== "number" && (typeof value !== "string" || !/^-?\d+$/.test(value))) return null
  const code = Number(value)
  return Number.isSafeInteger(code) ? code : null
}

function requireSuccess(value: unknown, context: string): void {
  const code = readResponseCode(value)
  if (code === null) throw new ApiError(`${context}缺少有效状态码`, -1)
  if (code !== 0) throw new ApiError(`${context}返回 code=${code}`, code)
}

export function readMusicuBlock(response: unknown, key: string): Record<string, unknown> {
  const root = requireRecord(response, "musicu 响应")
  requireSuccess(root.code, "musicu 顶层")
  const block = requireRecord(root[key], `musicu ${key}`)
  requireSuccess(block.code, `musicu ${key}`)
  return requireRecord(block.data, `musicu ${key}.data`)
}

export function buildComm(jar: CookieJar): Record<string, unknown> {
  return { uin: jar.uin() || "0", format: "json", ct: 24, cv: 0, platform: "yqq.json", needNewCode: 0 }
}

type SessionRenewHandler = (jar: CookieJar) => Promise<boolean>
let expiredRenewHandler: SessionRenewHandler | null = null

export function registerExpiredRenewHandler(handler: SessionRenewHandler): void {
  expiredRenewHandler = handler
}

export async function musicu<T = any>(
  module: string,
  method: string,
  param: Record<string, unknown>,
  jar: CookieJar = CookieJar.load(),
  traceId = newTraceId("rpc"),
  allowAutoRenew = true,
): Promise<T> {
  const payload = { comm: buildComm(jar), req_0: { module, method, param }, loginUin: jar.uin() || "0" }
  const url = `${MUSICU_URL}?${qs({ format: "json", sign: MUSICU_SIGN, data: JSON.stringify(payload) })}`
  const startedAt = Date.now()
  try {
    const response = await requestJSON<unknown>(url, { jar, traceId })
    const data = readMusicuBlock(response, "req_0")
    log.event("debug", "rpc.completed", { traceId, module, method, elapsedMs: Date.now() - startedAt })
    return data as T
  } catch (error) {
    if (allowAutoRenew && expiredRenewHandler && isLoginExpiredError(error) && jar.hasLogin() && jar.isCurrentSession()) {
      const renewed = await expiredRenewHandler(jar).catch(() => false)
      if (renewed) {
        const freshJar = CookieJar.load()
        if (freshJar.hasLogin()) {
          return musicu<T>(module, method, param, freshJar, traceId, false)
        }
      }
    }
    log.event("warn", "rpc.failed", { traceId, module, method, error })
    throw error
  }
}

export function secureUrl(url: string): string {
  if (!url) return ""
  return url.startsWith("http://") ? `https://${url.slice(7)}` : url
}

export function coverUrl(albumMid: string): string {
  return albumMid ? `https://y.gtimg.cn/music/photo_new/T002R300x300M000${albumMid}.jpg` : ""
}
