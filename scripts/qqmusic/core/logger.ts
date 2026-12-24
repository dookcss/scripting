import { STORAGE_KEY_DEBUG_LOG } from "./config"
import { formatLogValue, redactText } from "./log-redaction"

export type LogLevel = "debug" | "info" | "warn" | "error"
type LogArg = unknown | (() => unknown)
export type LogFields = Record<string, unknown>
export interface Logger {
  debug: (...args: LogArg[]) => void
  info: (...args: LogArg[]) => void
  warn: (...args: LogArg[]) => void
  error: (...args: LogArg[]) => void
  event: (level: LogLevel, event: string, fields?: LogFields | (() => LogFields)) => void
}
export interface DiagnosticEntry {
  id: number
  timestamp: number
  lastAt: number
  level: LogLevel
  tag: string
  event: string
  message: string
  repeats: number
  line: string
}

export interface DiagnosticSessionMeta {
  version: string
  sessionId: string
  capacity: number
}

interface LogEntry extends DiagnosticEntry {
  signature: string
}

export const LOG_LIMITS = { entries: 300, characters: 128 * 1024, line: 4096, repeatWindowMs: 2000 } as const
const entries: LogEntry[] = []
const sessionId = Date.now().toString(36) + "-" + Math.random().toString(36).slice(2, 8)
let appVersion = "未知"
let sequence = 0, traceSequence = 0, characters = 0
let revision = 0
let enabled = false
try { enabled = Storage.get<boolean>(STORAGE_KEY_DEBUG_LOG) === true } catch {  }

export function newTraceId(prefix = "play"): string { return prefix + "-" + sessionId + "-" + (++traceSequence) }
export function isDebugLogEnabled(): boolean { return enabled }
export function recordAppStart(version: string): void {
  appVersion = formatLogValue(version)
  write("info", "app", "app.started", [{ version: appVersion, sessionId }], true)
}

function evaluate(arg: LogArg): unknown {
  try { return typeof arg === "function" ? arg() : arg }
  catch { return "[日志参数求值失败]" }
}

function formatDiagnosticTime(timestamp: number): string {
  return new Date(timestamp + 8 * 60 * 60 * 1000).toISOString().replace(/Z$/, "+08:00")
}

function write(level: LogLevel, tag: string, event: string, args: LogArg[], force = false): void {
  if (!force && !enabled && level !== "warn" && level !== "error") return

  try {
    const message = args.slice(0, 10).map(arg => formatLogValue(evaluate(arg))).join(" ")
    const safeTag = redactText(tag)
    const safeEvent = redactText(event)
    const rawContent = "[" + safeTag + "] " + safeEvent + (message ? " " + message : "")
    const content = rawContent.length > LOG_LIMITS.line - 120 ? rawContent.slice(0, LOG_LIMITS.line - 140) + "…[已截断]" : rawContent
    const signature = level + " " + content
    const now = Date.now(), last = entries[entries.length - 1]
    if (last && last.signature === signature && now - last.lastAt < LOG_LIMITS.repeatWindowMs) {
      last.repeats++; last.lastAt = now; revision++
      return
    }
    const id = ++sequence
    const line = formatDiagnosticTime(now) + " #" + id + " [" + level.toUpperCase() + "] " + content
    entries.push({
      id,
      timestamp: now,
      lastAt: now,
      level,
      tag: safeTag,
      event: safeEvent,
      message,
      repeats: 1,
      line,
      signature,
    })
    characters += line.length
    revision++
    while (entries.length > LOG_LIMITS.entries || characters > LOG_LIMITS.characters) characters -= entries.shift()!.line.length
    if (level === "error") console.error(line)
    else if (level === "warn") console.warn(line)
    else console.log(line)
  } catch {  }
}

export function createLogger(tag: string): Logger {
  return {
    debug: (...args) => write("debug", tag, "", args),
    info: (...args) => write("info", tag, "", args),
    warn: (...args) => write("warn", tag, "", args),
    error: (...args) => write("error", tag, "", args),
    event: (level, event, fields) => write(level, tag, event, fields ? [fields] : []),
  }
}

export function setDebugLogEnabled(value: boolean): void {
  enabled = value
  try { Storage.set(STORAGE_KEY_DEBUG_LOG, value) }
  catch (error) { write("warn", "log", "settings.persist_failed", [{ error }]) }
  write("info", "log", "settings.changed", [{ enabled }], true)
}

export function getDiagnosticLogCount(): number { return entries.length }

export function getDiagnosticLogRevision(): number { return revision }

export function getDiagnosticEntries(): DiagnosticEntry[] {
  return entries.map(({ id, timestamp, lastAt, level, tag, event, message, repeats, line }) => ({
    id,
    timestamp,
    lastAt,
    level,
    tag,
    event,
    message,
    repeats,
    line,
  }))
}

export function getDiagnosticSessionMeta(): DiagnosticSessionMeta {
  return {
    version: appVersion,
    sessionId,
    capacity: LOG_LIMITS.entries,
  }
}

export function exportDiagnosticLogs(): string {
  const header = "QQ音乐诊断日志 | version=" + appVersion + " | session=" + sessionId + " | debug=" + enabled + " | entries=" + entries.length +
    "\n仅本窗口最近记录（中国标准时间 UTC+8）；敏感键/URL参数已过滤，分享前仍请检查歌曲等个人信息。\n"
  return header + entries.map(item => item.line + (item.repeats > 1 ?
    " [共" + item.repeats + "次，末次=" + formatDiagnosticTime(item.lastAt) + "]" : "")).join("\n")
}

export function clearDiagnosticLogs(): void { entries.length = 0; characters = 0; revision++ }

export function emitProbeLog(): void {
  let stored: unknown
  try { stored = Storage.get<boolean>(STORAGE_KEY_DEBUG_LOG) } catch { stored = "[读取失败]" }
  write("info", "log", "probe", [{ enabled, stored, sessionId }], true)
}
