import type { Color, ColorScheme } from "scripting"
import type { FlightRouteId } from "./postal-route-geometry"

export type GlowColors = readonly [Color, Color, Color, Color]

export type HomePalette = {
  background: Color
  glows: { amber: GlowColors; blue: GlowColors }
  stamp: { ring: Color; wave: Color }
  postOffice: { outline: Color; detail: Color; window: Color }
  routes: Record<FlightRouteId, { line: Color; pulse: Color; plane: Color }>
  card: { tint: Color; edge: Color }
}

export const POSTAL_PLANE_OPACITY = 0.55

export const HOME_PALETTES = {
  dark: {
    background: "#000000",
    glows: {
      amber: [
        "rgba(245,158,11,0.12)", "rgba(245,158,11,0.065)",
        "rgba(245,158,11,0.015)", "rgba(245,158,11,0)",
      ],
      blue: [
        "rgba(59,130,246,0.10)", "rgba(59,130,246,0.05)",
        "rgba(59,130,246,0.012)", "rgba(59,130,246,0)",
      ],
    },
    stamp: { ring: "rgba(225,235,249,0.28)", wave: "rgba(225,235,249,0.17)" },
    postOffice: {
      outline: "rgba(255,244,227,0.34)",
      detail: "rgba(255,244,227,0.23)",
      window: "#F59E0B",
    },
    routes: {
      near: { line: "rgba(255,255,255,0.13)", pulse: "#F5A74C", plane: "#FFD29A" },
      far: { line: "rgba(208,225,255,0.11)", pulse: "#DDEAFF", plane: "#DFEAFF" },
    },
    card: { tint: "rgba(28,28,30,0.62)", edge: "rgba(255,255,255,0.08)" },
  },
  light: {
    background: "#F3F2EE",
    glows: {
      amber: [
        "rgba(239,162,66,0.18)", "rgba(239,162,66,0.10)",
        "rgba(239,162,66,0.03)", "rgba(239,162,66,0)",
      ],
      blue: [
        "rgba(100,157,234,0.17)", "rgba(100,157,234,0.09)",
        "rgba(100,157,234,0.025)", "rgba(100,157,234,0)",
      ],
    },
    stamp: { ring: "rgba(60,81,108,0.41)", wave: "rgba(60,81,108,0.25)" },
    postOffice: {
      outline: "rgba(92,72,48,0.50)",
      detail: "rgba(92,72,48,0.35)",
      window: "#D68920",
    },
    routes: {
      near: { line: "rgba(120,86,43,0.22)", pulse: "#986025", plane: "#945A21" },
      far: { line: "rgba(71,107,150,0.22)", pulse: "#356BA7", plane: "#365E89" },
    },
    card: { tint: "rgba(255,255,255,0.62)", edge: "rgba(61,76,95,0.14)" },
  },
} as const satisfies Readonly<Record<ColorScheme, HomePalette>>
