import type { UsageMetric, UsageSummary } from "../API/usage"
import { formatBytes, formatCount } from "../core/usageLimits"
import type { PixelBadgeKind } from "./pixelGlyphs"
import type { PixelTone } from "./pixelTokens"

export type PixelQuotaTone = Extract<PixelTone, "normal" | "warning" | "danger" | "muted">
export type PixelQuotaKind = PixelBadgeKind

export interface PixelQuotaModel {
  kind: PixelQuotaKind
  title: string
  shortTitle: string
  route: string
  usedText: string
  limitText: string
  valueText: string
  percentText: string
  ratio: number | null
  tone: PixelQuotaTone
  hasError: boolean
  extraText: string
  accessibilityValue: string
}

const QUOTA_SPECS = [
  { kind: "workers", key: "workersRequests", title: "Workers", shortTitle: "Workers", unit: "次" },
  { kind: "kv", key: "kvReads", title: "KV 读取", shortTitle: "KV 读", unit: "次" },
  { kind: "d1", key: "d1RowsRead", title: "D1 数据库", shortTitle: "D1 行", unit: "行" },
  { kind: "r2", key: "r2Storage", title: "R2 对象", shortTitle: "R2 存", unit: "bytes" },
] as const

function isValidUsage(value: number | null | undefined): value is number {
  return value != null && Number.isFinite(value) && value >= 0
}

export function formatQuotaPercent(ratio: number): string {
  if (!Number.isFinite(ratio) || ratio < 0) return "—"
  if (ratio === 0) return "0%"
  if (ratio < 0.01) return "<1%"
  if (ratio > 1) return "超额"
  if (ratio === 1) return "100%"
  const percent = ratio * 100
  return `${Math.min(99, Math.floor(percent + Number.EPSILON * percent))}%`
}

function getQuotaTone(ratio: number | null): PixelQuotaTone {
  if (ratio == null) return "muted"
  if (ratio >= 0.9) return "danger"
  if (ratio >= 0.75) return "warning"
  return "normal"
}

function getErrorLabel(error: string): string {
  return /permission|forbidden|authoriz|权限|403/i.test(error) ? "权限不足" : "读取失败"
}

function formatCompactMs(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return "—"
  const v = Math.max(0, n)
  if (v < 1000) return `${Math.round(v)}ms`
  const sec = v / 1000
  if (sec < 60) return `${Math.round(sec)}s`
  const mins = Math.round(sec / 60)
  if (mins < 60) return `${mins}m`
  const hours = (mins / 60).toFixed(1).replace(/\.0$/, "")
  return `${hours}h`
}

function buildExtraText(kind: PixelQuotaKind, usage?: UsageSummary | null): string {
  if (!usage) return "等待同步"
  if (kind === "workers") {
    return `CPU ${formatCompactMs(usage.workersCpuMs.used ?? 0)}`
  }
  if (kind === "kv") {
    return `写 ${formatCount(usage.kvWrites.used)}`
  }
  if (kind === "d1") {
    return `存 ${formatBytes(usage.d1Storage.used)}`
  }
  return `A类 ${formatCount(usage.r2ClassA.used)}`
}

export function buildPixelQuotaModels(usage?: UsageSummary | null, usageError?: string): PixelQuotaModel[] {
  return QUOTA_SPECS.map(spec => {
    const metric: UsageMetric | undefined = usage?.[spec.key]
    const error = metric?.error || (!usage ? usageError : undefined)
    const used = metric?.used
    const limit = metric?.limit
    const hasUsage = isValidUsage(used)
    const hasLimit = isValidUsage(limit) && limit > 0
    const ratio = !error && hasUsage && hasLimit ? Math.min(Number.MAX_VALUE, used / limit) : null
    const formatter = spec.unit === "bytes" ? formatBytes : formatCount
    const rawLimitText = hasLimit ? formatter(limit) : "—"
    let usedText = hasUsage ? formatter(used) : "—"
    if (hasUsage && hasLimit && used < limit && usedText === rawLimitText) {
      usedText = spec.unit === "bytes" ? `<${usedText}` : String(Math.floor(used))
    }
    const suffix = spec.unit === "bytes" ? "" : spec.unit
    const limitText = hasLimit ? `${rawLimitText}${suffix}` : ""
    const valueText = error
      ? getErrorLabel(error)
      : hasLimit
        ? `${usedText} / ${limitText}`
        : `${usedText}${hasUsage ? suffix : ""}`

    return {
      kind: spec.kind,
      title: spec.title,
      shortTitle: spec.shortTitle,
      route: `usage:${spec.kind}`,
      usedText: error ? getErrorLabel(error) : usedText,
      limitText: error ? "" : limitText,
      valueText,
      percentText: error ? "异常" : ratio == null ? "—" : formatQuotaPercent(ratio),
      ratio,
      tone: error ? "danger" : getQuotaTone(ratio),
      hasError: !!error,
      extraText: buildExtraText(spec.kind, usage),
      accessibilityValue: error
        ? getErrorLabel(error)
        : !hasUsage
          ? "暂无用量数据"
          : `${valueText}，${ratio == null ? "限额未知" : formatQuotaPercent(ratio)}，${spec.unit === "bytes" ? "当前存储占用" : "今日 UTC 用量"}`,
    }
  })
}

export function getPixelProgressColumns(width: number, ratio: number | null, unit = 2): {
  total: number
  filled: number
} {
  const total = Number.isFinite(width) && width > 0 && Number.isFinite(unit) && unit > 0
    ? Math.max(1, Math.floor(width / unit))
    : 0
  if (total === 0 || ratio == null || !Number.isFinite(ratio) || ratio <= 0) {
    return { total, filled: 0 }
  }
  const filled = Math.min(total, Math.max(1, Math.floor(total * Math.min(1, ratio))))
  return { total, filled }
}
