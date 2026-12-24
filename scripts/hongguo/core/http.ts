import { fetch } from "scripting"
import {
  WEB_BASE,
  WEB_USER_AGENT,
  CRAWLER_USER_AGENT,
  REQUEST_TIMEOUT_SECONDS,
} from "./config"
import { extractRouterData, readLoaderEntry, RouterDataError, RouterDataRoot } from "./routerData"
import { parseJsonPreservingIds } from "./json"
import { logDebug, logError } from "./logger"

export class HttpError extends Error {
  readonly status: number

  constructor(message: string, status: number) {
    super(message)
    this.name = "HttpError"
    this.status = status
  }
}

interface RequestOptions {

  asCrawler?: boolean
}

export async function getText(url: string, options: RequestOptions = {}): Promise<string> {
  const userAgent = options.asCrawler ? CRAWLER_USER_AGENT : WEB_USER_AGENT
  const startedAt = Date.now()

  logDebug("http", `GET ${url}${options.asCrawler ? "（Googlebot UA）" : ""}`)

  let response: Awaited<ReturnType<typeof fetch>>
  try {
    response = await fetch(url, {
      headers: {
        "User-Agent": userAgent,
        Referer: `${WEB_BASE}/`,
      },
      timeout: REQUEST_TIMEOUT_SECONDS,
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    logError("http", `GET ${url} 网络失败（${Date.now() - startedAt}ms）:`, error)
    throw new HttpError(`网络请求失败：${message}`, 0)
  }

  if (!response.ok) {
    logError("http", `GET ${url} 返回 HTTP ${response.status}（${Date.now() - startedAt}ms）`)
    throw new HttpError(`请求失败（HTTP ${response.status}）`, response.status)
  }

  const text = await response.text()
  logDebug("http", `GET ${url} 完成 HTTP ${response.status}，${text.length} 字符（${Date.now() - startedAt}ms）`)
  return text
}

export async function fetchLoaderEntry<T>(
  path: string,
  keyPrefix: string,
  options: RequestOptions = {}
): Promise<T> {
  const html = await getText(`${WEB_BASE}${path}`, options)

  let root: RouterDataRoot
  try {
    root = extractRouterData(html)
  } catch (error) {
    if (error instanceof RouterDataError) {
      throw new HttpError(`页面数据解析失败：${error.message}`, 0)
    }
    throw error
  }

  const entry = readLoaderEntry<T | null>(root, keyPrefix)
  if (entry === null || entry === undefined) {
    throw new HttpError("该内容不存在或已下架", 404)
  }

  return entry
}

export async function fetchSuggestJson(url: string): Promise<unknown> {
  const text = await getText(url)
  try {

    return parseJsonPreservingIds(text)
  } catch {
    throw new HttpError("联想接口返回了非 JSON 内容", 0)
  }
}
