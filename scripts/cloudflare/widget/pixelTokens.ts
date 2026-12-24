import type { Color, DynamicShapeStyle } from "scripting"

const rawScreenScale = Device.screen.scale
export const PIXEL_SCALE = Number.isFinite(rawScreenScale) && rawScreenScale > 0 ? rawScreenScale : 3

export function snapPixel(value: number): number {
  return Math.round(value * PIXEL_SCALE) / PIXEL_SCALE
}

export const U = 2
export const SPRITE_UNIT = snapPixel(1.25)

export type PixelTone = "normal" | "accent" | "success" | "warning" | "danger" | "muted"

export type PixelColor = DynamicShapeStyle

export const PX = {
  ink: { light: "#1C172B", dark: "#0B0814" },
  panelDepth: { light: "#473A54", dark: "#07050E" },

  shellTop: { light: "#FCE5CB", dark: "#171327" },
  shellUpper: { light: "#F8D5B9", dark: "#1D1831" },
  shellMid: { light: "#EBD5D2", dark: "#221E3A" },
  shellLower: { light: "#D7E3F3", dark: "#252645" },
  shellBottom: { light: "#BDDAF4", dark: "#273152" },

  starWarm: { light: "#FFF6BA", dark: "#FFE074" },
  starWhite: { light: "#FFFFFF", dark: "#F5F2FF" },
  cloudLight: { light: "#FFFFFF", dark: "#3E3B63" },
  cloudShade: { light: "#CBE5FA", dark: "#2D2A4A" },

  cardFill: { light: "#FFF7E6", dark: "#241F38" },
  cardHighlight: { light: "#FFFDF8", dark: "#3C365C" },
  cardEdge: { light: "#F5DEC0", dark: "#1D192E" },
  cardShadow: { light: "#E5C69D", dark: "#141022" },

  heroFill: { light: "#FFF2D9", dark: "#2A223D" },
  heroHighlight: { light: "#FFFDF4", dark: "#473D68" },
  heroEdge: { light: "#F3D3AA", dark: "#201930" },
  heroShadow: { light: "#DFB889", dark: "#140F20" },

  subFill: { light: "#F8EBD4", dark: "#1C182D" },
  subHighlight: { light: "#FFF7E9", dark: "#2D2746" },
  subShadow: { light: "#DFC8A6", dark: "#120E1E" },

  btnFill: { light: "#FFFDF6", dark: "#2F294A" },
  btnHighlight: { light: "#FFFFFF", dark: "#52497A" },
  btnShadow: { light: "#D7E1F0", dark: "#1B172C" },
  btnAccentFill: { light: "#FFF0DC", dark: "#3D2B42" },
  btnAccentShadow: { light: "#F2CFA5", dark: "#241729" },

  textMain: { light: "#191625", dark: "#F7F1E3" },
  textSub: { light: "#534C63", dark: "#B7AFC8" },
  textMuted: { light: "#7C748B", dark: "#8C84A3" },

  trackBorder: { light: "#594D63", dark: "#090712" },
  trackFill: { light: "#DCD1BC", dark: "#171326" },
  trackShadow: { light: "#B3A690", dark: "#0E0B1A" },
  trackHighlight: { light: "#F2E9D6", dark: "#332C4D" },
  trackTick: { light: "#B8AC97", dark: "#292340" },
  trackUnknown: { light: "#C9BFA9", dark: "#383152" },

  pillNormalFill: { light: "#FFE0BA", dark: "#3A3154" },
  pillNormalText: { light: "#1E192B", dark: "#F6EFE0" },
  pillAccentFill: { light: "#FFD1A3", dark: "#5E3219" },
  pillAccentText: { light: "#8C3806", dark: "#FFB774" },
  pillSuccessFill: { light: "#CBEFD9", dark: "#183E2F" },
  pillSuccessText: { light: "#135C35", dark: "#6BE6A2" },
  pillWarningFill: { light: "#FFE5A3", dark: "#4E3A14" },
  pillWarningText: { light: "#6E4400", dark: "#FFD166" },
  pillDangerFill: { light: "#FFD2CC", dark: "#521E28" },
  pillDangerText: { light: "#942222", dark: "#FF8B8B" },
  pillMutedFill: { light: "#E8E2D4", dark: "#2D2842" },
  pillMutedText: { light: "#645E70", dark: "#A39BB5" },

  barOrangeTop: { light: "#FFC477", dark: "#FFCA7A" },
  barOrangeMid: { light: "#F47E20", dark: "#FF8C2E" },
  barOrangeLow: { light: "#CF5510", dark: "#C95912" },

  barGreenTop: { light: "#8BE7A5", dark: "#8EF5AA" },
  barGreenMid: { light: "#35B863", dark: "#3ED373" },
  barGreenLow: { light: "#1E8544", dark: "#239B4F" },

  barBlueTop: { light: "#87C7FF", dark: "#96D2FF" },
  barBlueMid: { light: "#3B8EF3", dark: "#4CA3FF" },
  barBlueLow: { light: "#1F5FB8", dark: "#296FD0" },

  barWarningTop: { light: "#FFE39D", dark: "#FFE9A8" },
  barWarningMid: { light: "#ECA834", dark: "#FFC145" },
  barWarningLow: { light: "#B77715", dark: "#C8871B" },

  barDangerTop: { light: "#FF9B90", dark: "#FFA69D" },
  barDangerMid: { light: "#E55347", dark: "#FF6359" },
  barDangerLow: { light: "#AD2A22", dark: "#C4352C" },

  barMutedTop: { light: "#B8B0A0", dark: "#696182" },
  barMutedMid: { light: "#9A9284", dark: "#524B69" },
  barMutedLow: { light: "#7C756A", dark: "#3D3752" },

  accentBrand: { light: "#D9620D", dark: "#FF9843" },
  accentInfo: { light: "#2563EB", dark: "#6BB2FF" },
  accentSuccess: { light: "#15803D", dark: "#5CE396" },
  accentWarning: { light: "#B45309", dark: "#FFC95C" },
  accentDanger: { light: "#DC2626", dark: "#FF7878" },
  accentPurple: { light: "#6D28D9", dark: "#B594FF" },
} as const

export const PIXEL_BACKDROP_GRADIENT: {
  light: { colors: Color[]; startPoint: "topLeading"; endPoint: "bottomTrailing" }
  dark: { colors: Color[]; startPoint: "topLeading"; endPoint: "bottomTrailing" }
} = {
  light: {
    colors: [PX.shellTop.light, PX.shellMid.light, PX.shellBottom.light],
    startPoint: "topLeading",
    endPoint: "bottomTrailing",
  },
  dark: {
    colors: [PX.shellTop.dark, PX.shellMid.dark, PX.shellBottom.dark],
    startPoint: "topLeading",
    endPoint: "bottomTrailing",
  },
}

export function pillPaletteForTone(tone: PixelTone): { fill: PixelColor; text: PixelColor } {
  switch (tone) {
    case "accent":
      return { fill: PX.pillAccentFill, text: PX.pillAccentText }
    case "success":
      return { fill: PX.pillSuccessFill, text: PX.pillSuccessText }
    case "warning":
      return { fill: PX.pillWarningFill, text: PX.pillWarningText }
    case "danger":
      return { fill: PX.pillDangerFill, text: PX.pillDangerText }
    case "muted":
      return { fill: PX.pillMutedFill, text: PX.pillMutedText }
    default:
      return { fill: PX.pillNormalFill, text: PX.pillNormalText }
  }
}

export function barBandsForTone(tone: PixelTone): [PixelColor, PixelColor, PixelColor] {
  switch (tone) {
    case "success":
      return [PX.barGreenTop, PX.barGreenMid, PX.barGreenLow]
    case "warning":
      return [PX.barWarningTop, PX.barWarningMid, PX.barWarningLow]
    case "danger":
      return [PX.barDangerTop, PX.barDangerMid, PX.barDangerLow]
    case "muted":
      return [PX.barMutedTop, PX.barMutedMid, PX.barMutedLow]
    default:
      return [PX.barOrangeTop, PX.barOrangeMid, PX.barOrangeLow]
  }
}
