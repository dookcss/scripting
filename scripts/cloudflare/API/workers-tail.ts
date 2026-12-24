import { cfRequest, getConfig, mapAuthError, pickList } from "./client"

export type TailOutcome =
  | "ok"
  | "canceled"
  | "exception"
  | "exceededCpu"
  | "exceededMemory"
  | "scriptNotFound"
  | "responseStreamDisconnected"
  | "unknown"
  | (string & {})

export type TailLogLevel = "debug" | "info" | "log" | "warn" | "error"

export interface TailLogEntry {
  timestamp: number
  level: TailLogLevel
  message: unknown[]
  sortKey?: string
}

export interface TailExceptionEntry {
  timestamp: number
  name: string
  message: unknown
  stack?: string
}

export interface TailDiagnosticsEvent {
  channel?: string
  message?: unknown
  timestamp?: number
}

export interface TailRequestInfo {
  url?: string
  method?: string
  headers?: Record<string, string>
  cf?: {
    colo?: string
    country?: string
    city?: string
    httpProtocol?: string
    [key: string]: unknown
  }
}

export interface TailRequestEvent {
  request?: TailRequestInfo
  response?: {
    status?: number
    headers?: Record<string, string>
  }
}

export interface TailScheduledEvent {
  cron: string
  scheduledTime: number
}

export interface TailQueueEvent {
  queue: string
  batchSize: number
}

export interface TailEmailEvent {
  mailFrom: string
  rcptTo: string
  rawSize: number
}

export interface TailAlarmEvent {
  scheduledTime: number
}

export interface TailRpcEvent {
  rpcMethod: string
}

export interface TailInfoEvent {
  type: "overload" | "overload-stop" | (string & {})
  message: string
}

export interface TailSubrequestEvent {
  consumedEvents: Array<{
    scriptName?: string
    outcome?: TailOutcome
  }>
}

export type TailTriggerEvent =
  | TailRequestEvent
  | TailScheduledEvent
  | TailQueueEvent
  | TailEmailEvent
  | TailAlarmEvent
  | TailRpcEvent
  | TailInfoEvent
  | TailSubrequestEvent
  | Record<string, unknown>

export interface TailEventMessage {
  outcome: TailOutcome
  scriptName?: string
  entrypoint?: string
  eventTimestamp: number
  cpuTime?: number
  wallTime?: number
  logs: TailLogEntry[]
  exceptions: TailExceptionEntry[]
  diagnosticsChannelEvents?: TailDiagnosticsEvent[]
  event?: TailTriggerEvent | null
}

export interface TailSession {
  id: string
  url: string
  expires_at: string
}

export interface ObservabilityLiveTailSession {
  wsUrl: string
}

export interface ObservabilityTelemetryFilter {
  key: string
  operation: string
  type: "string" | "number" | "boolean"
  value?: string | number | boolean
}

export interface ObservabilityRawEvent {
  timestamp?: number
  dataset?: string
  source?: {
    level?: string
    message?: string
    [key: string]: unknown
  }
  $workers?: {
    event?: Record<string, unknown>
    scriptName?: string
    outcome?: TailOutcome
    eventType?: string
    entrypoint?: string
    executionModel?: string
    requestId?: string
    cpuTimeMs?: number
    wallTimeMs?: number
    truncated?: boolean
    [key: string]: unknown
  }
  $metadata?: {
    id?: string
    requestId?: string
    rayId?: string
    trigger?: string
    service?: string
    level?: string
    statusCode?: number
    message?: string
    error?: string
    url?: string
    type?: string
    origin?: string
    timestampNs?: string
    [key: string]: unknown
  }
  [key: string]: unknown
}

interface TelemetryQueryResponse {
  events?: {
    events?: ObservabilityRawEvent[]
    count?: number
  }
}

export type TailStatusFilter = "ok" | "error" | "canceled"

export interface TailFilterParams {
  status?: TailStatusFilter[]
  method?: string[]
  search?: string
  header?: string
  clientIp?: string[]
  samplingRate?: number
}

type TailAPIFilter =
  | { sampling_rate: number }
  | { outcome: TailOutcome[] }
  | { method: string[] }
  | { header: { key: string; query?: string } }
  | { client_ip: string[] }
  | { query: string }

function mapWorkerTailAuthError(e: unknown): never {
  mapAuthError(
    e,
    "当前 Token 缺少 Workers 实时日志权限。" +
      "请在 API Token 中添加 Account → Workers Observability：读取（或 Workers Tail：读取 / Workers 脚本：编辑）。",
  )
}

function buildObservabilityFilters(
  scriptName: string,
  params?: TailFilterParams,
): ObservabilityTelemetryFilter[] {
  const filters: ObservabilityTelemetryFilter[] = [
    { key: "$metadata.service", operation: "eq", type: "string", value: scriptName },
  ]
  if (!params) return filters

  if (params.method && params.method.length > 0) {
    const first = params.method[0]?.trim().toUpperCase()
    if (first) {
      filters.push({ key: "$metadata.trigger", operation: "starts_with", type: "string", value: `${first} ` })
    }
  }

  return filters
}

function buildTailOutcomeFilter(statuses: TailStatusFilter[]): TailAPIFilter | null {
  const outcomes = new Set<TailOutcome>()
  for (const status of statuses) {
    if (status === "ok") {
      outcomes.add("ok")
    } else if (status === "canceled") {
      outcomes.add("canceled")
    } else if (status === "error") {
      outcomes.add("exception")
      outcomes.add("exceededCpu")
      outcomes.add("exceededMemory")
      outcomes.add("unknown")
    }
  }
  return outcomes.size > 0 ? { outcome: Array.from(outcomes) } : null
}

export function buildTailFiltersBody(params?: TailFilterParams): { filters: TailAPIFilter[] } {
  const filters: TailAPIFilter[] = []
  if (!params) return { filters }

  if (params.samplingRate !== undefined && params.samplingRate > 0 && params.samplingRate < 1) {
    filters.push({ sampling_rate: params.samplingRate })
  }

  if (params.status && params.status.length > 0) {
    const outcomeFilter = buildTailOutcomeFilter(params.status)
    if (outcomeFilter) filters.push(outcomeFilter)
  }

  if (params.method && params.method.length > 0) {
    const methods = params.method.map(m => m.trim().toUpperCase()).filter(Boolean)
    if (methods.length > 0) filters.push({ method: methods })
  }

  if (params.header && params.header.trim()) {
    const raw = params.header.trim()
    const colon = raw.indexOf(":")
    if (colon === -1) {
      filters.push({ header: { key: raw } })
    } else {
      const key = raw.slice(0, colon).trim()
      const query = raw.slice(colon + 1).trim()
      if (key) {
        filters.push(query ? { header: { key, query } } : { header: { key } })
      }
    }
  }

  if (params.clientIp && params.clientIp.length > 0) {
    const ips = params.clientIp.map(ip => ip.trim()).filter(Boolean)
    if (ips.length > 0) filters.push({ client_ip: ips })
  }

  if (params.search && params.search.trim()) {
    filters.push({ query: params.search.trim() })
  }

  return { filters }
}

export async function listWorkerTails(scriptName: string): Promise<TailSession[]> {
  const cfg = await getConfig()
  try {
    const res = await cfRequest<unknown>(
      "GET",
      `/accounts/${cfg.accountId}/workers/scripts/${encodeURIComponent(scriptName)}/tails`,
    )
    return pickList<TailSession>(res, "tails", "items")
  } catch (e) {
    mapWorkerTailAuthError(e)
  }
}

export async function startWorkerTail(
  scriptName: string,
  params?: TailFilterParams,
): Promise<TailSession> {
  const cfg = await getConfig()
  const body = buildTailFiltersBody(params)
  try {
    return await cfRequest<TailSession>(
      "POST",
      `/accounts/${cfg.accountId}/workers/scripts/${encodeURIComponent(scriptName)}/tails`,
      body,
    )
  } catch (e) {
    mapWorkerTailAuthError(e)
  }
}

export async function deleteWorkerTail(
  scriptName: string,
  tailId: string,
): Promise<void> {
  if (!tailId) return
  const cfg = await getConfig()
  try {
    await cfRequest<unknown>(
      "DELETE",
      `/accounts/${cfg.accountId}/workers/scripts/${encodeURIComponent(scriptName)}/tails/${encodeURIComponent(tailId)}`,
    )
  } catch (e) {
    mapWorkerTailAuthError(e)
  }
}

export async function startObservabilityLiveTail(
  scriptName: string,
  params?: TailFilterParams,
): Promise<ObservabilityLiveTailSession> {
  const cfg = await getConfig()
  const body = {
    filters: buildObservabilityFilters(scriptName, params),
    filterCombination: "and",
  }
  try {
    return await cfRequest<ObservabilityLiveTailSession>(
      "POST",
      `/accounts/${cfg.accountId}/workers/observability/telemetry/live-tail`,
      body,
    )
  } catch (e) {
    mapWorkerTailAuthError(e)
  }
}

export async function sendObservabilityLiveTailHeartbeat(scriptName: string): Promise<void> {
  const cfg = await getConfig()
  try {
    await cfRequest<unknown>(
      "POST",
      `/accounts/${cfg.accountId}/workers/observability/telemetry/live-tail/heartbeat`,
      { scriptId: scriptName },
    )
  } catch {

  }
}

export async function queryRecentWorkerTelemetry(
  scriptName: string,
  options?: { limit?: number; lookbackMinutes?: number; filters?: TailFilterParams },
): Promise<ObservabilityRawEvent[]> {
  const cfg = await getConfig()
  const now = Date.now()
  const lookbackMs = Math.max(1, options?.lookbackMinutes ?? 60 * 24) * 60 * 1000
  const body = {
    queryId: `worker-tail-${Date.now()}`,
    view: "events",
    limit: options?.limit ?? 100,
    timeframe: {
      from: now - lookbackMs,
      to: now,
    },
    parameters: {
      filters: buildObservabilityFilters(scriptName, options?.filters),
    },
  }
  try {
    const res = await cfRequest<TelemetryQueryResponse>(
      "POST",
      `/accounts/${cfg.accountId}/workers/observability/telemetry/query`,
      body,
    )
    const list = res?.events?.events
    return Array.isArray(list) ? list : []
  } catch (e) {
    mapWorkerTailAuthError(e)
  }
}
