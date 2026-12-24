import { CFError, cfRequest, getConfig, mapAuthError } from "./client"
import { graphqlRequest, isGraphqlAuthzError, zoneNode as graphqlZoneNode } from "./graphql"
import {
  fetchCachedResourceList,
  getCachedResourceList,
  invalidateResourceCache,
} from "./resourceCache"

export interface CFZone {
  id: string
  name: string
  status: string
  paused?: boolean
  type?: string
  name_servers?: string[]
  original_name_servers?: string[] | null
  created_on?: string
  activated_on?: string
  modified_on?: string
  account?: {
    id: string
    name: string
  }
  plan?: {
    id: string
    name: string
    price?: number
    currency?: string
    is_subscribed?: boolean
  }
}

export interface ZoneTimeseriesPoint {
  timestamp: string
  requests: number
  cachedRequests: number
  bytes: number
  threats: number
  uniques?: number
  pageviews?: number
}

export interface ZoneAnalyticsData {
  timeRange: "24h" | "7d" | "30d"
  totalRequests: number
  totalRequestsChange?: number | null
  cachedRequests: number
  cacheHitRatio: number
  totalBytes: number
  totalBytesChange?: number | null
  totalThreats: number
  uniqueVisitors: number
  uniqueVisitorsChange?: number | null
  pageviews: number
  timeseries: ZoneTimeseriesPoint[]
  hasPermission: boolean
  errorMessage?: string
}

export function invalidateZonesCache(options?: { clearDisk?: boolean }): void {
  invalidateResourceCache("zones", options)
}

export async function getCachedZones(): Promise<CFZone[] | null> {
  return getCachedResourceList<CFZone>("zones")
}

export async function listZones(options?: { force?: boolean }): Promise<CFZone[]> {
  return fetchCachedResourceList<CFZone>(
    "zones",
    async () => (await cfRequest<CFZone[]>("GET", `/zones?per_page=50`)) ?? [],
    options,
  )
}

export async function getZone(zoneId: string): Promise<CFZone> {
  return cfRequest<CFZone>("GET", `/zones/${encodeURIComponent(zoneId)}`)
}

export async function createZone(name: string, accountId?: string, type: "full" | "partial" = "full"): Promise<CFZone> {
  const cfg = await getConfig()
  const created = await cfRequest<CFZone>("POST", `/zones`, {
    name,
    account: { id: accountId || cfg.accountId },
    type,
  })
  invalidateZonesCache()
  return created
}

export async function deleteZone(zoneId: string): Promise<void> {
  await cfRequest("DELETE", `/zones/${encodeURIComponent(zoneId)}`)
  invalidateZonesCache()
}

export interface ZoneSetting {
  id: string
  value: string | number | boolean | null
  editable?: boolean
  modified_on?: string | null
  time_remaining?: number | null
}

export async function getZoneSetting(zoneId: string, settingId: string): Promise<ZoneSetting> {
  return cfRequest<ZoneSetting>(
    "GET",
    `/zones/${encodeURIComponent(zoneId)}/settings/${encodeURIComponent(settingId)}`,
  )
}

export async function updateZoneSetting(
  zoneId: string,
  settingId: string,
  value: string | boolean,
): Promise<ZoneSetting> {
  try {
    return await cfRequest<ZoneSetting>(
      "PATCH",
      `/zones/${encodeURIComponent(zoneId)}/settings/${encodeURIComponent(settingId)}`,
      { value },
    )
  } catch (e) {
    throw mapAuthError(e, "无权修改此项区域设置，请为 API Token 添加「Zone Settings (编辑)」权限。")
  }
}

export async function setZonePaused(zoneId: string, paused: boolean): Promise<CFZone> {
  try {
    const updated = await cfRequest<CFZone>("PATCH", `/zones/${encodeURIComponent(zoneId)}`, { paused })
    invalidateZonesCache()
    return updated
  } catch (e) {
    throw mapAuthError(e, "无权暂停或恢复域名，请为 API Token 添加「Zone (编辑)」权限。")
  }
}

export async function purgeZoneCache(zoneId: string, purgeEverything = true): Promise<void> {
  await cfRequest("POST", `/zones/${encodeURIComponent(zoneId)}/purge_cache`, {
    purge_everything: purgeEverything,
  })
}

export async function getZoneAnalytics(
  zoneId: string,
  timeRange: "24h" | "7d" | "30d" = "24h"
): Promise<ZoneAnalyticsData> {
  const now = new Date()
  let since: Date
  let limit = 24
  let isDaily = false

  if (timeRange === "24h") {
    since = new Date(now.getTime() - 24 * 3600 * 1000)
    limit = 24
    isDaily = false
  } else if (timeRange === "7d") {
    since = new Date(now.getTime() - 7 * 24 * 3600 * 1000)
    limit = 7
    isDaily = true
  } else {
    since = new Date(now.getTime() - 30 * 24 * 3600 * 1000)
    limit = 30
    isDaily = true
  }

  const sinceMinutes = timeRange === "24h" ? -1440 : timeRange === "7d" ? -10080 : -43200
  try {
    const restData = await cfRequest<any>(
      "GET",
      `/zones/${encodeURIComponent(zoneId)}/analytics/dashboard?since=${sinceMinutes}&continuous=true`
    )
    if (restData && restData.totals) {
      const totals = restData.totals
      const req = Number(totals?.requests?.all ?? 0)
      const cached = Number(totals?.requests?.cached ?? 0)
      const bytes = Number(totals?.bandwidth?.all ?? 0)
      const thr = Number(totals?.threats?.all ?? 0)
      const uniq = Number(totals?.uniques?.all ?? 0)
      const pvs = Number(totals?.pageviews?.all ?? 0)
      const timeseriesRaw = Array.isArray(restData.timeseries) ? restData.timeseries : []

      const points: ZoneTimeseriesPoint[] = timeseriesRaw.map((t: any) => ({
        timestamp: t.until || t.since || "",
        requests: Number(t?.requests?.all ?? 0),
        cachedRequests: Number(t?.requests?.cached ?? 0),
        bytes: Number(t?.bandwidth?.all ?? 0),
        threats: Number(t?.threats?.all ?? 0),
        uniques: Number(t?.uniques?.all ?? 0),
        pageviews: Number(t?.pageviews?.all ?? 0),
      }))

      points.sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)))

      let reqChange: number | null = null
      let bytesChange: number | null = null
      let uniqChange: number | null = null
      if (points.length >= 4) {
        const half = Math.floor(points.length / 2)
        const firstHalfReq = points.slice(0, half).reduce((sum, p) => sum + p.requests, 0)
        const secondHalfReq = points.slice(half).reduce((sum, p) => sum + p.requests, 0)
        if (firstHalfReq > 0) {
          reqChange = ((secondHalfReq - firstHalfReq) / firstHalfReq) * 100
        }

        const firstHalfBytes = points.slice(0, half).reduce((sum, p) => sum + p.bytes, 0)
        const secondHalfBytes = points.slice(half).reduce((sum, p) => sum + p.bytes, 0)
        if (firstHalfBytes > 0) {
          bytesChange = ((secondHalfBytes - firstHalfBytes) / firstHalfBytes) * 100
        }

        const firstHalfUniq = points.slice(0, half).reduce((sum, p) => sum + (p.uniques || 0), 0)
        const secondHalfUniq = points.slice(half).reduce((sum, p) => sum + (p.uniques || 0), 0)
        if (firstHalfUniq > 0) {
          uniqChange = ((secondHalfUniq - firstHalfUniq) / firstHalfUniq) * 100
        }
      }

      return {
        timeRange,
        totalRequests: req,
        totalRequestsChange: reqChange,
        cachedRequests: cached,
        cacheHitRatio: req > 0 ? cached / req : 0,
        totalBytes: bytes,
        totalBytesChange: bytesChange,
        totalThreats: thr,
        uniqueVisitors: uniq,
        uniqueVisitorsChange: uniqChange,
        pageviews: pvs,
        timeseries: points,
        hasPermission: true,
      }
    }
  } catch (_e) {

  }

  const query = isDaily
    ? `
      query ZoneDaily($zoneTag: string!, $since: Date!) {
        viewer {
          zones(filter: { zoneTag: $zoneTag }) {
            httpRequests1dGroups(
              limit: ${limit}
              filter: { date_geq: $since }
            ) {
              dimensions {
                date
              }
              sum {
                requests
                bytes
                threats
                cachedRequests
                cachedBytes
                pageViews
              }
              uniq {
                uniques
              }
            }
          }
        }
      }
    `
    : `
      query ZoneHourly($zoneTag: string!, $since: string!) {
        viewer {
          zones(filter: { zoneTag: $zoneTag }) {
            httpRequests1hGroups(
              limit: ${limit}
              filter: { datetime_geq: $since }
            ) {
              dimensions {
                datetime
              }
              sum {
                requests
                bytes
                threats
                cachedRequests
                cachedBytes
                pageViews
              }
              uniq {
                uniques
              }
            }
          }
        }
      }
    `

  const variables = {
    zoneTag: zoneId,
    since: isDaily ? since.toISOString().slice(0, 10) : since.toISOString(),
  }

  try {
    const data = await graphqlRequest<any>(query, variables)
    const zoneNode = graphqlZoneNode(data)
    const groups = isDaily
      ? (zoneNode?.httpRequests1dGroups ?? [])
      : (zoneNode?.httpRequests1hGroups ?? [])

    let totalRequests = 0
    let cachedRequests = 0
    let totalBytes = 0
    let totalThreats = 0
    let uniqueVisitors = 0
    let pageviews = 0
    const points: ZoneTimeseriesPoint[] = []

    for (const g of groups) {
      const req = Number(g?.sum?.requests ?? 0)
      const cached = Number(g?.sum?.cachedRequests ?? 0)
      const bytes = Number(g?.sum?.bytes ?? 0)
      const thr = Number(g?.sum?.threats ?? 0)
      const uniq = Number(g?.uniq?.uniques ?? 0)
      const pvs = Number(g?.sum?.pageViews ?? 0)

      totalRequests += req
      cachedRequests += cached
      totalBytes += bytes
      totalThreats += thr
      uniqueVisitors += uniq
      pageviews += pvs

      points.push({
        timestamp: g?.dimensions?.datetime || g?.dimensions?.date || "",
        requests: req,
        cachedRequests: cached,
        bytes,
        threats: thr,
        uniques: uniq,
        pageviews: pvs,
      })
    }

    points.sort((a, b) => String(a.timestamp).localeCompare(String(b.timestamp)))

    let reqChange: number | null = null
    let bytesChange: number | null = null
    let uniqChange: number | null = null
    if (points.length >= 4) {
      const half = Math.floor(points.length / 2)
      const firstHalfReq = points.slice(0, half).reduce((sum, p) => sum + p.requests, 0)
      const secondHalfReq = points.slice(half).reduce((sum, p) => sum + p.requests, 0)
      if (firstHalfReq > 0) {
        reqChange = ((secondHalfReq - firstHalfReq) / firstHalfReq) * 100
      }
      const firstHalfBytes = points.slice(0, half).reduce((sum, p) => sum + p.bytes, 0)
      const secondHalfBytes = points.slice(half).reduce((sum, p) => sum + p.bytes, 0)
      if (firstHalfBytes > 0) {
        bytesChange = ((secondHalfBytes - firstHalfBytes) / firstHalfBytes) * 100
      }
      const firstHalfUniq = points.slice(0, half).reduce((sum, p) => sum + (p.uniques || 0), 0)
      const secondHalfUniq = points.slice(half).reduce((sum, p) => sum + (p.uniques || 0), 0)
      if (firstHalfUniq > 0) {
        uniqChange = ((secondHalfUniq - firstHalfUniq) / firstHalfUniq) * 100
      }
    }

    return {
      timeRange,
      totalRequests,
      totalRequestsChange: reqChange,
      cachedRequests,
      cacheHitRatio: totalRequests > 0 ? cachedRequests / totalRequests : 0,
      totalBytes,
      totalBytesChange: bytesChange,
      totalThreats,
      uniqueVisitors,
      uniqueVisitorsChange: uniqChange,
      pageviews,
      timeseries: points,
      hasPermission: true,
    }
  } catch (e: any) {
    const isAuthz = e instanceof CFError && isGraphqlAuthzError(e.errors)
    return {
      timeRange,
      totalRequests: 0,
      cachedRequests: 0,
      cacheHitRatio: 0,
      totalBytes: 0,
      totalThreats: 0,
      uniqueVisitors: 0,
      pageviews: 0,
      timeseries: [],
      hasPermission: false,
      errorMessage: isAuthz
        ? "API Token 缺少「Zone Analytics (读取)」权限"
        : (e?.message || "网络请求失败"),
    }
  }
}

export async function requireZoneId(): Promise<string> {
  const cfg = await getConfig()
  if (!cfg.zoneId) {
    throw new CFError(
      "Routes 是域名级别 API，请先在「设置」中填写或选择域名 ID",
      0,
      []
    )
  }
  return cfg.zoneId
}

export interface Route {
  id: string
  pattern: string
  script: string | null
  request_limit_fail_open?: boolean
}

export async function listRoutes(zoneId?: string): Promise<Route[]> {
  const zid = zoneId ?? (await requireZoneId())
  return cfRequest<Route[]>("GET", `/zones/${zid}/workers/routes`)
}

export async function createRoute(
  pattern: string,
  script: string,
  zoneId?: string
): Promise<Route> {
  const zid = zoneId ?? (await requireZoneId())
  return cfRequest<Route>("POST", `/zones/${zid}/workers/routes`, {
    pattern,
    script,
  })
}

export async function deleteRoute(routeId: string, zoneId?: string): Promise<void> {
  const zid = zoneId ?? (await requireZoneId())
  await cfRequest(
    "DELETE",
    `/zones/${zid}/workers/routes/${encodeURIComponent(routeId)}`
  )
}
