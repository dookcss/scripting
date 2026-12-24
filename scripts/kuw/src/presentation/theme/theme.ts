import { Color, ColorScheme } from "scripting"

export const ACCENT: Color = "rgba(102, 196, 235, 1.00)"

export function withAlpha(color: string, alpha: number): Color {
  const hex = color.match(/^#([0-9a-f]{6}|[0-9a-f]{3})$/i)
  if (hex) {
    let h = hex[1]
    if (h.length === 3) h = h.split("").map((c) => c + c).join("")
    const r = parseInt(h.slice(0, 2), 16)
    const g = parseInt(h.slice(2, 4), 16)
    const b = parseInt(h.slice(4, 6), 16)
    return `rgba(${r}, ${g}, ${b}, ${alpha})` as Color
  }
  const m = color.match(/^rgba?\(([^)]+)\)$/i)
  if (m) {
    const parts = m[1].split(",").map((s) => s.trim())
    if (parts.length >= 3) {
      return `rgba(${parts[0]}, ${parts[1]}, ${parts[2]}, ${alpha})` as Color
    }
  }
  return color as Color
}

export type SurfacePalette = {
  pageBg: Color
  cardBg: Color
  chip: Color
  chipOn: Color
  text: Color
  textDim: Color
  textFaint: Color
  control: Color
  muted: Color
  soft: Color
  playBtnBg: Color
  coverPlaceholderBg: Color
  coverPlaceholderFg: Color
}

export function surfacePalette(scheme: ColorScheme): SurfacePalette {
  if (scheme === "light") {
    return {
      pageBg: "systemBackground",
      cardBg: "secondarySystemBackground",
      chip: "secondarySystemFill",
      chipOn: "tertiarySystemFill",
      text: "label",
      textDim: "secondaryLabel",
      textFaint: "tertiaryLabel",
      control: "label",
      muted: "tertiaryLabel",
      soft: "secondaryLabel",
      playBtnBg: "tertiarySystemFill",
      coverPlaceholderBg: "secondarySystemFill",
      coverPlaceholderFg: "secondaryLabel",
    }
  }

  return {
    pageBg: "#121212",
    cardBg: "rgba(255,255,255,0.08)",
    chip: "rgba(255,255,255,0.10)",
    chipOn: "rgba(255,255,255,0.22)",
    text: "white",
    textDim: "rgba(255,255,255,0.58)",
    textFaint: "rgba(255,255,255,0.34)",
    control: "white",
    muted: "rgba(255,255,255,0.38)",
    soft: "rgba(255,255,255,0.55)",
    playBtnBg: "rgba(255,255,255,0.16)",
    coverPlaceholderBg: "rgba(255,255,255,0.12)",
    coverPlaceholderFg: "rgba(255,255,255,0.42)",
  }
}
