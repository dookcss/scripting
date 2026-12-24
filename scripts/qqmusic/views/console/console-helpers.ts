import type { Color } from "scripting"
import type { DiagnosticEntry, LogLevel } from "../../core/logger"

export type ConsoleLevelFilter = "all" | LogLevel

export interface LevelSummary {
  all: number
  error: number
  warn: number
  info: number
  debug: number
}

export interface LevelMeta {
  label: string
  icon: string
  color: Color
  pillBg: Color
  cardBorder: Color
}

export interface ParsedLogDetail {
  title: string
  summary: string
  traceId: string
  prettyBody: string
  stackText: string
}

export const CONSOLE_LEVEL_FILTERS: ReadonlyArray<{
  key: ConsoleLevelFilter
  label: string
}> = [
  { key: "all", label: "全部" },
  { key: "error", label: "错误" },
  { key: "warn", label: "警告" },
  { key: "info", label: "信息" },
  { key: "debug", label: "调试" },
]

export function summarizeLevels(entries: readonly DiagnosticEntry[]): LevelSummary {
  const summary: LevelSummary = { all: entries.length, error: 0, warn: 0, info: 0, debug: 0 }
  for (const item of entries) {
    if (item.level === "error") summary.error += 1
    else if (item.level === "warn") summary.warn += 1
    else if (item.level === "info") summary.info += 1
    else summary.debug += 1
  }
  return summary
}

export function filterDiagnosticEntries(
  entries: readonly DiagnosticEntry[],
  levelFilter: ConsoleLevelFilter,
  query: string,
  newestFirst: boolean,
): DiagnosticEntry[] {
  const needle = query.trim().toLowerCase()
  const matched: DiagnosticEntry[] = []

  for (const item of entries) {
    if (levelFilter !== "all" && item.level !== levelFilter) continue
    if (needle) {
      const hit =
        item.tag.toLowerCase().includes(needle) ||
        item.event.toLowerCase().includes(needle) ||
        item.message.toLowerCase().includes(needle) ||
        item.line.toLowerCase().includes(needle)
      if (!hit) continue
    }
    matched.push(item)
  }

  return newestFirst ? matched.reverse() : matched
}

export function formatConsoleClock(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return "--:--:--"
  return new Date(timestamp + 8 * 60 * 60 * 1000).toISOString().slice(11, 23)
}

export function formatFullDiagnosticTime(timestamp: number): string {
  if (!Number.isFinite(timestamp) || timestamp <= 0) return "未知时间"
  return new Date(timestamp + 8 * 60 * 60 * 1000).toISOString().slice(0, 23).replace("T", " ")
}

export function describeLevelMeta(level: LogLevel, isDark: boolean): LevelMeta {
  switch (level) {
    case "error":
      return {
        label: "错误",
        icon: "xmark.octagon.fill",
        color: "systemRed",
        pillBg: isDark ? "rgba(255, 69, 58, 0.18)" : "rgba(255, 59, 48, 0.11)",
        cardBorder: isDark ? "rgba(255, 69, 58, 0.34)" : "rgba(255, 59, 48, 0.24)",
      }
    case "warn":
      return {
        label: "警告",
        icon: "exclamationmark.triangle.fill",
        color: "systemOrange",
        pillBg: isDark ? "rgba(255, 159, 10, 0.18)" : "rgba(255, 149, 0, 0.12)",
        cardBorder: isDark ? "rgba(255, 159, 10, 0.30)" : "rgba(255, 149, 0, 0.22)",
      }
    case "info":
      return {
        label: "信息",
        icon: "info.circle.fill",
        color: "systemBlue",
        pillBg: isDark ? "rgba(10, 132, 255, 0.16)" : "rgba(0, 122, 255, 0.10)",
        cardBorder: isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.06)",
      }
    default:
      return {
        label: "调试",
        icon: "ladybug.fill",
        color: "secondaryLabel",
        pillBg: isDark ? "rgba(255, 255, 255, 0.09)" : "rgba(0, 0, 0, 0.06)",
        cardBorder: isDark ? "rgba(255, 255, 255, 0.08)" : "rgba(0, 0, 0, 0.06)",
      }
  }
}

function formatCompactScalar(value: unknown): string {
  if (typeof value === "string") return value
  if (typeof value === "number" || typeof value === "boolean") return String(value)
  return ""
}

function unescapeStackLines(raw: string): string {
  return raw.replace(/\\n/g, "\n").replace(/\\t/g, "  ").trim()
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

export function parseLogPayload(entry: DiagnosticEntry): ParsedLogDetail {
  const rawMessage = entry.message.trim()
  const defaultTitle = entry.event || (rawMessage.split("\n")[0] ?? entry.tag) || "日志记录"

  if (!rawMessage) {
    return {
      title: defaultTitle,
      summary: "",
      traceId: "",
      prettyBody: "",
      stackText: "",
    }
  }

  let parsed: unknown = null
  let isJson = false
  if (rawMessage.startsWith("{") || rawMessage.startsWith("[")) {
    try {
      parsed = JSON.parse(rawMessage)
      isJson = true
    } catch {
      isJson = false
    }
  }

  if (!isJson || !isPlainRecord(parsed)) {
    return {
      title: entry.event ? entry.event : defaultTitle,
      summary: entry.event ? rawMessage : (rawMessage === defaultTitle ? "" : rawMessage),
      traceId: "",
      prettyBody: isJson ? JSON.stringify(parsed, null, 2) : rawMessage,
      stackText: "",
    }
  }

  const traceId = typeof parsed.traceId === "string" ? parsed.traceId : ""
  const summaryParts: string[] = []
  let stackText = ""
  const cloned: Record<string, unknown> = {}

  for (const [key, val] of Object.entries(parsed)) {
    if (key === "error" && isPlainRecord(val)) {
      const errMsg = typeof val.message === "string" ? val.message : ""
      const errName = typeof val.name === "string" ? val.name : ""
      if (errMsg) summaryParts.push(errMsg)
      else if (errName) summaryParts.push(errName)

      if (typeof val.stack === "string" && val.stack.trim()) {
        stackText = unescapeStackLines(val.stack)
        const { stack: _omitted, ...restErr } = val
        if (Object.keys(restErr).length > 0) cloned[key] = restErr
      } else {
        cloned[key] = val
      }
      continue
    }

    if (key === "stack" && typeof val === "string" && val.trim()) {
      stackText = unescapeStackLines(val)
      continue
    }

    cloned[key] = val
  }

  const priorityKeys = ["reason", "message", "status", "stage", "elapsedMs", "version", "enabled"]
  const usedKeys = new Set<string>(["traceId", "error", "stack"])

  for (const key of priorityKeys) {
    if (!(key in parsed) || usedKeys.has(key)) continue
    usedKeys.add(key)
    const val = parsed[key]
    if (key === "elapsedMs" && typeof val === "number") {
      summaryParts.push(`${val}ms`)
      continue
    }
    const text = formatCompactScalar(val)
    if (text) summaryParts.push(`${key}=${text}`)
  }

  for (const [key, val] of Object.entries(parsed)) {
    if (summaryParts.length >= 4) break
    if (usedKeys.has(key)) continue
    const text = formatCompactScalar(val)
    if (text) summaryParts.push(`${key}=${text}`)
  }

  const prettyBody = Object.keys(cloned).length > 0 ? JSON.stringify(cloned, null, 2) : ""

  return {
    title: defaultTitle,
    summary: summaryParts.join(" · "),
    traceId,
    prettyBody,
    stackText,
  }
}

export function formatEntryForCopy(entry: DiagnosticEntry): string {
  return entry.line + (entry.repeats > 1
    ? ` [共${entry.repeats}次，末次=${formatFullDiagnosticTime(entry.lastAt)}]`
    : "")
}

export function formatFilterChipText(label: string, count: number): string {
  if (count > 99) return `${label} 99+`
  return `${label} ${count}`
}

export function filterChipColor(filter: ConsoleLevelFilter): Color {
  switch (filter) {
    case "error":
      return "systemRed"
    case "warn":
      return "systemOrange"
    case "info":
      return "systemBlue"
    default:
      return "label"
  }
}
