import type {
  ObservabilityRawEvent,
  TailAlarmEvent,
  TailEmailEvent,
  TailEventMessage,
  TailExceptionEntry,
  TailInfoEvent,
  TailLogEntry,
  TailLogLevel,
  TailOutcome,
  TailQueueEvent,
  TailRequestEvent,
  TailRpcEvent,
  TailScheduledEvent,
  TailSubrequestEvent,
  TailTriggerEvent,
} from "../API"
import {
  BRAND,
  DANGER,
  INFO,
  SUCCESS,
  TEXT_MUTED,
  TEXT_SECONDARY,
  WARNING,
  type ColorToken,
} from "../core/theme"

export interface TailRecord {
  uid: string
  receivedAt: number
  raw: TailEventMessage
  outcome: TailOutcome
  outcomeLabel: string
  outcomeColor: ColorToken
  isError: boolean
  isOverloadWarning: boolean
  triggerKindLabel: string
  triggerIcon: string
  triggerColor: ColorToken
  title: string
  subtitle: string
  timeText: string
  method?: string
  httpStatus?: number
  colo?: string
  cpuTimeMs?: number
  wallTimeMs?: number
  requestId?: string
  logs: TailLogEntry[]
  exceptions: TailExceptionEntry[]
  requestUrl?: string
  requestHeaders?: Record<string, string>
  responseHeaders?: Record<string, string>
  rayId?: string
  traceId?: string
  isInvocation?: boolean
  observabilityEventIds?: string[]
  searchIndex: string
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return Boolean(v && typeof v === "object")
}

function isRequestEvent(event: TailTriggerEvent | null | undefined): event is TailRequestEvent {
  return isRecord(event) && "request" in event
}

function isScheduledEvent(event: TailTriggerEvent | null | undefined): event is TailScheduledEvent {
  return isRecord(event) && "cron" in event
}

function isEmailEvent(event: TailTriggerEvent | null | undefined): event is TailEmailEvent {
  return isRecord(event) && "mailFrom" in event
}

function isQueueEvent(event: TailTriggerEvent | null | undefined): event is TailQueueEvent {
  return isRecord(event) && "queue" in event
}

function isRpcEvent(event: TailTriggerEvent | null | undefined): event is TailRpcEvent {
  return isRecord(event) && "rpcMethod" in event
}

function isAlarmEvent(event: TailTriggerEvent | null | undefined): event is TailAlarmEvent {
  return isRecord(event) && "scheduledTime" in event && !("cron" in event)
}

function isTailInfoEvent(event: TailTriggerEvent | null | undefined): event is TailInfoEvent {
  return isRecord(event) && "message" in event && "type" in event
}

function isSubrequestTailEvent(event: TailTriggerEvent | null | undefined): event is TailSubrequestEvent {
  return isRecord(event) && "consumedEvents" in event && Array.isArray(event.consumedEvents)
}

export function formatTailClock(timestamp?: number): string {
  const ts = typeof timestamp === "number" && Number.isFinite(timestamp) && timestamp > 0
    ? timestamp
    : Date.now()
  const d = new Date(ts)
  const p = (n: number, len = 2) => String(n).padStart(len, "0")
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`
}

export function formatTailArg(arg: unknown): string {
  if (arg === null) return "null"
  if (arg === undefined) return "undefined"
  if (typeof arg === "string") return arg
  if (typeof arg === "number" || typeof arg === "boolean" || typeof arg === "bigint") {
    return String(arg)
  }
  try {
    return JSON.stringify(arg)
  } catch {
    return String(arg)
  }
}

export function formatTailLogMessage(message: unknown[]): string {
  if (!Array.isArray(message) || message.length === 0) return ""
  return message.map(formatTailArg).join(" ")
}

export function tailLogLevelLabel(level: TailLogLevel | string): string {
  switch (level) {
    case "error":
      return "ERROR"
    case "warn":
      return "WARN"
    case "info":
      return "INFO"
    case "debug":
      return "DEBUG"
    default:
      return "LOG"
  }
}

export function tailLogLevelColor(level: TailLogLevel | string): ColorToken {
  switch (level) {
    case "error":
      return DANGER
    case "warn":
      return WARNING
    case "info":
      return INFO
    case "debug":
      return TEXT_MUTED
    default:
      return TEXT_SECONDARY
  }
}

export function describeTailOutcome(outcome?: TailOutcome): {
  label: string
  color: ColorToken
  isError: boolean
} {
  switch (outcome) {
    case "ok":
      return { label: "成功", color: SUCCESS, isError: false }
    case "canceled":
      return { label: "已取消", color: WARNING, isError: false }
    case "exception":
      return { label: "未捕获异常", color: DANGER, isError: true }
    case "exceededCpu":
      return { label: "超出 CPU 限制", color: DANGER, isError: true }
    case "exceededMemory":
      return { label: "超出内存限制", color: DANGER, isError: true }
    case "scriptNotFound":
      return { label: "脚本未找到", color: DANGER, isError: true }
    case "responseStreamDisconnected":
      return { label: "响应流断开", color: WARNING, isError: true }
    default:
      return { label: outcome ? String(outcome) : "未知", color: TEXT_SECONDARY, isError: true }
  }
}

function summarizeRequestPath(rawUrl?: string): string {
  if (!rawUrl) return "/"
  try {
    const u = new URL(rawUrl)
    return `${u.pathname || "/"}${u.search || ""}`
  } catch {
    return rawUrl
  }
}

export function normalizeTailEvent(
  raw: TailEventMessage,
  uid: string,
  receivedAt = Date.now(),
): TailRecord {
  const logs = Array.isArray(raw.logs) ? raw.logs : []
  const exceptions = Array.isArray(raw.exceptions) ? raw.exceptions : []
  const outcome = raw.outcome || "unknown"
  const outcomeInfo = describeTailOutcome(outcome)
  const ev = raw.event
  const eventTs = typeof raw.eventTimestamp === "number" && raw.eventTimestamp > 0
    ? raw.eventTimestamp
    : receivedAt

  let triggerKindLabel = "事件"
  let triggerIcon = "bolt.fill"
  let triggerColor: ColorToken = BRAND
  let title = "Worker 调用"
  let subtitle = raw.entrypoint ? `入口 · ${raw.entrypoint}` : ""
  let method: string | undefined
  let httpStatus: number | undefined
  let colo: string | undefined
  let isOverloadWarning = false

  if (isTailInfoEvent(ev)) {
    isOverloadWarning = true
    triggerKindLabel = ev.type === "overload-stop" ? "采样恢复" : "过载提示"
    triggerIcon = "exclamationmark.triangle.fill"
    triggerColor = WARNING
    title = ev.message || "实时日志进入采样模式"
    subtitle = "高并发限流通知"
  } else if (isRequestEvent(ev)) {
    method = (ev.request?.method || "GET").toUpperCase()
    const rawUrl = ev.request?.url || ""
    httpStatus = typeof ev.response?.status === "number" ? ev.response.status : undefined
    colo = typeof ev.request?.cf?.colo === "string" ? ev.request.cf.colo : undefined
    triggerKindLabel = method
    triggerIcon = "arrow.left.arrow.right.circle.fill"
    triggerColor = outcomeInfo.isError ? DANGER : INFO
    title = summarizeRequestPath(rawUrl)
    const parts: string[] = []
    if (httpStatus != null) parts.push(`HTTP ${httpStatus}`)
    if (colo) parts.push(colo)
    try {
      if (rawUrl) parts.push(new URL(rawUrl).host)
    } catch {
      if (rawUrl) parts.push(rawUrl)
    }
    subtitle = parts.join(" · ")
  } else if (isScheduledEvent(ev)) {
    triggerKindLabel = "定时"
    triggerIcon = "clock.fill"
    triggerColor = INFO
    title = `Cron ${ev.cron || "计划任务"}`
    subtitle = `触发时间 ${formatTailClock(ev.scheduledTime)}`
  } else if (isQueueEvent(ev)) {
    triggerKindLabel = "队列"
    triggerIcon = "tray.2.fill"
    triggerColor = INFO
    title = `Queue · ${ev.queue}`
    subtitle = `批量消息 ${ev.batchSize} 条`
  } else if (isEmailEvent(ev)) {
    triggerKindLabel = "邮件"
    triggerIcon = "envelope.fill"
    triggerColor = INFO
    title = `${ev.mailFrom} → ${ev.rcptTo}`
    subtitle = `邮件大小 ${ev.rawSize} B`
  } else if (isAlarmEvent(ev)) {
    triggerKindLabel = "闹钟"
    triggerIcon = "alarm.fill"
    triggerColor = BRAND
    title = "Durable Object Alarm"
    subtitle = `计划于 ${formatTailClock(ev.scheduledTime)}`
  } else if (isRpcEvent(ev)) {
    triggerKindLabel = "RPC"
    triggerIcon = "point.3.connected.trianglepath.dotted"
    triggerColor = BRAND
    title = `${raw.entrypoint ? `${raw.entrypoint}.` : ""}${ev.rpcMethod}`
    subtitle = "Service Binding RPC 调用"
  } else if (isSubrequestTailEvent(ev)) {
    triggerKindLabel = "Tail"
    triggerIcon = "waveform.path.ecg"
    triggerColor = TEXT_SECONDARY
    const scripts = ev.consumedEvents
      .map(item => item.scriptName)
      .filter((name): name is string => Boolean(name))
    title = scripts.length > 0 ? `Tail: ${Array.from(new Set(scripts)).join(", ")}` : "Tail Consumer"
    subtitle = `${ev.consumedEvents.length} 条上游事件`
  }

  const searchChunks: string[] = [
    title,
    subtitle,
    outcomeInfo.label,
    method ?? "",
    colo ?? "",
    httpStatus != null ? String(httpStatus) : "",
    ...logs.map(l => `${l.level} ${formatTailLogMessage(l.message)}`),
    ...exceptions.map(ex => `${ex.name} ${formatTailArg(ex.message)} ${ex.stack ?? ""}`),
  ]

  return {
    uid,
    receivedAt,
    raw,
    outcome,
    outcomeLabel: outcomeInfo.label,
    outcomeColor: outcomeInfo.color,
    isError: outcomeInfo.isError || exceptions.length > 0 || logs.some(l => l.level === "error"),
    isOverloadWarning,
    triggerKindLabel,
    triggerIcon,
    triggerColor,
    title,
    subtitle,
    timeText: formatTailClock(eventTs),
    method,
    httpStatus,
    colo,
    logs,
    exceptions,
    requestUrl: isRequestEvent(ev) ? ev.request?.url : undefined,
    requestHeaders: isRequestEvent(ev) ? ev.request?.headers : undefined,
    responseHeaders: isRequestEvent(ev) ? ev.response?.headers : undefined,
    isInvocation: isRequestEvent(ev),
    searchIndex: searchChunks.join("\n").toLowerCase(),
  }
}

function toLogLevel(rawLevel?: string): TailLogLevel {
  const s = (rawLevel || "").toLowerCase()
  if (s === "error" || s === "warn" || s === "info" || s === "debug") return s
  return "log"
}

function toStringRecord(value: unknown): Record<string, string> | undefined {
  if (!isRecord(value)) return undefined
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [key, formatTailArg(item)]),
  )
}

function sourceArguments(source: Record<string, unknown>, message: unknown): unknown[] {
  const extraEntries = Object.entries(source).filter(([key]) =>
    key !== "level" && key !== "message" && key !== "exception",
  )
  return extraEntries.length > 0
    ? [message, Object.fromEntries(extraEntries)]
    : [message]
}

function parseObservabilityException(
  source: Record<string, unknown>,
  timestamp: number,
): TailExceptionEntry | undefined {
  const rawException = isRecord(source.exception) ? source.exception : undefined
  if (!rawException && typeof source.exception !== "string") return undefined
  const message = typeof source.message === "string"
    ? source.message
    : typeof rawException?.message === "string"
    ? rawException.message
    : typeof source.exception === "string"
    ? source.exception
    : "Worker exception"
  return {
    timestamp,
    name: typeof rawException?.name === "string" ? rawException.name : "Error",
    message,
    stack: typeof rawException?.stack === "string" ? rawException.stack : undefined,
  }
}

export function normalizeObservabilityEvent(
  raw: ObservabilityRawEvent,
  uid: string,
  receivedAt = Date.now(),
): TailRecord {
  const workers = isRecord(raw.$workers) ? raw.$workers : {}
  const meta = isRecord(raw.$metadata) ? raw.$metadata : {}
  const source = isRecord(raw.source) ? raw.source : {}
  const ev = isRecord(workers.event) ? workers.event : {}
  const req = isRecord(ev.request) ? ev.request : {}
  const resp = isRecord(ev.response) ? ev.response : {}
  const cf = isRecord(req.cf) ? req.cf : {}

  const ts = typeof raw.timestamp === "number" && raw.timestamp > 0 ? raw.timestamp : receivedAt
  const sourceException = parseObservabilityException(source, ts)
  const level = toLogLevel(
    typeof source.level === "string"
      ? source.level
      : typeof meta.level === "string"
      ? meta.level
      : undefined,
  )
  const rawMessage = typeof source.message === "string"
    ? source.message
    : typeof meta.message === "string"
    ? meta.message
    : ""
  const statusCode = typeof resp.status === "number"
    ? resp.status
    : typeof meta.statusCode === "number"
    ? meta.statusCode
    : undefined
  const rawUrl = typeof req.url === "string"
    ? req.url
    : typeof meta.url === "string"
    ? meta.url
    : ""
  const method = typeof req.method === "string"
    ? req.method.toUpperCase()
    : typeof meta.trigger === "string"
    ? meta.trigger.split(" ", 1)[0]
    : undefined
  const pathFromEv = typeof req.path === "string" ? req.path : ""
  const colo = typeof cf.colo === "string" ? cf.colo : undefined
  const cpuTimeMs = typeof workers.cpuTimeMs === "number" ? workers.cpuTimeMs : undefined
  const wallTimeMs = typeof workers.wallTimeMs === "number" ? workers.wallTimeMs : undefined
  const requestId = typeof meta.requestId === "string"
    ? meta.requestId
    : typeof workers.requestId === "string"
    ? workers.requestId
    : undefined
  const rayId = typeof meta.rayId === "string" ? meta.rayId : undefined
  const traceId = typeof meta.traceId === "string" ? meta.traceId : undefined
  const requestHeaders = toStringRecord(req.headers)
  const responseHeaders = toStringRecord(resp.headers)
  const eventId = typeof meta.id === "string" ? meta.id : undefined
  const isInvocation = meta.type === "cf-worker-event"
    || typeof workers.outcome === "string"
    || Object.keys(resp).length > 0

  const rawOutcome = typeof workers.outcome === "string"
    ? workers.outcome
    : sourceException
    ? "exception"
    : "ok"
  const outcomeInfo = describeTailOutcome(rawOutcome)

  const logs: TailLogEntry[] = []
  const exceptions = sourceException ? [sourceException] : []
  const requestMessage = `${method ?? ""} ${rawUrl}`.trim()
  if (!sourceException && rawMessage && rawMessage !== requestMessage) {
    const messageArgs = Array.isArray(source.message)
      ? source.message
      : sourceArguments(source, rawMessage)
    logs.push({ timestamp: ts, level, message: messageArgs, sortKey: eventId })
  }

  let title = pathFromEv || (rawUrl ? summarizeRequestPath(rawUrl) : "")
  if (!title) {
    title = typeof meta.trigger === "string" && meta.trigger ? meta.trigger : "Worker 事件"
  }

  const parts: string[] = []
  if (statusCode != null) parts.push(`HTTP ${statusCode}`)
  if (colo) parts.push(colo)
  if (cpuTimeMs != null) parts.push(`CPU ${cpuTimeMs}ms`)
  if (wallTimeMs != null) parts.push(`墙钟 ${wallTimeMs}ms`)
  try {
    if (rawUrl) parts.push(new URL(rawUrl).host)
  } catch {

  }
  const subtitle = parts.join(" · ")

  const triggerKindLabel = method || (typeof workers.eventType === "string" ? workers.eventType.toUpperCase() : "LOG")
  const syntheticRaw: TailEventMessage = {
    outcome: rawOutcome,
    scriptName: typeof workers.scriptName === "string"
      ? workers.scriptName
      : typeof meta.service === "string"
      ? meta.service
      : undefined,
    entrypoint: typeof workers.entrypoint === "string" ? workers.entrypoint : undefined,
    eventTimestamp: ts,
    logs,
    exceptions,
    event: {
      request: {
        url: rawUrl || undefined,
        method,
        headers: requestHeaders,
        cf: colo ? { colo } : undefined,
      },
      response: statusCode != null || responseHeaders
        ? { status: statusCode, headers: responseHeaders }
        : undefined,
    },
  }

  const isError = outcomeInfo.isError
    || exceptions.length > 0
    || (level === "error" && !isInvocation)
    || (statusCode != null && statusCode >= 500)

  const searchChunks: string[] = [
    title,
    subtitle,
    outcomeInfo.label,
    method ?? "",
    rawUrl,
    colo ?? "",
    statusCode != null ? String(statusCode) : "",
    requestId ?? "",
    rayId ?? "",
    traceId ?? "",
    rawMessage,
    JSON.stringify(source),
    JSON.stringify(requestHeaders ?? {}),
    JSON.stringify(responseHeaders ?? {}),
    ...exceptions.map(exception => `${exception.name} ${formatTailArg(exception.message)} ${exception.stack ?? ""}`),
  ]

  return {
    uid: requestId ? `obs-${requestId}` : eventId || uid,
    receivedAt,
    raw: syntheticRaw,
    outcome: rawOutcome,
    outcomeLabel: isError && rawOutcome === "ok"
      ? "含错误日志"
      : isInvocation && outcomeInfo.label === "成功"
      ? "完成"
      : outcomeInfo.label,
    outcomeColor: isError ? DANGER : outcomeInfo.color,
    isError,
    isOverloadWarning: false,
    triggerKindLabel,
    triggerIcon: isInvocation ? "arrow.left.arrow.right.circle.fill" : "text.alignleft",
    triggerColor: isError ? DANGER : INFO,
    title,
    subtitle,
    timeText: formatTailClock(ts),
    method,
    httpStatus: statusCode,
    colo,
    cpuTimeMs,
    wallTimeMs,
    requestId,
    logs,
    exceptions,
    requestUrl: rawUrl || undefined,
    requestHeaders,
    responseHeaders,
    rayId,
    traceId,
    isInvocation,
    observabilityEventIds: eventId ? [eventId] : [],
    searchIndex: searchChunks.join("\n").toLowerCase(),
  }
}

function mergeObservabilityPair(existing: TailRecord, record: TailRecord): TailRecord {
  const primary = record.isInvocation ? record : existing.isInvocation ? existing : record
  const logs = [...existing.logs, ...record.logs]
    .filter((log, index, list) => list.findIndex(candidate =>
      candidate.timestamp === log.timestamp
        && candidate.level === log.level
        && formatTailLogMessage(candidate.message) === formatTailLogMessage(log.message),
    ) === index)
    .sort((left, right) => {
      if (left.timestamp !== right.timestamp) return left.timestamp - right.timestamp
      if (left.sortKey && right.sortKey) return left.sortKey.localeCompare(right.sortKey)
      return 0
    })
  const exceptions = [...existing.exceptions, ...record.exceptions]
    .filter((exception, index, list) => list.findIndex(candidate =>
      candidate.timestamp === exception.timestamp
        && candidate.name === exception.name
        && formatTailArg(candidate.message) === formatTailArg(exception.message),
    ) === index)
    .sort((left, right) => left.timestamp - right.timestamp)
  const isError = existing.isError
    || record.isError
    || logs.some(log => log.level === "error")
    || exceptions.length > 0

  return {
    ...primary,
    uid: primary.requestId ? `obs-${primary.requestId}` : primary.uid,
    receivedAt: Math.min(existing.receivedAt, record.receivedAt),
    logs,
    exceptions,
    isError,
    outcomeColor: isError ? DANGER : primary.outcomeColor,
    triggerColor: isError ? DANGER : primary.triggerColor,
    observabilityEventIds: Array.from(new Set([
      ...(existing.observabilityEventIds ?? []),
      ...(record.observabilityEventIds ?? []),
    ])),
    searchIndex: [existing.searchIndex, record.searchIndex].filter(Boolean).join("\n"),
  }
}

export function mergeObservabilityRecords(records: TailRecord[]): TailRecord[] {
  const grouped = new Map<string, TailRecord>()
  for (const record of records) {
    const groupKey = record.requestId ? `request:${record.requestId}` : `event:${record.uid}`
    const existing = grouped.get(groupKey)
    if (!existing) {
      grouped.set(groupKey, record)
      continue
    }

    const existingIds = new Set(existing.observabilityEventIds ?? [])
    const recordIds = record.observabilityEventIds ?? []
    if (recordIds.length > 0 && recordIds.every(eventId => existingIds.has(eventId))) continue
    grouped.set(groupKey, mergeObservabilityPair(existing, record))
  }

  return Array.from(grouped.values()).sort((left, right) =>
    (right.raw.eventTimestamp || right.receivedAt) - (left.raw.eventTimestamp || left.receivedAt),
  )
}

export function formatTailRecordText(record: TailRecord): string {
  const lines: string[] = [
    `[${record.timeText}] ${record.title} (${record.outcomeLabel})`,
  ]
  if (record.subtitle) lines.push(record.subtitle)
  if (record.requestUrl) lines.push(`URL: ${record.requestUrl}`)
  if (record.requestId) lines.push(`Request ID: ${record.requestId}`)
  if (record.rayId) lines.push(`Ray ID: ${record.rayId}`)
  if (record.traceId) lines.push(`Trace ID: ${record.traceId}`)
  for (const [label, headers] of [
    ["Request headers", record.requestHeaders],
    ["Response headers", record.responseHeaders],
  ] as Array<[string, Record<string, string> | undefined]>) {
    if (!headers) continue
    lines.push(`${label}:`)
    for (const [key, value] of Object.entries(headers)) lines.push(`${key}: ${value}`)
  }
  for (const log of record.logs) {
    lines.push(`[${tailLogLevelLabel(log.level)}] ${formatTailLogMessage(log.message)}`)
  }
  for (const exception of record.exceptions) {
    lines.push(`[EXCEPTION] ${exception.name}: ${formatTailArg(exception.message)}`)
    if (exception.stack) lines.push(exception.stack)
  }
  if (record.httpStatus != null) lines.push(`HTTP ${record.httpStatus}`)
  if (record.cpuTimeMs != null) lines.push(`CPU ${record.cpuTimeMs}ms`)
  if (record.wallTimeMs != null) lines.push(`Wall time ${record.wallTimeMs}ms`)
  return lines.join("\n")
}
