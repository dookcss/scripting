import type { PlaylistItem, PlaylistTagCategory } from "../../core/api"

export const FALLBACK_CATEGORY_ID = 165

export interface ResolvedCategorySelection {
  groupIndex: number
  tag: { id: number; name: string } | null
  groupName: string
}

export function resolveInitialCategoryId(
  groups: readonly PlaylistTagCategory[],
  initialCategoryId?: number,
): number {
  if (initialCategoryId && initialCategoryId > 0) return initialCategoryId
  const firstGroup = groups.find(group => group.tags.length > 0)
  return firstGroup?.tags[0]?.id ?? FALLBACK_CATEGORY_ID
}

export function resolveCategorySelection(
  groups: readonly PlaylistTagCategory[],
  categoryId: number,
): ResolvedCategorySelection {
  if (!groups.length) {
    return { groupIndex: 0, tag: null, groupName: "" }
  }
  for (let groupIndex = 0; groupIndex < groups.length; groupIndex++) {
    const group = groups[groupIndex]
    const hit = group.tags.find(tag => tag.id === categoryId)
    if (hit) {
      return {
        groupIndex,
        tag: hit,
        groupName: group.groupName,
      }
    }
  }
  return {
    groupIndex: 0,
    tag: null,
    groupName: "",
  }
}

export function formatCategoryListenCount(count: number): string {
  if (!Number.isFinite(count) || count <= 0) return ""
  if (count >= 100_000_000) return `${(count / 100_000_000).toFixed(1)}亿`
  if (count >= 10_000) return `${(count / 10_000).toFixed(1)}万`
  return String(Math.floor(count))
}

export function formatCategoryPlaylistMeta(item: Pick<PlaylistItem, "creator" | "songCount" | "listenCount">): string {
  const parts: string[] = []
  const creator = item.creator?.trim()
  if (creator) parts.push(creator)
  if (Number.isFinite(item.songCount) && item.songCount > 0) parts.push(`${item.songCount} 首`)
  const listen = formatCategoryListenCount(item.listenCount)
  if (listen) parts.push(`${listen}播放`)
  return parts.join(" · ") || "精选歌单"
}

export function chunkTagsForGrid<T>(items: readonly T[], columns: number): T[][] {
  const safeColumns = Math.max(1, Math.floor(columns))
  const rows: T[][] = []
  for (let i = 0; i < items.length; i += safeColumns) {
    rows.push(items.slice(i, i + safeColumns))
  }
  return rows
}
