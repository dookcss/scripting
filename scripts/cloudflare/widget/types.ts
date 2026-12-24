import type { UsageSummary } from "../API"

export type WidgetViewMode = "usage" | "zone" | "infra"

export interface WidgetState {
  mode: WidgetViewMode
  updatedAt?: number
}

export interface WidgetParsedParam {

  mode?: WidgetViewMode

  zoneQuery?: string
}

export interface ZoneSnapshot {
  zoneId: string
  zoneName: string
  status: string
  totalRequests: number
  cachedRequests: number
  cacheHitRatio: number
  totalBytes: number
  totalThreats: number
  uniqueVisitors: number
  totalRequestsChange?: number | null
  sparkRequests: number[]
  hasPermission: boolean
  errorMessage?: string
}

export interface TunnelSnapshotItem {
  id: string
  name: string
  status: string
  connCount: number
}

export interface PagesSnapshotItem {
  name: string
  status: string
  branch?: string
  modifiedOn?: string
}

export interface InfraSnapshot {
  tunnelsTotal: number
  tunnelsHealthy: number
  tunnelsDegraded: number
  tunnelsDown: number
  tunnels: TunnelSnapshotItem[]
  pagesTotal: number
  pagesSuccess: number
  pagesFailed: number
  pages: PagesSnapshotItem[]
  tunnelsError?: string
  pagesError?: string
}

export interface CachedZoneSnapshot extends ZoneSnapshot {
  fetchedAt: number
}

export interface KnownZoneItem {
  id: string
  name: string
  status: string
}

export interface WidgetSnapshot {
  fetchedAt: number
  accountId: string
  zoneName?: string
  usage?: UsageSummary | null
  usageFetchedAt?: number
  usageError?: string
  zone?: ZoneSnapshot | null
  zoneError?: string

  zonesById?: Record<string, CachedZoneSnapshot>

  knownZones?: KnownZoneItem[]
  infra?: InfraSnapshot | null
  infraFetchedAt?: number
}

export interface WidgetLoadResult {
  configured: boolean
  mode: WidgetViewMode
  modeLockedByParam: boolean
  zoneLockedByParam: boolean
  snapshot: WidgetSnapshot | null
}

export type AppDeepLinkRoute =
  | { kind: "settings" }
  | { kind: "zones" }
  | { kind: "zone"; zoneId: string; zoneName?: string }
  | { kind: "tunnels" }
  | { kind: "pages" }
  | { kind: "usage"; detail: "workers" | "kv" | "d1" | "r2" }
