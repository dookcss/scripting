export function errMsg(e: unknown): string {
  return e instanceof Error ? e.message : String(e)
}

export function parseDate(value?: unknown): Date | null {
  if (value === undefined || value === null || value === "") return null
  if (value instanceof Date) {
    return Number.isNaN(value.getTime()) ? null : value
  }
  if (typeof value === "number") {
    if (value <= 0 || Number.isNaN(value)) return null
    return new Date(value < 10_000_000_000 ? value * 1000 : value)
  }
  if (typeof value === "string") {
    const trimmed = value.trim()
    if (!trimmed || trimmed === "0" || trimmed === "-" || trimmed === "null" || trimmed === "undefined") {
      return null
    }
    if (/^\d+(\.\d+)?$/.test(trimmed)) {
      const num = Number(trimmed)
      if (num <= 0 || Number.isNaN(num)) return null
      return new Date(num < 10_000_000_000 ? num * 1000 : num)
    }
    let d = new Date(trimmed)
    if (!Number.isNaN(d.getTime())) return d
    d = new Date(trimmed.replace(/-/g, "/"))
    if (!Number.isNaN(d.getTime())) return d
    d = new Date(trimmed.replace(" ", "T"))
    if (!Number.isNaN(d.getTime())) return d
  }
  return null
}

export function formatTime(value?: unknown): string {
  const d = parseDate(value)
  if (!d) return "-"
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(
    d.getDate(),
  )} ${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}`
}

export function getFileMtime(item: unknown): unknown {
  if (!item || typeof item !== "object") return undefined
  const r = item as Record<string, unknown>
  return (
    r.mtime ??
    r.mtimeMs ??
    r.mtime_ms ??
    r.createTime ??
    r.create_time ??
    r.updateTime ??
    r.update_time ??
    r.updatedAt ??
    r.updated_at ??
    r.modifyTime ??
    r.modify_time ??
    r.lastModified ??
    r.last_modified ??
    r.time ??
    r.timestamp ??
    r.birthtime ??
    r.birthtimeMs ??
    r.ctime ??
    r.ctimeMs
  )
}

export function formatDuration(seconds?: number | null): string {
  if (seconds === undefined || seconds === null || seconds <= 0) return "-"
  const total = Math.round(seconds)
  const days = Math.floor(total / 86400)
  const hours = Math.floor((total % 86400) / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const secs = total % 60

  let text = `${secs}秒`
  if (minutes > 0) text = `${minutes}分 ${text}`
  if (hours > 0) text = `${hours}时 ${text}`
  if (days > 0) text = `${days}天 ${text}`
  return text
}

export function formatSize(size?: number): string {
  if (!size || size <= 0) return "0 B"
  if (size < 1024) return `${size} B`
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`
  return `${(size / 1024 / 1024).toFixed(1)} MB`
}

export function relativeTime(seconds?: number | null): string {
  if (!seconds || seconds <= 0) return "-"
  const now = Date.now() / 1000
  const diff = now - seconds
  if (diff < -60) return formatTime(seconds)
  if (diff < 60) return "刚刚"
  if (diff < 3600) return `${Math.floor(diff / 60)}分钟前`
  if (diff < 86400) return `${Math.floor(diff / 3600)}小时前`

  const d = new Date(seconds * 1000)
  const today = new Date()
  const yesterday = new Date(today)
  yesterday.setDate(today.getDate() - 1)
  const p = (n: number) => String(n).padStart(2, "0")
  const hm = `${p(d.getHours())}:${p(d.getMinutes())}`

  const sameDay = (a: Date, b: Date) =>
    a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()

  if (sameDay(d, yesterday)) return `昨天 ${hm}`
  if (d.getFullYear() === today.getFullYear()) return `${d.getMonth() + 1}月${d.getDate()}日 ${hm}`
  return `${d.getFullYear()}年${d.getMonth() + 1}月${d.getDate()}日 ${hm}`
}

export function getFileExtension(filename: string): string {
  const base = filename.split("/").pop() ?? filename
  const dotIdx = base.lastIndexOf(".")
  if (dotIdx <= 0 || dotIdx === base.length - 1) return ""
  return base.slice(dotIdx + 1).toLowerCase()
}

export function isBackupFile(filename: string): boolean {
  const lower = filename.toLowerCase()
  return (
    lower.endsWith(".bak") ||
    lower.includes(".bak.") ||
    lower.endsWith(".old") ||
    lower.endsWith(".tmp") ||
    lower.endsWith(".swp")
  )
}

const SCRIPT_TYPE_PRIORITY: Record<string, number> = {

  js: 10,
  mjs: 11,
  cjs: 12,
  ts: 13,
  py: 20,
  pyc: 21,
  sh: 30,
  bash: 31,
  zsh: 32,
  html: 40,
  htm: 41,
  css: 42,

  json: 50,
  json5: 51,
  yaml: 52,
  yml: 53,
  toml: 54,
  conf: 55,
  ini: 56,
  env: 57,

  md: 60,
  txt: 61,
  log: 62,
}

export function sortScriptFiles<T extends { title: string; type?: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const aIsDir = a.type === "directory"
    const bIsDir = b.type === "directory"

    if (aIsDir && !bIsDir) return -1
    if (!aIsDir && bIsDir) return 1
    if (aIsDir && bIsDir) {
      return a.title.localeCompare(b.title, "zh-CN", { numeric: true, sensitivity: "base" })
    }

    const aIsBak = isBackupFile(a.title)
    const bIsBak = isBackupFile(b.title)
    if (!aIsBak && bIsBak) return -1
    if (aIsBak && !bIsBak) return 1

    const aExt = getFileExtension(a.title)
    const bExt = getFileExtension(b.title)

    const aPri = SCRIPT_TYPE_PRIORITY[aExt] ?? 80
    const bPri = SCRIPT_TYPE_PRIORITY[bExt] ?? 80

    if (aPri !== bPri) return aPri - bPri

    if (aExt !== bExt) {
      return aExt.localeCompare(bExt, "zh-CN", { numeric: true })
    }

    return a.title.localeCompare(b.title, "zh-CN", { numeric: true, sensitivity: "base" })
  })
}

export function detectCodeLang(filename: string): string {
  const ext = getFileExtension(filename)
  if (!ext) return "txt"
  if (["tsx"].includes(ext)) return "tsx"
  if (["ts", "mts", "cts"].includes(ext)) return "ts"
  if (["jsx"].includes(ext)) return "jsx"
  if (["js", "mjs", "cjs"].includes(ext)) return "js"
  if (["py", "pyw"].includes(ext)) return "py"
  if (["json", "json5"].includes(ext)) return "json"
  if (["md", "markdown"].includes(ext)) return "md"
  if (["html", "htm"].includes(ext)) return "html"
  if (ext === "css") return "css"
  if (["yaml", "yml"].includes(ext)) return "yaml"
  if (["sh", "bash", "zsh", "shell"].includes(ext)) return "sh"
  if (["conf", "env", "ini", "properties", "list", "cfg"].includes(ext)) return "conf"
  return "txt"
}
