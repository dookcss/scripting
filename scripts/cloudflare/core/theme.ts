export type ColorToken = { readonly light: string; readonly dark: string }

export const TEXT_SECONDARY = { light: "#8E8E93", dark: "#AEAEB2" } as const

export const TEXT_TERTIARY = { light: "#9CA3AF", dark: "#98989D" } as const

export const TEXT_PLACEHOLDER = { light: "#C7C7CC", dark: "#8E8E93" } as const

export const TEXT_MUTED = { light: "#6B7280", dark: "#9CA3AF" } as const

export const SKELETON = { light: "#D1D1D6", dark: "#636366" } as const

export const SURFACE_SUBTLE = { light: "rgba(255, 255, 255, 0.56)", dark: "rgba(255, 255, 255, 0.08)" } as const

export const SURFACE_CARD = { light: "rgba(255, 255, 255, 0.66)", dark: "rgba(255, 255, 255, 0.07)" } as const

export const BORDER_SUBTLE = { light: "rgba(15, 23, 42, 0.07)", dark: "rgba(255, 255, 255, 0.12)" } as const

export const BENTO_BG = { light: "rgba(255, 255, 255, 0.72)", dark: "rgba(26, 32, 46, 0.66)" } as const

export const BENTO_BORDER = { light: "rgba(255, 255, 255, 0.92)", dark: "rgba(255, 255, 255, 0.16)" } as const

export const HERO_CARD_BG = { light: "#111827", dark: "#1C1C1E" } as const
export const HERO_CARD_BORDER = { light: "#1F2937", dark: "#38383A" } as const
export const HERO_SUBTILE_BG = { light: "rgba(255, 255, 255, 0.08)", dark: "rgba(255, 255, 255, 0.07)" } as const
export const HERO_SUBTILE_BORDER = { light: "rgba(255, 255, 255, 0.10)", dark: "rgba(255, 255, 255, 0.08)" } as const
export const HERO_TEXT_MUTED = { light: "#9CA3AF", dark: "#98989D" } as const

export const BRAND_SOFT = { light: "rgba(246, 130, 31, 0.14)", dark: "rgba(246, 130, 31, 0.22)" } as const
export const SUCCESS_SOFT = { light: "rgba(16, 185, 129, 0.14)", dark: "rgba(52, 211, 153, 0.20)" } as const
export const WARNING_SOFT = { light: "rgba(245, 158, 11, 0.14)", dark: "rgba(251, 191, 36, 0.20)" } as const
export const DANGER_SOFT = { light: "rgba(239, 68, 68, 0.14)", dark: "rgba(248, 113, 113, 0.20)" } as const
export const INFO_SOFT = { light: "rgba(59, 130, 246, 0.14)", dark: "rgba(96, 165, 250, 0.20)" } as const

export const STATUS_BAR_SUCCESS_BG = { light: "#ECFDF5", dark: "#0F291E" } as const
export const STATUS_BAR_ERROR_BG = { light: "#FEF2F2", dark: "#2F1517" } as const
export const STATUS_BAR_INFO_BG = { light: "#EFF6FF", dark: "#132238" } as const

export const SKELETON_FILL = { light: "rgba(142, 142, 147, 0.16)", dark: "rgba(142, 142, 147, 0.24)" } as const
export const SKELETON_FILL_SOFT = { light: "rgba(142, 142, 147, 0.10)", dark: "rgba(142, 142, 147, 0.16)" } as const

export const GLASS_FALLBACK_BG = {
  light: "rgba(255, 255, 255, 0.72)",
  dark: "rgba(28, 32, 42, 0.68)",
} as const
export const GLASS_FALLBACK_SUBTLE = {
  light: "rgba(255, 255, 255, 0.50)",
  dark: "rgba(255, 255, 255, 0.08)",
} as const
export const GLASS_RIM = {
  light: "rgba(255, 255, 255, 0.65)",
  dark: "rgba(255, 255, 255, 0.14)",
} as const
export const GLASS_SUBTILE_BG = {
  light: "rgba(255, 255, 255, 0.52)",
  dark: "rgba(255, 255, 255, 0.07)",
} as const
export const GLASS_HERO_TINT = {
  light: "rgba(246, 130, 31, 0.12)",
  dark: "rgba(246, 130, 31, 0.18)",
} as const
export const CANVAS_BASE = { light: "#F5F7FB", dark: "#090C14" } as const
export const TEXT_PRIMARY = { light: "#0F172A", dark: "#F8FAFC" } as const

export const DIVIDER_HAIRLINE = { light: "#D1D5DB", dark: "#48484A" } as const

export const BRAND = { light: "#F6821F", dark: "#F6821F" } as const

export const BRAND_DEEP = { light: "#D97706", dark: "#F59E0B" } as const
export const BRAND_DARK = { light: "#B45309", dark: "#FBBF24" } as const

export const SUCCESS = { light: "#10B981", dark: "#34D399" } as const
export const WARNING = { light: "#F59E0B", dark: "#FBBF24" } as const

export const DANGER = { light: "#EF4444", dark: "#F87171" } as const

export const DANGER_STRONG = { light: "#FF3B30", dark: "#FF453A" } as const

export const LINK = { light: "#007AFF", dark: "#0A84FF" } as const

export const INFO = { light: "#3B82F6", dark: "#60A5FA" } as const

export const ALERT_BACKGROUND = { light: "#FEF3C7", dark: "#422006" } as const
export const ALERT_TITLE = { light: "#92400E", dark: "#FCD34D" } as const

export const HUE_ORANGE = { light: "#F97316", dark: "#FB923C" } as const
export const HUE_SKY = { light: "#0EA5E9", dark: "#38BDF8" } as const
export const HUE_PURPLE = { light: "#8B5CF6", dark: "#A78BFA" } as const
export const HUE_INDIGO = { light: "#6366F1", dark: "#818CF8" } as const
export const HUE_TEAL = { light: "#14B8A6", dark: "#2DD4BF" } as const
export const HUE_PINK = { light: "#EC4899", dark: "#F472B6" } as const

export const AVATAR_PALETTE = [
  "#8B5CF6",
  "#D97706",
  "#0D9488",
  "#E11D48",
  "#CA8A04",
  "#2563EB",
  "#059669",
  "#7C3AED",
] as const

export function resolve(token: ColorToken, scheme: string): string {
  return scheme === "dark" ? token.dark : token.light
}
