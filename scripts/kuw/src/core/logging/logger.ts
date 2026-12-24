type LogLevel = "debug" | "info" | "warn" | "error"

const ENABLED: Record<LogLevel, boolean> = {
  debug: true,
  info: true,
  warn: true,
  error: true,
}

function safeStringify(value: unknown): string {
  if (typeof value === "string") return value
  if (value instanceof Error) return `${value.name}: ${value.message}`
  try {
    const s = JSON.stringify(value)
    if (!s) return String(value)
    return s.length > 800 ? `${s.slice(0, 800)}…(+${s.length - 800})` : s
  } catch {
    return String(value)
  }
}

function emit(level: LogLevel, tag: string, args: unknown[]) {
  if (!ENABLED[level]) return
  const d = new Date()
  const ts = `${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}:${String(d.getSeconds()).padStart(2, "0")}.${String(d.getMilliseconds()).padStart(3, "0")}`
  const msg = args.map((a) => safeStringify(a)).join(" ")
  if (level === "error") {
    console.error(`[kuw:${tag}] ${ts} ${msg}`)
  } else if (level === "warn") {
    console.warn(`[kuw:${tag}] ${ts} ${msg}`)
  } else {
    console.log(`[kuw:${tag}] ${ts} ${msg}`)
  }
}

export const log = {
  debug: (tag: string, ...args: unknown[]) => emit("debug", tag, args),
  info: (tag: string, ...args: unknown[]) => emit("info", tag, args),
  warn: (tag: string, ...args: unknown[]) => emit("warn", tag, args),
  error: (tag: string, ...args: unknown[]) => emit("error", tag, args),
}

export function setDebugLogEnabled(enabled: boolean) {
  ENABLED.debug = enabled
  console.log(`[kuw:logger] 调试日志已${enabled ? "开启" : "关闭"}（debug 级别 ${enabled ? "输出" : "静默"}）`)
}
