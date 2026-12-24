import { createLogger, newTraceId } from "./logger"
import { fetch } from "scripting"
import { TIMEOUT_SECONDS, UA_DESKTOP, WEB_BASE } from "./config"
import { CookieJar } from "./cookie"

export class NetError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = "NetError"
    this.status = status
  }
}

const log = createLogger("http")

export interface NetOptions {

  traceId?: string
  headers?: Record<string, string>
  referer?: string
  ua?: string
  timeout?: number

  method?: "GET" | "POST"

  jsonBody?: unknown

  manualRedirect?: boolean
  maxRedirects?: number
  jar?: CookieJar | null

  collectRedirects?: boolean
}

export interface NetResult {
  status: number
  url: string
  body: string
  headers: Record<string, string>

  cookies: Array<{ name: string; value: string; domain: string }>

  hops?: string[]
}

const COOKIE_MAX_REDIRECTS = 8

function cookieDomainOf(url: string): string {
  const m = url.match(/^https?:\/\/([^/]+)/i)
  return m ? m[1].replace(/^www\./, "") : ""
}

export async function request(url: string, options: NetOptions = {}): Promise<NetResult> {
  return requestWithLog(url, options, newTraceId("http"))
}

async function requestWithLog(url: string, options: NetOptions, requestId: string): Promise<NetResult> {
  const startedAt = Date.now()
  const context = { requestId, traceId: options.traceId, method: options.method ?? "GET", endpoint: url }
  log.event("debug", "http.started", context)
  try {
    const result = await performRequest(url, options, requestId)
    log.event(result.status >= 400 ? "warn" : "debug", "http.completed", {
      ...context, endpoint: result.url, status: result.status, elapsedMs: Date.now() - startedAt, bodyLength: result.body.length,
    })
    return result
  } catch (error) {
    log.event("warn", "http.failed", { ...context, elapsedMs: Date.now() - startedAt, error })
    throw error
  }
}

async function performRequest(url: string, options: NetOptions, requestId: string): Promise<NetResult> {
  const jar = options.jar === undefined ? CookieJar.load() : options.jar
  const manual = options.manualRedirect !== false
  const maxRedirects = options.maxRedirects ?? COOKIE_MAX_REDIRECTS
  const collected: Array<{ name: string; value: string; domain: string }> = []
  const hops: string[] = []

  let currentUrl = url
  let redirects = 0

  while (true) {
    const headers: Record<string, string> = {
      "User-Agent": options.ua ?? UA_DESKTOP,
      Referer: options.referer ?? `${WEB_BASE}/`,
      ...(options.headers ?? {}),
    }

    const cookieHeader = jar && !jar.isEmpty() ? jar.header() : ""
    if (cookieHeader) headers["Cookie"] = cookieHeader

    const hasBody = options.method === "POST" && options.jsonBody !== undefined
    if (hasBody && !headers["Content-Type"]) headers["Content-Type"] = "application/json"

    let response: Awaited<ReturnType<typeof fetch>>
    try {
      response = await fetch(currentUrl, {
        headers,
        method: options.method ?? "GET",
        ...(hasBody ? { body: JSON.stringify(options.jsonBody) } : {}),
        timeout: options.timeout ?? TIMEOUT_SECONDS,
        handleRedirect: manual ? async () => null : undefined,
      })
    } catch (error) {
      if (jar && collected.length > 0) jar.save()
      const message = error instanceof Error ? error.message : String(error)
      throw new NetError(`网络请求失败：${message}`, 0)
    }

    if (response.cookies && response.cookies.length > 0) {
      for (const c of response.cookies) {
        const domain = c.domain || cookieDomainOf(currentUrl)
        collected.push({ name: c.name, value: c.value, domain })
        if (jar) jar.set(c.name, c.value, domain)
      }
    }

    const location = response.headers.get("location")
    const isRedirect = response.status >= 300 && response.status < 400 && location

    if (manual && isRedirect && redirects < maxRedirects) {
      redirects++
      const nextUrl = location.startsWith("http")
        ? location
        : new URL(location, currentUrl).toString()
      log.event("debug", "http.redirect", { requestId, traceId: options.traceId, status: response.status, hop: redirects, endpoint: nextUrl })
      hops.push(nextUrl)
      currentUrl = nextUrl
      continue
    }

    const body = await response.text()
    const plainHeaders: Record<string, string> = {}
    response.headers.forEach((value, name) => {
      plainHeaders[name.toLowerCase()] = value
    })

    if (jar && jar.hasChanges()) jar.save()

    return {
      status: response.status,
      url: currentUrl,
      body,
      headers: plainHeaders,
      cookies: collected,
      ...(options.collectRedirects ? { hops } : {}),
    }
  }
}

export interface BinaryResult {
  status: number
  data: Data
  cookies: Array<{ name: string; value: string; domain: string }>
}

export async function requestBinary(url: string, options: NetOptions = {}): Promise<BinaryResult> {
  const startedAt = Date.now()
  const fields = { requestId: newTraceId("http"), traceId: options.traceId, endpoint: url, method: "GET" }
  log.event("debug", "http.binary_started", fields)
  try {
    const result = await performBinaryRequest(url, options)
    log.event(result.status >= 400 ? "warn" : "debug", "http.binary_completed", { ...fields, status: result.status, elapsedMs: Date.now() - startedAt })
    return result
  } catch (error) {
    log.event("warn", "http.binary_failed", { ...fields, elapsedMs: Date.now() - startedAt, error })
    throw error
  }
}

async function performBinaryRequest(url: string, options: NetOptions): Promise<BinaryResult> {
  const jar = options.jar === undefined ? null : options.jar

  const headers: Record<string, string> = {
    "User-Agent": options.ua ?? UA_DESKTOP,
    Referer: options.referer ?? `${WEB_BASE}/`,
    ...(options.headers ?? {}),
  }
  if (jar && !jar.isEmpty()) headers["Cookie"] = jar.header()

  const response = await fetch(url, {
    headers,
    timeout: options.timeout ?? TIMEOUT_SECONDS,
    handleRedirect: async () => null,
  })

  const collected: Array<{ name: string; value: string; domain: string }> = []
  if (response.cookies) {
    for (const c of response.cookies) {
      const domain = c.domain || cookieDomainOf(url)
      collected.push({ name: c.name, value: c.value, domain })
      if (jar) jar.set(c.name, c.value, domain)
    }
  }

  return { status: response.status, data: await response.data(), cookies: collected }
}

export async function requestJSON<T>(url: string, options: NetOptions = {}): Promise<T> {
  const requestId = newTraceId("http")
  const result = await requestWithLog(url, {
    ...options,
    headers: { Accept: "application/json, text/plain, */*", ...(options.headers ?? {}) },
  }, requestId)
  try {
    return JSON.parse(result.body) as T
  } catch (_) {

    log.event("warn", "http.invalid_json", { requestId, traceId: options.traceId, status: result.status, bodyLength: result.body.length })
    throw new NetError(`响应不是合法 JSON（HTTP ${result.status}，${result.body.length} 字符）`, result.status)
  }
}

export function qs(params: Record<string, string | number | undefined>): string {
  return Object.keys(params)
    .filter(key => params[key] !== undefined)
    .map(key => `${encodeURIComponent(key)}=${encodeURIComponent(String(params[key]))}`)
    .join("&")
}
