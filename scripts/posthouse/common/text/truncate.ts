import { normalizeText } from "./normalize"

export type TruncatedContent = {
  content: string
  truncated: boolean
}

const MIN_BOUNDARY_RATIO = 0.75

function findBoundary(value: string, limit: number, format: "text" | "html"): number {
  const minimum = Math.floor(limit * MIN_BOUNDARY_RATIO)
  const candidates = format === "html"
    ? [value.lastIndexOf(">", limit), value.lastIndexOf("\n", limit)]
    : [value.lastIndexOf("\n\n", limit), value.lastIndexOf("\n", limit), value.lastIndexOf("。", limit)]
  const boundary = candidates.find(index => index >= minimum)
  return boundary == null ? limit : boundary + 1
}

export function truncateContent(
  value: string,
  limit: number,
  format: "text" | "html" = "text",
): TruncatedContent {
  const normalized = format === "text" ? normalizeText(value) : value.trim()
  if (normalized.length <= limit) {
    return { content: normalized, truncated: false }
  }

  const end = findBoundary(normalized, limit, format)
  return {
    content: normalized.slice(0, end).trim(),
    truncated: true,
  }
}
