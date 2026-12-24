export function formatCount(value: number | string | undefined): string {
  const num = Number(value ?? 0)
  if (!Number.isFinite(num) || num <= 0) return "0"

  if (num >= 100_000_000) return `${trimZero(num / 100_000_000)}亿`
  if (num >= 10_000) return `${trimZero(num / 10_000)}万`
  return String(Math.floor(num))
}

function trimZero(value: number): string {
  const rounded = Math.round(value * 10) / 10
  return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1)
}

export function formatDuration(seconds: number | string | undefined): string {
  const total = Math.floor(Number(seconds ?? 0))
  if (!Number.isFinite(total) || total <= 0) return "00:00"

  const minutes = Math.floor(total / 60)
  const secs = total % 60
  return `${String(minutes).padStart(2, "0")}:${String(secs).padStart(2, "0")}`
}

export function formatRelativeTime(timestamp: string | number | undefined): string {
  const seconds = Number(timestamp ?? 0)
  if (!Number.isFinite(seconds) || seconds <= 0) return ""

  const elapsed = Math.floor(Date.now() / 1000) - seconds
  if (elapsed < 60) return "刚刚"
  if (elapsed < 3600) return `${Math.floor(elapsed / 60)}分钟前`
  if (elapsed < 86400) return `${Math.floor(elapsed / 3600)}小时前`
  if (elapsed < 86400 * 30) return `${Math.floor(elapsed / 86400)}天前`
  if (elapsed < 86400 * 365) return `${Math.floor(elapsed / 86400 / 30)}个月前`
  return `${Math.floor(elapsed / 86400 / 365)}年前`
}

export function parsePlayerHref(href: string): { seriesId: string; vid: string } | null {
  const matched = /\/player\/(\d+)\/(\d+)/.exec(href ?? "")
  if (!matched) return null
  return { seriesId: matched[1], vid: matched[2] }
}

export function formatEpisodeLabel(seriesName: string, episodeIndex: number): string {
  const name = seriesName || "未知剧集"
  return episodeIndex >= 0 ? `${name} 第 ${episodeIndex + 1} 集` : name
}

export function formatBytes(bytes: number | undefined): string {
  const value = Number(bytes ?? 0)
  if (!Number.isFinite(value) || value <= 0) return "0 B"

  if (value >= 1024 ** 3) return `${(value / 1024 ** 3).toFixed(2)} GB`
  if (value >= 1024 ** 2) return `${(value / 1024 ** 2).toFixed(1)} MB`
  if (value >= 1024) return `${Math.round(value / 1024)} KB`
  return `${Math.round(value)} B`
}

export function safeCover(url: string | undefined): string {
  return typeof url === "string" ? url : ""
}
