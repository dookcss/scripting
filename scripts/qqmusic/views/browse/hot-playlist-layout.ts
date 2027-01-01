import { splitColumns } from "../settings/settings-layout"

export const HOT_PLAYLIST_PREVIEW_WIDTH = 108
export const HOT_PLAYLIST_PREVIEW_COUNT = 4
export const HOT_PLAYLIST_GAP = 12
export const HOT_PLAYLIST_ROW_GAP = 18
export const HOT_PLAYLIST_LEAD_COVER = 84
export const HOT_PLAYLIST_LEAD_PADDING = 12

export function getHotPlaylistGridLayout(contentWidth: number) {
  const targetColumns = Math.floor(
    (contentWidth + HOT_PLAYLIST_GAP) / (HOT_PLAYLIST_PREVIEW_WIDTH + HOT_PLAYLIST_GAP),
  )
  const columns = Math.max(2, Math.min(4, targetColumns))
  return { columns, ...splitColumns(contentWidth, columns, HOT_PLAYLIST_GAP) }
}
