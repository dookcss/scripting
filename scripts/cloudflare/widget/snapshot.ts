import {
  getUsageSummary,
  getZoneAnalytics,
  listPagesProjects,
  listTunnels,
  listZones,
  type CFZone,
  type PagesProject,
  type UsageSummary,
} from "../API"
import { loadConfig, loadUsageCache, saveConfig, saveUsageCache, type CFConfig } from "../core/config"
import { WIDGET_SNAPSHOT_PATH, WIDGET_STATE_PATH, ensureSharedRoot } from "../core/paths"
import { nextWidgetMode, parseWidgetParameter } from "./params"
import type {
  CachedZoneSnapshot,
  InfraSnapshot,
  KnownZoneItem,
  PagesSnapshotItem,
  TunnelSnapshotItem,
  WidgetLoadResult,
  WidgetSnapshot,
  WidgetState,
  WidgetViewMode,
  ZoneSnapshot,
} from "./types"

const SNAPSHOT_TTL_MS = 5 * 60 * 1000

export async function loadWidgetState(): Promise<WidgetState> {
  try {
    if (!(await FileManager.exists(WIDGET_STATE_PATH))) {
      return { mode: "usage" }
    }
    const raw = await FileManager.readAsString(WIDGET_STATE_PATH, "utf8")
    const parsed = JSON.parse(raw) as Partial<WidgetState>
    if (parsed.mode === "usage" || parsed.mode === "zone" || parsed.mode === "infra") {
      return { mode: parsed.mode, updatedAt: parsed.updatedAt }
    }
  } catch {

  }
  return { mode: "usage" }
}

export async function saveWidgetState(state: WidgetState): Promise<void> {
  try {
    await ensureSharedRoot()
    await FileManager.writeAsString(WIDGET_STATE_PATH, JSON.stringify(state), "utf8")
  } catch {

  }
}

export async function cycleWidgetMode(): Promise<WidgetViewMode> {
  const cur = await loadWidgetState()
  const next = nextWidgetMode(cur.mode)
  await saveWidgetState({ mode: next, updatedAt: Date.now() })
  return next
}

export async function loadWidgetSnapshot(): Promise<WidgetSnapshot | null> {
  try {
    if (!(await FileManager.exists(WIDGET_SNAPSHOT_PATH))) return null
    const raw = await FileManager.readAsString(WIDGET_SNAPSHOT_PATH, "utf8")
    const parsed = JSON.parse(raw) as WidgetSnapshot
    if (parsed && typeof parsed.fetchedAt === "number") {
      return parsed
    }
  } catch {

  }
  return null
}

async function saveWidgetSnapshot(snapshot: WidgetSnapshot): Promise<void> {
  try {
    await ensureSharedRoot()
    await FileManager.writeAsString(WIDGET_SNAPSHOT_PATH, JSON.stringify(snapshot), "utf8")
  } catch {

  }
}

export async function syncUsageIntoSnapshot(usage: UsageSummary): Promise<void> {
  try {
    const cfg = await loadConfig()
    if (!cfg?.apiToken || !cfg?.accountId) return
    const prev = await loadWidgetSnapshot()
    const now = Date.now()
    const next: WidgetSnapshot = {
      ...(prev ?? {}),
      fetchedAt: now,
      accountId: cfg.accountId,
      zoneName: cfg.zoneName ?? prev?.zoneName,
      usage,
      usageFetchedAt: now,
      usageError: undefined,
    }
    await saveWidgetSnapshot(next)
  } catch {

  }
}

async function resolveTargetZone(
  cfg: CFConfig,
  zoneQuery?: string,
  cachedZones?: KnownZoneItem[],
): Promise<{
  target: KnownZoneItem
  knownZones?: KnownZoneItem[]
} | null> {
  const q = zoneQuery?.trim().toLowerCase()

  if (!q && cfg.zoneId && cfg.zoneName && cachedZones && cachedZones.length > 0) {
    return {
      target: { id: cfg.zoneId, name: cfg.zoneName, status: "active" },
      knownZones: cachedZones,
    }
  }

  if (q && cachedZones && cachedZones.length > 0) {
    const exactCached = cachedZones.find(
      z => z.name.toLowerCase() === q || z.id.toLowerCase() === q,
    )
    const fuzzyCached = exactCached ?? cachedZones.find(z => z.name.toLowerCase().includes(q))
    if (fuzzyCached) {
      return { target: fuzzyCached, knownZones: cachedZones }
    }
  }

  const zones: CFZone[] = await listZones()
  if (zones.length === 0) return null

  const knownZones: KnownZoneItem[] = zones.map(z => ({
    id: z.id,
    name: z.name,
    status: z.status,
  }))

  if (q) {
    const exact = knownZones.find(z => z.name.toLowerCase() === q || z.id.toLowerCase() === q)
    const fuzzy = exact ?? knownZones.find(z => z.name.toLowerCase().includes(q))
    if (fuzzy) {
      return { target: fuzzy, knownZones }
    }
  }

  if (cfg.zoneId) {
    const matched = knownZones.find(z => z.id === cfg.zoneId)
    if (matched) {
      return { target: matched, knownZones }
    }
  }

  const rawPreferred = zones.find(z => z.status === "active" && !z.paused) ?? zones[0]!
  const preferred: KnownZoneItem = {
    id: rawPreferred.id,
    name: rawPreferred.name,
    status: rawPreferred.status,
  }
  if (!cfg.zoneId) {
    await saveConfig(
      { ...cfg, zoneId: preferred.id, zoneName: preferred.name },
      { reloadWidget: false },
    ).catch(() => {})
  }
  return { target: preferred, knownZones }
}

async function fetchZoneSnapshot(
  cfg: CFConfig,
  zoneQuery?: string,
  cachedZones?: KnownZoneItem[],
): Promise<{ snapshot: ZoneSnapshot; knownZones?: KnownZoneItem[] } | null> {
  const resolved = await resolveTargetZone(cfg, zoneQuery, cachedZones)
  if (!resolved) return null
  const { target, knownZones } = resolved
  const analytics = await getZoneAnalytics(target.id, "24h")
  const points = analytics.timeseries.map(p => p.requests)

  const sparkRequests = points.length > 16 ? points.slice(-16) : points

  return {
    knownZones,
    snapshot: {
      zoneId: target.id,
      zoneName: target.name,
      status: target.status,
      totalRequests: analytics.totalRequests,
      cachedRequests: analytics.cachedRequests,
      cacheHitRatio: analytics.cacheHitRatio,
      totalBytes: analytics.totalBytes,
      totalThreats: analytics.totalThreats,
      uniqueVisitors: analytics.uniqueVisitors,
      totalRequestsChange: analytics.totalRequestsChange,
      sparkRequests,
      hasPermission: analytics.hasPermission,
      errorMessage: analytics.errorMessage,
    },
  }
}

function pagesLatestStatus(p: PagesProject): string {
  const latest = p.latest_deployment ?? p.canonical_deployment
  return String(latest?.latest_stage?.status ?? "idle").toLowerCase()
}

function pagesLatestTime(p: PagesProject): string | undefined {
  const latest = p.latest_deployment ?? p.canonical_deployment
  return latest?.modified_on ?? latest?.created_on ?? p.created_on
}

async function fetchInfraSnapshot(): Promise<InfraSnapshot> {
  const [tunnelsRes, pagesRes] = await Promise.allSettled([
    listTunnels(false),
    listPagesProjects(),
  ])

  let tunnelsHealthy = 0
  let tunnelsDegraded = 0
  let tunnelsDown = 0
  let tunnelsList: TunnelSnapshotItem[] = []
  let tunnelsError: string | undefined

  if (tunnelsRes.status === "fulfilled") {
    const raw = tunnelsRes.value
    for (const t of raw) {
      const st = String(t.status ?? "").toLowerCase()
      if (st === "healthy" || st === "active") tunnelsHealthy++
      else if (st === "degraded") tunnelsDegraded++
      else tunnelsDown++
    }
    const sorted = [...raw].sort((a, b) => {
      const rank = (s?: string) => {
        const k = String(s ?? "").toLowerCase()
        if (k === "degraded") return 0
        if (k === "healthy" || k === "active") return 1
        return 2
      }
      return rank(a.status) - rank(b.status)
    })
    tunnelsList = sorted.slice(0, 5).map(t => ({
      id: t.id,
      name: t.name,
      status: t.status || "inactive",
      connCount: Array.isArray(t.connections) ? t.connections.length : 0,
    }))
  } else {
    tunnelsError = tunnelsRes.reason instanceof Error
      ? tunnelsRes.reason.message
      : String(tunnelsRes.reason)
  }

  let pagesSuccess = 0
  let pagesFailed = 0
  let pagesList: PagesSnapshotItem[] = []
  let pagesError: string | undefined

  if (pagesRes.status === "fulfilled") {
    const raw = pagesRes.value
    for (const p of raw) {
      const st = pagesLatestStatus(p)
      if (st === "success" || st === "active") pagesSuccess++
      else if (st === "failure" || st === "failed") pagesFailed++
    }
    const sorted = [...raw].sort((a, b) => {
      const ta = pagesLatestTime(a) ?? ""
      const tb = pagesLatestTime(b) ?? ""
      return tb.localeCompare(ta)
    })
    pagesList = sorted.slice(0, 5).map(p => ({
      name: p.name,
      status: pagesLatestStatus(p),
      branch: p.production_branch,
      modifiedOn: pagesLatestTime(p),
    }))
  } else {
    pagesError = pagesRes.reason instanceof Error
      ? pagesRes.reason.message
      : String(pagesRes.reason)
  }

  return {
    tunnelsTotal: tunnelsRes.status === "fulfilled" ? tunnelsRes.value.length : 0,
    tunnelsHealthy,
    tunnelsDegraded,
    tunnelsDown,
    tunnels: tunnelsList,
    pagesTotal: pagesRes.status === "fulfilled" ? pagesRes.value.length : 0,
    pagesSuccess,
    pagesFailed,
    pages: pagesList,
    tunnelsError,
    pagesError,
  }
}

function findMatchingBucketZone(
  cached: WidgetSnapshot,
  cfg: CFConfig,
  zoneQuery?: string,
): CachedZoneSnapshot | null {
  const buckets = cached.zonesById ? Object.values(cached.zonesById) : []
  if (zoneQuery) {
    const q = zoneQuery.trim().toLowerCase()
    const matchInBuckets =
      buckets.find(z => z.zoneName.toLowerCase() === q || z.zoneId.toLowerCase() === q) ??
      buckets.find(z => z.zoneName.toLowerCase().includes(q))
    if (matchInBuckets) return matchInBuckets
    if (
      cached.zone &&
      (cached.zone.zoneName.toLowerCase() === q ||
        cached.zone.zoneId.toLowerCase() === q ||
        cached.zone.zoneName.toLowerCase().includes(q))
    ) {
      return { ...cached.zone, fetchedAt: cached.fetchedAt }
    }
    return null
  }

  if (cfg.zoneId) {
    if (cached.zonesById?.[cfg.zoneId]) return cached.zonesById[cfg.zoneId]!
    if (cached.zone && cached.zone.zoneId === cfg.zoneId) {
      return { ...cached.zone, fetchedAt: cached.fetchedAt }
    }
    return null
  }

  if (cached.zone) return { ...cached.zone, fetchedAt: cached.fetchedAt }
  return buckets[0] ?? null
}

export async function cycleWidgetZone(): Promise<KnownZoneItem | null> {
  const cfg = await loadConfig()
  if (!cfg?.apiToken || !cfg?.accountId) return null

  const cached = await loadWidgetSnapshot()
  const sameAccount = cached?.accountId === cfg.accountId
  let knownZones: KnownZoneItem[]
  if (sameAccount && cached?.knownZones && cached.knownZones.length > 0) {
    knownZones = cached.knownZones
  } else {
    const zones = await listZones()
    if (zones.length === 0) return null
    knownZones = zones.map(z => ({
      id: z.id,
      name: z.name,
      status: z.status,
    }))
  }
  const curIdx = cfg.zoneId ? knownZones.findIndex(z => z.id === cfg.zoneId) : -1
  const nextZone = knownZones[(curIdx + 1) % knownZones.length]!

  await saveConfig(
    { ...cfg, zoneId: nextZone.id, zoneName: nextZone.name },
    { reloadWidget: false },
  )

  const now = Date.now()
  const zonesById: Record<string, CachedZoneSnapshot> = sameAccount
    ? { ...(cached?.zonesById ?? {}) }
    : {}

  const existingBucket = zonesById[nextZone.id]
  let nextZoneSnap: ZoneSnapshot | null = null
  let zoneError: string | undefined
  if (existingBucket && now - existingBucket.fetchedAt < SNAPSHOT_TTL_MS) {
    nextZoneSnap = existingBucket
  } else {
    try {
      const analytics = await getZoneAnalytics(nextZone.id, "24h")
      const points = analytics.timeseries.map(p => p.requests)
      const sparkRequests = points.length > 16 ? points.slice(-16) : points
      nextZoneSnap = {
        zoneId: nextZone.id,
        zoneName: nextZone.name,
        status: nextZone.status,
        totalRequests: analytics.totalRequests,
        cachedRequests: analytics.cachedRequests,
        cacheHitRatio: analytics.cacheHitRatio,
        totalBytes: analytics.totalBytes,
        totalThreats: analytics.totalThreats,
        uniqueVisitors: analytics.uniqueVisitors,
        totalRequestsChange: analytics.totalRequestsChange,
        sparkRequests,
        hasPermission: analytics.hasPermission,
        errorMessage: analytics.errorMessage,
      }
      zonesById[nextZone.id] = { ...nextZoneSnap, fetchedAt: now }
    } catch (e) {
      zoneError = e instanceof Error ? e.message : String(e)
      nextZoneSnap = existingBucket ?? null
    }
  }

  const nextSnapshot: WidgetSnapshot = {
    ...(sameAccount && cached ? cached : {}),
    fetchedAt: now,
    accountId: cfg.accountId,
    zoneName: nextZone.name,
    zone: nextZoneSnap,
    zoneError,
    zonesById,
    knownZones,
  }
  await saveWidgetSnapshot(nextSnapshot)
  return nextZone
}

export async function refreshWidgetSnapshot(options?: {
  force?: boolean
  rawParameter?: string | null
}): Promise<WidgetLoadResult> {
  const parsed = parseWidgetParameter(options?.rawParameter)
  const state = await loadWidgetState()
  const mode: WidgetViewMode = parsed.mode ?? state.mode
  const modeLockedByParam = Boolean(parsed.mode)
  const zoneLockedByParam = Boolean(parsed.zoneQuery)

  const cfg = await loadConfig()
  if (!cfg?.apiToken || !cfg?.accountId) {
    return {
      configured: false,
      mode,
      modeLockedByParam,
      zoneLockedByParam,
      snapshot: null,
    }
  }

  const cached = await loadWidgetSnapshot()
  const now = Date.now()
  const sameAccount = cached?.accountId === cfg.accountId
  const usageTs = sameAccount ? (cached?.usageFetchedAt ?? cached?.fetchedAt ?? 0) : 0
  const infraTs = sameAccount ? (cached?.infraFetchedAt ?? cached?.fetchedAt ?? 0) : 0
  const usageFresh = sameAccount && Boolean(cached?.usage) && now - usageTs < SNAPSHOT_TTL_MS
  const infraFresh = sameAccount && Boolean(cached?.infra) && now - infraTs < SNAPSHOT_TTL_MS
  const matchedZone = sameAccount && cached ? findMatchingBucketZone(cached, cfg, parsed.zoneQuery) : null
  const zoneFresh = matchedZone !== null && now - matchedZone.fetchedAt < SNAPSHOT_TTL_MS
  const hasKnownZones = sameAccount && Boolean(cached?.knownZones && cached.knownZones.length > 0)

  const needUsage = mode === "usage" && (Boolean(options?.force) || !usageFresh)
  const needZone = mode === "zone" && (Boolean(options?.force) || !zoneFresh || !hasKnownZones)
  const needInfra = mode === "infra" && (Boolean(options?.force) || !infraFresh)

  if (!needUsage && !needZone && !needInfra && cached && sameAccount) {
    return {
      configured: true,
      mode,
      modeLockedByParam,
      zoneLockedByParam,
      snapshot: {
        ...cached,
        zone: matchedZone ?? cached.zone ?? null,
      },
    }
  }

  const [usageRes, zoneRes, infraRes] = await Promise.allSettled([
    needUsage ? getUsageSummary() : Promise.resolve(null),
    needZone
      ? fetchZoneSnapshot(cfg, parsed.zoneQuery, options?.force ? undefined : cached?.knownZones)
      : Promise.resolve(null),
    needInfra ? fetchInfraSnapshot() : Promise.resolve(null),
  ])

  const fallbackUsage = sameAccount ? cached?.usage ?? (await loadUsageCache().catch(() => null)) : null
  let usage = fallbackUsage
  let usageFetchedAt = sameAccount ? cached?.usageFetchedAt : undefined
  let usageError = sameAccount ? cached?.usageError : undefined
  if (needUsage) {
    if (usageRes.status === "fulfilled" && usageRes.value) {
      usage = usageRes.value
      usageFetchedAt = now
      usageError = undefined
      void saveUsageCache(usageRes.value)
    } else if (usageRes.status === "rejected") {
      usageError = usageRes.reason instanceof Error ? usageRes.reason.message : String(usageRes.reason)
    }
  }

  const zonesById: Record<string, CachedZoneSnapshot> = sameAccount
    ? { ...(cached?.zonesById ?? {}) }
    : {}

  let zone: ZoneSnapshot | null = matchedZone ?? (sameAccount ? cached?.zone ?? null : null)
  let knownZones = sameAccount ? cached?.knownZones : undefined
  let zoneError = sameAccount ? cached?.zoneError : undefined
  if (needZone) {
    if (zoneRes.status === "fulfilled" && zoneRes.value) {
      zone = zoneRes.value.snapshot
      if (zoneRes.value.knownZones) {
        knownZones = zoneRes.value.knownZones
      }
      zonesById[zone.zoneId] = { ...zone, fetchedAt: now }
      zoneError = undefined
    } else if (zoneRes.status === "rejected") {
      zoneError = zoneRes.reason instanceof Error ? zoneRes.reason.message : String(zoneRes.reason)
    }
  }

  let infra = sameAccount ? cached?.infra ?? null : null
  let infraFetchedAt = sameAccount ? cached?.infraFetchedAt : undefined
  if (needInfra && infraRes.status === "fulfilled" && infraRes.value) {
    infra = infraRes.value
    infraFetchedAt = now
  }

  const snapshot: WidgetSnapshot = {
    fetchedAt: now,
    accountId: cfg.accountId,
    zoneName: zone?.zoneName ?? cfg.zoneName ?? (sameAccount ? cached?.zoneName : undefined),
    usage,
    usageFetchedAt,
    usageError,
    zone,
    zoneError,
    zonesById,
    knownZones,
    infra,
    infraFetchedAt,
  }

  await saveWidgetSnapshot(snapshot)

  return {
    configured: true,
    mode,
    modeLockedByParam,
    zoneLockedByParam,
    snapshot,
  }
}
