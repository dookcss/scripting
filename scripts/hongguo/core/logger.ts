const DEBUG_KEY = "hongguo.debug"

const LOG_DIR_NAME = "hongguo-logs"

const LOG_FILE_NAME = "run.log"

const PREV_LOG_FILE_NAME = "run.prev.log"

const LOG_MAX_BYTES = 512 * 1024

const DEFAULT_TAIL_LINES = 120

export type LogLevel = "debug" | "info" | "warn" | "error"

let debugEnabledCache: boolean | null = null

let logBytesCache = -1

function logDirectory(): string {
  return `${FileManager.appGroupDocumentsDirectory}/${LOG_DIR_NAME}`
}

function logFilePath(): string {
  return `${logDirectory()}/${LOG_FILE_NAME}`
}

export function getLogFilePath(): string {
  return logFilePath()
}

function ensureLogDirectory(): void {
  const directory = logDirectory()
  if (!FileManager.existsSync(directory)) {
    FileManager.createDirectorySync(directory, true)
  }
}

export function isDebugEnabled(): boolean {
  if (debugEnabledCache === null) {
    try {
      debugEnabledCache = Storage.get<boolean>(DEBUG_KEY) === true
    } catch {
      debugEnabledCache = false
    }
  }
  return debugEnabledCache
}

export function setDebugEnabled(enabled: boolean): boolean {
  debugEnabledCache = enabled
  try {
    Storage.set(DEBUG_KEY, enabled)
  } catch {

  }
  return enabled
}

function pad(value: number, width = 2): string {
  return String(value).padStart(width, "0")
}

function timestamp(): string {
  const now = new Date()
  return (
    `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ` +
    `${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}.` +
    `${pad(now.getMilliseconds(), 3)}`
  )
}

function formatArg(value: unknown): string {
  if (value instanceof Error) {
    return value.stack || `${value.name}: ${value.message}`
  }
  if (typeof value === "string") return value
  if (value === null || value === undefined) return String(value)
  if (typeof value === "number" || typeof value === "boolean") return String(value)

  try {
    return JSON.stringify(value)
  } catch {
    return String(value)
  }
}

function utf8Length(text: string): number {
  let bytes = 0
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (code < 0x80) bytes += 1
    else if (code < 0x800) bytes += 2
    else if (code >= 0xd800 && code <= 0xdbff) {

      bytes += 4
      i++
    } else bytes += 3
  }
  return bytes
}

function currentLogBytes(): number {
  if (logBytesCache >= 0) return logBytesCache
  try {
    logBytesCache = FileManager.existsSync(logFilePath())
      ? FileManager.statSync(logFilePath()).size
      : 0
  } catch {
    logBytesCache = 0
  }
  return logBytesCache
}

function rotateIfNeeded(): void {
  if (currentLogBytes() < LOG_MAX_BYTES) return

  try {
    const previous = `${logDirectory()}/${PREV_LOG_FILE_NAME}`
    if (FileManager.existsSync(previous)) FileManager.removeSync(previous)
    FileManager.renameSync(logFilePath(), previous)
  } catch {

    try {
      FileManager.removeSync(logFilePath())
    } catch {}
  }

  logBytesCache = 0
}

function appendToFile(line: string): void {
  try {
    ensureLogDirectory()
    rotateIfNeeded()
    FileManager.appendTextSync(logFilePath(), `${line}\n`)
    logBytesCache = currentLogBytes() + utf8Length(line) + 1
  } catch {

  }
}

function emit(level: LogLevel, scope: string, args: unknown[]): void {
  if (level === "debug" && !isDebugEnabled()) return

  const message = args.map(formatArg).join(" ")
  const line = `[${timestamp()}] [${level.toUpperCase()}] [${scope}] ${message}`

  if (level === "error") console.error(line)
  else if (level === "warn") console.warn(line)
  else console.log(line)

  appendToFile(line)
}

export function logDebug(scope: string, ...args: unknown[]): void {
  emit("debug", scope, args)
}

export function logInfo(scope: string, ...args: unknown[]): void {
  emit("info", scope, args)
}

export function logWarn(scope: string, ...args: unknown[]): void {
  emit("warn", scope, args)
}

export function logError(scope: string, ...args: unknown[]): void {
  emit("error", scope, args)
}

export function getLogSize(): number {
  try {
    return FileManager.existsSync(logFilePath()) ? FileManager.statSync(logFilePath()).size : 0
  } catch {
    return 0
  }
}

export function readLogTail(maxLines = DEFAULT_TAIL_LINES): string {
  try {
    if (!FileManager.existsSync(logFilePath())) return ""
    const content = FileManager.readAsStringSync(logFilePath())
    if (!content) return ""

    const lines = content.split("\n")

    if (lines.length > 0 && lines[lines.length - 1] === "") lines.pop()

    return lines.slice(-maxLines).join("\n")
  } catch {
    return ""
  }
}

export function clearLog(): void {
  try {
    if (FileManager.existsSync(logFilePath())) FileManager.removeSync(logFilePath())
    logBytesCache = 0
  } catch {

  }
}
