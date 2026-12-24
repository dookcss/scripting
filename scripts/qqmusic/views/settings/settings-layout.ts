import { Device } from "scripting"

export const SETTINGS_PAGE_H_PADDING = 16

export const SETTINGS_CARD_RADIUS = 20
export const SETTINGS_CARD_BORDER = 1
export const SETTINGS_CARD_PADDING = 15
export const SETTINGS_TILE_RADIUS = 13
export const SETTINGS_ICON_SIZE = 34
export const SETTINGS_ICON_RADIUS = 10
export const SETTINGS_ROW_GAP = 12

export const SETTINGS_ROW_TEXT_INSET = SETTINGS_ICON_SIZE + SETTINGS_ROW_GAP

export interface ColumnGridMetrics {
  itemWidth: number
  gap: number
  sideInset: number
}

export function splitColumns(totalWidth: number, count: number, targetGap: number): ColumnGridMetrics {
  const safeWidth = Math.max(120, Math.floor(totalWidth))
  const safeCount = Math.max(1, count)
  const itemWidth = Math.floor((safeWidth - targetGap * (safeCount - 1)) / safeCount)
  const remainder = safeWidth - itemWidth * safeCount - targetGap * (safeCount - 1)
  const extraGap = safeCount > 1 ? Math.floor(remainder / (safeCount - 1)) : 0
  const gap = targetGap + extraGap
  const usedWidth = itemWidth * safeCount + gap * (safeCount - 1)
  const sideInset = Math.max(0, (safeWidth - usedWidth) / 2)
  return { itemWidth, gap, sideInset }
}

export function getSettingsContentWidth(): number {
  const screenWidth = Number(Device.screen?.width) || 393
  return Math.max(280, Math.floor(screenWidth - SETTINGS_PAGE_H_PADDING * 2))
}
