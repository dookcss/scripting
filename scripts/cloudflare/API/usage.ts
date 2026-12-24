import { getConfig } from "./client"
import { graphqlRequest } from "./graphql"
import { FREE_LIMITS, r2ClassOfAction, utcMonthRange, utcTodayRange } from "../core/usageLimits"
import { listD1Databases } from "./d1"

export interface UsageMetric {
  used: number | null
  limit: number | null
  error?: string
}

export interface UsageSummary {
  workersRequests: UsageMetric
  workersCpuMs: UsageMetric
  kvReads: UsageMetric
  kvWrites: UsageMetric
  kvStorage: UsageMetric
  d1RowsRead: UsageMetric
  d1RowsWritten: UsageMetric
  d1Storage: UsageMetric
  r2Storage: UsageMetric
  r2ClassA: UsageMetric
  r2ClassB: UsageMetric
  day: string
}

function emptyMetric(limit: number | null = null): UsageMetric {
  return { used: null, limit }
}

function accountNode(data: any): any {
  return data?.viewer?.accounts?.[0] ?? null
}

async function fetchWorkersUsage(
  accountTag: string,
  start: string,
  end: string
): Promise<{ requests: number; cpuMs: number }> {
  const query = `
    query WorkersUsage($accountTag: string!, $start: string!, $end: string!) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          workersInvocationsAdaptive(
            limit: 10000
            filter: { datetime_geq: $start, datetime_leq: $end }
          ) {
            sum { requests errors }
            quantiles { cpuTimeP50 }
          }
        }
      }
    }
  `
  const data = await graphqlRequest(query, { accountTag, start, end })
  const rows = accountNode(data)?.workersInvocationsAdaptive ?? []
  let requests = 0
  let cpuMs = 0
  for (const r of rows) {
    const req = Number(r?.sum?.requests ?? 0)
    const p50 = Number(r?.quantiles?.cpuTimeP50 ?? 0)
    requests += req
    if (Number.isFinite(req) && Number.isFinite(p50)) {
      cpuMs += req * p50
    }
  }
  if (cpuMs > 1e9) cpuMs = cpuMs / 1000
  return { requests, cpuMs }
}

async function fetchKVUsage(
  accountTag: string,
  date: string
): Promise<{ reads: number; writes: number; storageBytes: number }> {
  const query = `
    query KvUsage($accountTag: string!, $start: Date, $end: Date) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          ops: kvOperationsAdaptiveGroups(
            limit: 10000
            filter: { date_geq: $start, date_leq: $end }
          ) {
            sum { requests }
            dimensions { actionType }
          }
          storage: kvStorageAdaptiveGroups(
            limit: 10000
            filter: { date_geq: $start, date_leq: $end }
          ) {
            max { byteCount keyCount }
            dimensions { namespaceId }
          }
        }
      }
    }
  `
  const data = await graphqlRequest(query, {
    accountTag,
    start: date,
    end: date,
  })
  const acc = accountNode(data)
  let reads = 0
  let writes = 0
  for (const r of acc?.ops ?? []) {
    const n = Number(r?.sum?.requests ?? 0)
    const t = String(r?.dimensions?.actionType ?? "").toLowerCase()
    if (t === "read" || t === "list") reads += n
    else if (t === "write" || t === "delete") writes += n
  }
  let storageBytes = 0
  for (const r of acc?.storage ?? []) {
    const b = Number(r?.max?.byteCount ?? 0)
    if (Number.isFinite(b)) storageBytes += b
  }
  return { reads, writes, storageBytes }
}

async function fetchD1Usage(
  accountTag: string,
  date: string
): Promise<{ rowsRead: number; rowsWritten: number; storageBytes: number }> {
  const query = `
    query D1Usage($accountTag: string!, $start: Date, $end: Date) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          d1AnalyticsAdaptiveGroups(
            limit: 10000
            filter: { date_geq: $start, date_leq: $end }
          ) {
            sum {
              readQueries
              writeQueries
              rowsRead
              rowsWritten
            }
          }
          d1StorageAdaptiveGroups(
            limit: 10000
            filter: { date_geq: $start, date_leq: $end }
          ) {
            max {
              databaseSizeBytes
            }
            dimensions { databaseId }
          }
        }
      }
    }
  `
  let rowsRead = 0
  let rowsWritten = 0
  let storageBytes = 0
  const data = await graphqlRequest(query, {
    accountTag,
    start: date,
    end: date,
  })
  const acc = accountNode(data)
  for (const r of acc?.d1AnalyticsAdaptiveGroups ?? []) {
    const rrRaw = r?.sum?.rowsRead
    const rwRaw = r?.sum?.rowsWritten
    if (rrRaw != null && Number.isFinite(Number(rrRaw))) rowsRead += Number(rrRaw)
    else rowsRead += Number(r?.sum?.readQueries ?? 0)
    if (rwRaw != null && Number.isFinite(Number(rwRaw))) rowsWritten += Number(rwRaw)
    else rowsWritten += Number(r?.sum?.writeQueries ?? 0)
  }
  for (const r of acc?.d1StorageAdaptiveGroups ?? []) {
    const s = Number(r?.max?.databaseSizeBytes ?? 0)
    if (Number.isFinite(s)) storageBytes += s
  }
  if (storageBytes <= 0) {
    try {
      const dbs = await listD1Databases()
      for (const db of dbs) {
        const size = Number((db as any).file_size ?? (db as any).size ?? 0)
        if (Number.isFinite(size)) storageBytes += size
      }
    } catch {
    }
  }
  return { rowsRead, rowsWritten, storageBytes }
}

async function fetchR2Usage(
  accountTag: string,
  dayStart: string,
  dayEnd: string,
  monthStart: string,
  monthEnd: string
): Promise<{ storageBytes: number; classA: number; classB: number }> {
  const query = `
    query R2Usage(
      $accountTag: string!
      $dayStart: Time
      $dayEnd: Time
      $monthStart: Time
      $monthEnd: Time
    ) {
      viewer {
        accounts(filter: { accountTag: $accountTag }) {
          storage: r2StorageAdaptiveGroups(
            limit: 10000
            filter: { datetime_geq: $dayStart, datetime_leq: $dayEnd }
          ) {
            max { payloadSize metadataSize objectCount }
            dimensions { bucketName }
          }
          ops: r2OperationsAdaptiveGroups(
            limit: 10000
            filter: { datetime_geq: $monthStart, datetime_leq: $monthEnd }
          ) {
            sum { requests }
            dimensions { actionType }
          }
        }
      }
    }
  `
  const data = await graphqlRequest(query, {
    accountTag,
    dayStart,
    dayEnd,
    monthStart,
    monthEnd,
  })
  const acc = accountNode(data)
  let storageBytes = 0
  for (const r of acc?.storage ?? []) {
    const payload = Number(r?.max?.payloadSize ?? 0)
    const meta = Number(r?.max?.metadataSize ?? 0)
    if (Number.isFinite(payload)) storageBytes += payload
    if (Number.isFinite(meta)) storageBytes += meta
  }

  let classA = 0
  let classB = 0
  for (const r of acc?.ops ?? []) {
    const n = Number(r?.sum?.requests ?? 0)
    const cls = r2ClassOfAction(r?.dimensions?.actionType)
    if (cls === "A") classA += n
    else if (cls === "B") classB += n
  }
  return { storageBytes, classA, classB }
}

function metricFrom(
  used: number | null,
  limit: number | null,
  error?: string
): UsageMetric {
  return { used, limit, error }
}

export async function getUsageSummary(): Promise<UsageSummary> {
  const cfg = await getConfig()
  const day = utcTodayRange()
  const month = utcMonthRange()
  const r2StorageStart = new Date(Date.now() - 31 * 24 * 60 * 60 * 1000).toISOString()
  const accountTag = cfg.accountId

  const summary: UsageSummary = {
    workersRequests: emptyMetric(FREE_LIMITS.workers.requestsPerDay),
    workersCpuMs: emptyMetric(null),
    kvReads: emptyMetric(FREE_LIMITS.kv.readsPerDay),
    kvWrites: emptyMetric(FREE_LIMITS.kv.writesPerDay),
    kvStorage: emptyMetric(FREE_LIMITS.kv.storageBytes),
    d1RowsRead: emptyMetric(FREE_LIMITS.d1.rowsReadPerDay),
    d1RowsWritten: emptyMetric(FREE_LIMITS.d1.rowsWrittenPerDay),
    d1Storage: emptyMetric(FREE_LIMITS.d1.storageBytes),
    r2Storage: emptyMetric(FREE_LIMITS.r2.storageBytes),
    r2ClassA: emptyMetric(FREE_LIMITS.r2.classAPerMonth),
    r2ClassB: emptyMetric(FREE_LIMITS.r2.classBPerMonth),
    day: day.date,
  }

  const tasks: Array<Promise<void>> = [
    fetchWorkersUsage(accountTag, day.start, day.end)
      .then(w => {
        summary.workersRequests = metricFrom(w.requests, FREE_LIMITS.workers.requestsPerDay)
        summary.workersCpuMs = metricFrom(w.cpuMs, null)
      })
      .catch(e => {
        const msg = e instanceof Error ? e.message : String(e)
        summary.workersRequests = metricFrom(null, FREE_LIMITS.workers.requestsPerDay, msg)
        summary.workersCpuMs = metricFrom(null, null, msg)
      }),
    fetchKVUsage(accountTag, day.date)
      .then(k => {
        summary.kvReads = metricFrom(k.reads, FREE_LIMITS.kv.readsPerDay)
        summary.kvWrites = metricFrom(k.writes, FREE_LIMITS.kv.writesPerDay)
        summary.kvStorage = metricFrom(k.storageBytes, FREE_LIMITS.kv.storageBytes)
      })
      .catch(e => {
        const msg = e instanceof Error ? e.message : String(e)
        summary.kvReads = metricFrom(null, FREE_LIMITS.kv.readsPerDay, msg)
        summary.kvWrites = metricFrom(null, FREE_LIMITS.kv.writesPerDay, msg)
        summary.kvStorage = metricFrom(null, FREE_LIMITS.kv.storageBytes, msg)
      }),
    fetchD1Usage(accountTag, day.date)
      .then(d => {
        summary.d1RowsRead = metricFrom(d.rowsRead, FREE_LIMITS.d1.rowsReadPerDay)
        summary.d1RowsWritten = metricFrom(d.rowsWritten, FREE_LIMITS.d1.rowsWrittenPerDay)
        summary.d1Storage = metricFrom(d.storageBytes, FREE_LIMITS.d1.storageBytes)
      })
      .catch(e => {
        const msg = e instanceof Error ? e.message : String(e)
        summary.d1RowsRead = metricFrom(null, FREE_LIMITS.d1.rowsReadPerDay, msg)
        summary.d1RowsWritten = metricFrom(null, FREE_LIMITS.d1.rowsWrittenPerDay, msg)
        summary.d1Storage = metricFrom(null, FREE_LIMITS.d1.storageBytes, msg)
      }),
    fetchR2Usage(accountTag, r2StorageStart, day.end, month.start, month.end)
      .then(r => {
        summary.r2Storage = metricFrom(r.storageBytes, FREE_LIMITS.r2.storageBytes)
        summary.r2ClassA = metricFrom(r.classA, FREE_LIMITS.r2.classAPerMonth)
        summary.r2ClassB = metricFrom(r.classB, FREE_LIMITS.r2.classBPerMonth)
      })
      .catch(e => {
        const msg = e instanceof Error ? e.message : String(e)
        summary.r2Storage = metricFrom(null, FREE_LIMITS.r2.storageBytes, msg)
        summary.r2ClassA = metricFrom(null, FREE_LIMITS.r2.classAPerMonth, msg)
        summary.r2ClassB = metricFrom(null, FREE_LIMITS.r2.classBPerMonth, msg)
      }),
  ]

  await Promise.all(tasks)
  return summary
}
