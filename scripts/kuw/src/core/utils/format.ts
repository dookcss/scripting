import { QueueMode } from "../../domain/music/queue"

export type PlayModeLike = QueueMode | "single"

export function formatDuration(sec: number): string {
  if (!isFinite(sec) || sec <= 0) return "0:00"
  const m = Math.floor(sec / 60)
  const s = Math.floor(sec % 60)
  return `${m}:${s < 10 ? "0" : ""}${s}`
}

export function formatCount(count?: number | string): string {
  if (count == null || count === "") return ""
  const num = typeof count === "string" ? Number(count) : count
  if (!num || isNaN(num) || num <= 0) return ""
  if (num >= 1e8) {
    return `${(num / 1e8).toFixed(1).replace(/\.0$/, "")}亿`
  }
  if (num >= 1e4) {
    return `${(num / 1e4).toFixed(1).replace(/\.0$/, "")}万`
  }
  return String(Math.floor(num))
}

export function formatBytes(bytes: number): string {
  if (!isFinite(bytes) || bytes <= 0) return "0 KB"
  const units = ["B", "KB", "MB", "GB"]
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1)
  return `${Number((bytes / Math.pow(1024, index)).toFixed(1))} ${units[index]}`
}

export function formatPlayModeIcon(mode: PlayModeLike | string): string {
  switch (mode) {
    case "shuffle":
      return "shuffle"
    case "single":
    case "repeat-one":
      return "repeat.1"
    case "repeat-all":
      return "repeat"
    case "sequential":
    default:
      return "arrow.right.to.line"
  }
}
