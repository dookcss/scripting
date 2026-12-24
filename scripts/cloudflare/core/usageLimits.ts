import { BRAND, DANGER, WARNING } from "./theme"

const GB = 1_000_000_000
const MB = 1_000_000

export const FREE_LIMITS = {
  workers: {
    requestsPerDay: 100_000,
  },
  kv: {
    readsPerDay: 100_000,
    writesPerDay: 1_000,
    storageBytes: 1 * GB,
  },
  d1: {
    rowsReadPerDay: 5_000_000,
    rowsWrittenPerDay: 100_000,
    storageBytes: 5 * GB,
  },
  r2: {
    storageBytes: 10 * GB,
    classAPerMonth: 1_000_000,
    classBPerMonth: 10_000_000,
  },
} as const

export function formatCount(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—"
  const v = Math.max(0, Math.round(n))
  if (v < 10_000) return String(v)
  if (v < 100_000_000) {
    const wan = v / 10_000
    const s = wan >= 100 ? String(Math.round(wan)) : wan.toFixed(wan >= 10 ? 0 : 1)
    return s.replace(/\.0$/, "") + "万"
  }
  const yi = v / 100_000_000
  const s = yi.toFixed(yi >= 10 ? 0 : 1)
  return s.replace(/\.0$/, "") + "亿"
}

export function formatBytes(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—"
  const v = Math.max(0, n)
  if (v < 1000) return Math.round(v) + " B"
  if (v < MB) {
    const kb = v / 1000
    return (kb >= 100 ? Math.round(kb) : kb.toFixed(1)).toString().replace(/\.0$/, "") + " KB"
  }
  if (v < GB) {
    const mb = v / MB
    return (mb >= 100 ? Math.round(mb) : mb.toFixed(1)).toString().replace(/\.0$/, "") + " MB"
  }
  const gb = v / GB
  return (gb >= 100 ? Math.round(gb) : gb.toFixed(1)).toString().replace(/\.0$/, "") + " GB"
}

export function formatMs(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—"
  const v = Math.max(0, n)
  if (v < 1000) return `${Math.round(v)} ms`
  const sec = v / 1000
  if (sec < 60) {
    const s = sec >= 10 ? sec.toFixed(1) : sec.toFixed(2)
    return `${s.replace(/\.?0+$/, "")} s`
  }
  const mins = Math.floor(sec / 60)
  const remSec = Math.round(sec % 60)
  if (mins < 60) {
    return remSec > 0 ? `${mins}分${remSec}秒` : `${mins}分钟`
  }
  const hours = Math.floor(mins / 60)
  const remMin = mins % 60
  return remMin > 0 ? `${hours}小时${remMin}分` : `${hours}小时`
}

export function formatUsedLimit(
  used: number | null | undefined,
  limit: number | null | undefined,
  kind: "count" | "bytes" | "ms" = "count"
): string {
  const fmt =
    kind === "bytes" ? formatBytes : kind === "ms" ? formatMs : formatCount
  if (used == null || !Number.isFinite(used)) return "—"
  if (limit == null || !Number.isFinite(limit) || limit <= 0) return fmt(used)
  return fmt(used) + " / " + fmt(limit)
}

export function progressRatio(
  used: number | null | undefined,
  limit: number | null | undefined
): number {
  if (used == null || limit == null || !Number.isFinite(used) || !Number.isFinite(limit) || limit <= 0) {
    return 0
  }
  return Math.min(1, Math.max(0, used / limit))
}

export function progressColor(ratio: number): any {
  if (ratio >= 0.9) return DANGER
  if (ratio >= 0.75) return WARNING
  return BRAND
}

export function utcTodayRange(): { start: string; end: string; date: string } {
  const now = new Date()
  const y = now.getUTCFullYear()
  const m = String(now.getUTCMonth() + 1).padStart(2, "0")
  const d = String(now.getUTCDate()).padStart(2, "0")
  const date = `${y}-${m}-${d}`
  return {
    date,
    start: `${date}T00:00:00.000Z`,
    end: now.toISOString(),
  }
}

export function utcMonthRange(): { start: string; end: string; dateStart: string; dateEnd: string } {
  const now = new Date()
  const y = now.getUTCFullYear()
  const m = String(now.getUTCMonth() + 1).padStart(2, "0")
  const d = String(now.getUTCDate()).padStart(2, "0")
  const dateStart = `${y}-${m}-01`
  const dateEnd = `${y}-${m}-${d}`
  return {
    dateStart,
    dateEnd,
    start: `${dateStart}T00:00:00.000Z`,
    end: now.toISOString(),
  }
}

const R2_CLASS_A = new Set([
  "listbuckets",
  "putbucket",
  "listobjects",
  "putobject",
  "copyobject",
  "completemultipartupload",
  "createmultipartupload",
  "lifecyclestoragetiertransition",
  "listmultipartuploads",
  "uploadpart",
  "uploadpartcopy",
  "listparts",
  "putbucketencryption",
  "putbucketcors",
  "putbucketlifecycleconfiguration",
])

const R2_CLASS_B = new Set([
  "headbucket",
  "headobject",
  "getobject",
  "usagesummary",
  "getbucketencryption",
  "getbucketlocation",
  "getbucketcors",
  "getbucketlifecycleconfiguration",
])

export function r2ClassOfAction(actionType?: string): "A" | "B" | "other" {
  const k = String(actionType || "").toLowerCase().replace(/[^a-z]/g, "")
  if (R2_CLASS_A.has(k)) return "A"
  if (R2_CLASS_B.has(k)) return "B"
  if (k.includes("put") || k.includes("list") || k.includes("copy") || k.includes("create") || k.includes("upload") || k.includes("complete")) {
    return "A"
  }
  if (k.includes("get") || k.includes("head")) return "B"
  return "other"
}
