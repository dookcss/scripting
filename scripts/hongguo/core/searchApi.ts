import { fetch } from "scripting"
import { getDeviceIdentity, rotateDeviceIdentity } from "./deviceIdentity"
import { signAppRequest } from "./metasec"
import { HttpError } from "./http"
import { parseJsonPreservingIds } from "./json"
import { logDebug, logWarn } from "./logger"
import type { SearchData, SearchResultItem, SeriesCard } from "./types"

const SEARCH_BASE = "https://api5-normal-sinfonlinea.fqnovel.com/reading/bookapi/search/tab/v"

const SEARCH_VERSION_NAME = "7.2.2.32"
const SEARCH_VERSION_CODE = "72232"

const SEARCH_QUERY: Record<string, string> = {
  ac: "wifi",
  channel: "update_64",
  aid: "8662",
  app_name: "novelread",
  version_code: SEARCH_VERSION_CODE,
  version_name: SEARCH_VERSION_NAME,
  manifest_version_code: SEARCH_VERSION_CODE,
  update_version_code: SEARCH_VERSION_CODE,
  pv_player: SEARCH_VERSION_CODE,
  device_platform: "android",
  os: "android",
  ssmix: "a",
  device_type: "25053RT47C",
  device_brand: "Redmi",
  language: "zh",
  os_api: "36",
  os_version: "16",
  resolution: "1280*2772",
  dpi: "520",
  host_abi: "arm64-v8a",
  dragon_device_type: "phone",
  compliance_status: "0",
  need_personal_recommend: "1",
  player_so_load: "1",
  is_android_pad_screen: "0",
}

const SEARCH_UA =
  "com.phoenix.read/72232 (Linux; U; Android 16; zh_CN; 25053RT47C; Build/BP2A.250605.031.A3)"

const PAGE_SIZE = 20

const TAB_TYPES = ["11"]

interface SearchTab {
  tab_type?: number
  has_more?: boolean
  passback?: string
  search_id?: string
  next_offset?: number
  data?: unknown[]
}

interface SearchResponse {
  code?: number
  message?: string
  data?: { search_tabs?: SearchTab[] }
}

function expandCells(cell: unknown): unknown[] {
  if (!cell || typeof cell !== "object") return []
  const result: unknown[] = [cell]
  const lynx = (cell as { lynx_data?: unknown }).lynx_data
  if (typeof lynx === "string") {
    try {
      const payload = JSON.parse(lynx) as { cell_data?: unknown[] }
      if (Array.isArray(payload.cell_data)) result.push(...payload.cell_data)
    } catch {
      logDebug("search", "lynx_data 解析失败，跳过该格子")
    }
  }
  return result
}

function toResultItem(cell: unknown): SearchResultItem | null {
  const record = cell as Record<string, any> | null
  if (!record) return null

  const videoSource = Array.isArray(record.video_data)
    ? record.video_data.find((item: any) => item && typeof item === "object")
    : record.video_data
  if (!videoSource?.series_id) return null

  const title = videoSource.series_title ?? videoSource.title ?? record.cell_name ?? ""
  return {
    doc_type: 0,
    name: String(title),
    keyword: String(videoSource.series_id),
    video_data: videoSource as SeriesCard,
  }
}

async function requestSearch(keyword: string, offset: number): Promise<SearchTab[] | null> {
  const identity = getDeviceIdentity()
  const params: Record<string, string> = {
    ...SEARCH_QUERY,
    device_id: identity.deviceId,
    iid: identity.iid,
    query: keyword,
    count: String(PAGE_SIZE),
    offset: String(offset),
    tab_type: "11",
    bookshelf_search_plan: "4",
    use_correct: "true",
    user_is_login: "0",
  }

  const signed = signAppRequest(params, null, SEARCH_BASE, {
    deviceId: identity.deviceId,
    versionName: SEARCH_VERSION_NAME,
  })

  const response = await fetch(`${SEARCH_BASE}?${signed.query}`, {
    headers: {
      "User-Agent": SEARCH_UA,
      Accept: "application/json; charset=utf-8,application/x-protobuf",
      ...signed.headers,
    },
    timeout: 20,
  })

  const text = await response.text()

  if (!text) return null

  let json: SearchResponse
  try {

    json = parseJsonPreservingIds(text) as SearchResponse
  } catch {
    throw new HttpError("搜索接口返回了非 JSON 内容", 0)
  }

  if (json.code !== 0) {
    throw new HttpError(json.message ?? `搜索接口错误（code ${json.code}）`, 0)
  }

  return Array.isArray(json.data?.search_tabs) ? json.data.search_tabs : []
}

function collectItems(tabs: SearchTab[], tabType: string): SearchResultItem[] {
  const matched = tabs.find(tab => String(tab?.tab_type) === tabType) ?? tabs.find(tab => tab?.data)
  const cells = Array.isArray(matched?.data) ? matched.data : []

  const seen = new Set<string>()
  const items: SearchResultItem[] = []
  for (const cell of cells) {
    for (const entry of expandCells(cell)) {
      const item = toResultItem(entry)
      if (!item) continue
      const id = item.video_data?.series_id ?? item.keyword
      if (seen.has(id)) continue
      seen.add(id)
      items.push(item)
    }
  }
  return items
}

export async function searchViaApp(keyword: string): Promise<SearchData> {
  const startedAt = Date.now()

  for (const tabType of TAB_TYPES) {
    let tabs = await requestSearch(keyword, 0)

    if (tabs === null) {

      const identity = rotateDeviceIdentity()
      logWarn("search", `搜索空响应，已轮换设备身份 ${identity.deviceId.slice(0, 6)}…，重试一次`)
      tabs = await requestSearch(keyword, 0)
      if (tabs === null) throw new HttpError("搜索接口返回空响应", 0)
    }

    const items = collectItems(tabs, tabType)
    logDebug(
      "search",
      `App 搜索「${keyword}」tab=${tabType} tabs=${tabs.length} 命中 ${items.length} 条` +
        `（${Date.now() - startedAt}ms）`
    )

    if (items.length > 0) {
      return {
        query: keyword,
        searchList: items,
        totalCount: items.length,
        isRelevant: true,
        source: "app",
      }
    }
  }

  throw new HttpError("App 搜索无结果", 404)
}

export async function searchNextPage(keyword: string, offset: number): Promise<SearchResultItem[]> {
  const tabs = await requestSearch(keyword, offset)
  if (!tabs) return []
  return TAB_TYPES.flatMap(tabType => collectItems(tabs, tabType))
}
