import type { ShapeStyle } from "scripting"
import { PX, type PixelColor } from "./pixelTokens"

const PIXEL_FONT_5X7: Record<string, readonly string[]> = {
  "0": [".###.", "##.##", "##.##", "##.##", "##.##", "##.##", ".###."],
  "1": ["..#..", ".##..", "..#..", "..#..", "..#..", "..#..", ".###."],
  "2": [".###.", "#...#", "....#", "...#.", "..#..", ".#...", "#####"],
  "3": ["####.", "....#", "....#", ".###.", "....#", "....#", "####."],
  "4": ["...#.", "..##.", ".#.#.", "#..#.", "#####", "...#.", "...#."],
  "5": ["#####", "#....", "#....", "####.", "....#", "....#", "####."],
  "6": [".###.", "#....", "#....", "####.", "#...#", "#...#", ".###."],
  "7": ["#####", "....#", "...#.", "..#..", "..#..", "..#..", "..#.."],
  "8": [".###.", "#...#", "#...#", ".###.", "#...#", "#...#", ".###."],
  "9": [".###.", "#...#", "#...#", ".####", "....#", "....#", ".###."],
  "%": ["##..#", "##.#.", "...#.", "..#..", ".#...", ".#.##", "#..##"],
  "<": ["...#.", "..#..", ".#...", "#....", ".#...", "..#..", "...#."],
  ">": [".#...", "..#..", "...#.", "....#", "...#.", "..#..", ".#..."],
  "+": [".....", "..#..", "..#..", "#####", "..#..", "..#..", "....."],
  "-": [".....", ".....", ".....", "#####", ".....", ".....", "....."],
  "—": [".....", ".....", ".....", "#####", ".....", ".....", "....."],
  ".": [".....", ".....", ".....", ".....", ".....", ".##..", ".##.."],
  "/": ["....#", "...#.", "...#.", "..#..", ".#...", ".#...", "#...."],
  ":": [".....", ".##..", ".##..", ".....", ".##..", ".##..", "....."],
}

export function buildPixelLabelRows(text: string): string[] | null {
  const glyphs = Array.from(text, char => PIXEL_FONT_5X7[char])
  if (glyphs.length === 0 || glyphs.some(glyph => glyph == null)) return null
  return Array.from({ length: 7 }, (_, row) => glyphs.map(glyph => glyph[row]).join("."))
}

export const CLOUD_SPRITE_ROWS = [
  "........OOOO......",
  ".......OHHHHO.....",
  "......OHHHHHHO....",
  "...OO.OHHHHHHHO...",
  "..OHHOOHHHMMMMHO..",
  ".OHHHHHHMMMMMMMHO.",
  "OHHHHMMMMMMMMMMMHO",
  "OHMMMMMMMMMMMMMMHO",
  "OMMMMMMMMMMMMMMMMO",
  "OMMMMMMMMMMMHHMMMO",
  "OSSSSSSSSSSSSSSSSO",
  ".OOOOOOOOOOOOOOOO.",
]

export const CLOUD_SPRITE_PALETTE: Record<string, ShapeStyle | PixelColor> = {
  O: "#873309",
  H: "#FFD37C",
  M: "#F47E20",
  S: "#C44D0E",
}

export const GLOBE_SPRITE_ROWS = [
  "....OOOOOO....",
  "..OOHLLLLHOO..",
  ".OHLMMLLMMMLO.",
  ".OMMOOOOOOMMO.",
  "OLMMOMMMMOMMLO",
  "OLOOOOOOOOOOLO",
  "OMMMOMMMMOMMMO",
  "OMMMOMMMMOMMMO",
  "OSOOOOOOOOOOSO",
  "OSMMOMMMMOMMSO",
  ".OMMOOOOOOMMO.",
  ".OSMMMLLMMMSO.",
  "..OOSSSSSSOO..",
  "....OOOOOO....",
]

export const GLOBE_SPRITE_PALETTE: Record<string, ShapeStyle | PixelColor> = {
  O: "#173A7A",
  H: "#E3F4FF",
  L: "#7FC4FF",
  M: "#2F84EC",
  S: "#1C57B8",
}

export const INFRA_SPRITE_ROWS = [
  "..OOOOOOOOOO..",
  ".OHHHHHHHHHHO.",
  ".OMMMMMMMMMMO.",
  ".OGGMMMMMMYYO.",
  "..OOOOOOOOOO..",
  "..OOOOOOOOOO..",
  ".OHHHHHHHHHHO.",
  ".OMMMMMMMMMMO.",
  ".OGGMMMMMMBBO.",
  "..OOOOOOOOOO..",
  ".....OOOO.....",
  "..OOOOOOOOOO..",
]

export const INFRA_SPRITE_PALETTE: Record<string, ShapeStyle | PixelColor> = {
  O: "#261B4A",
  H: "#D9CCFF",
  M: "#8C6DF2",
  G: "#4FE39B",
  Y: "#FFD36B",
  B: "#6FD1FF",
}

export type PixelBadgeKind = "workers" | "kv" | "d1" | "r2"

const BADGE_WORKERS = [
  ".....OOOOOO.....",
  "...OOLLLLLLOO...",
  "..OLLBBBBKBBBO..",
  ".OLBBBBBKWKBBBO.",
  ".OLBBBBKWKBBBBO.",
  "OLBBBBKWFKBBBBDO",
  "OBBBBKWWFKBBBBDO",
  "OBBBKWWFFFKBBBDO",
  "OBBBKKKKFFKBBBDO",
  "OBBBBBBKWFKBBBDO",
  "OBBBBBKWFKBBBBDO",
  ".OBBBKFFKBBBBDO.",
  ".OBBBKFKBBBBDBO.",
  "..OBBKKBBBBDBO..",
  "...OODDDDDDOO...",
  ".....OOOOOO.....",
]

const BADGE_KV = [
  ".....OOOOOO.....",
  "...OOLLLLLLOO...",
  "..OLLBKKKKBBBO..",
  ".OLBBKWWWWKBBBO.",
  ".OLBKWFKKFWKBBO.",
  "OLBBKWFKKFWKBBDO",
  "OBBBBKFFFFKBBBDO",
  "OBBBBBKWWKBBBBDO",
  "OBBBBBKWFKBBBBDO",
  "OBBBBBKWFFKBBBDO",
  "OBBBBBKWFKKBBBDO",
  ".OBBBBKWFFKBBDO.",
  ".OBBBBKWFKKBBDO.",
  "..OBBBKKKKBBDO..",
  "...OODDDDDDOO...",
  ".....OOOOOO.....",
]

const BADGE_D1 = [
  ".....OOOOOO.....",
  "...OOLLLLLLOO...",
  "..OLLBBBBBBBBO..",
  ".OLBKKKKKKKKBBO.",
  ".OLKWWWWWWWWKBO.",
  "OLBKFFFFFFFFKBDO",
  "OBBKKKKKKKKKKBDO",
  "OBBKWWFFFFFFKBDO",
  "OBBKFFFFFFFFKBDO",
  "OBBKKKKKKKKKKBDO",
  "OBBKWWFFFFFFKBDO",
  ".OBKFFFFFFFFKDO.",
  ".OBBKKKKKKKKBDO.",
  "..OBBBBBBBBBDO..",
  "...OODDDDDDOO...",
  ".....OOOOOO.....",
]

const BADGE_R2 = [
  ".....OOOOOO.....",
  "...OOLLLLLLOO...",
  "..OLLBBBBBBBBO..",
  ".OLBBKKKKKKBBBO.",
  ".OLBKWWWWWWKBBO.",
  "OLBKWWFFFFWWKBDO",
  "OBBKFFFFFFFFKBDO",
  "OBBKKKKKKKKKKBDO",
  "OBBKFFFFFFFFKBDO",
  "OBBKFWWFFFKFKBDO",
  "OBBKFFFFFFFFKBDO",
  ".OBKKKKKKKKKKDO.",
  ".OBBBBBBBBBBDBO.",
  "..OBBBBBBBBBDO..",
  "...OODDDDDDOO...",
  ".....OOOOOO.....",
]

export const BADGE_SPEC: Record<PixelBadgeKind, { rows: string[]; palette: Record<string, ShapeStyle | PixelColor> }> = {
  workers: {
    rows: BADGE_WORKERS,
    palette: {
      O: PX.ink,
      B: "#F07B1E",
      L: "#FFB854",
      D: "#C64E0C",
      W: "#FFFBE2",
      F: "#FFE055",
      K: "#9A3408",
    },
  },
  kv: {
    rows: BADGE_KV,
    palette: {
      O: PX.ink,
      B: "#7888DF",
      L: "#AAB6F6",
      D: "#5564BC",
      W: "#F3F6FF",
      F: "#CBD4FF",
      K: "#2A2D5E",
    },
  },
  d1: {
    rows: BADGE_D1,
    palette: {
      O: PX.ink,
      B: "#4BB865",
      L: "#82E097",
      D: "#2E8A45",
      W: "#EAFFEF",
      F: "#A7F0B8",
      K: "#175428",
    },
  },
  r2: {
    rows: BADGE_R2,
    palette: {
      O: PX.ink,
      B: "#2586E8",
      L: "#6DBAFF",
      D: "#1659B3",
      W: "#E8F6FF",
      F: "#9ED4FF",
      K: "#103470",
    },
  },
}

export const GLYPH_CYCLE = [
  "...#####...",
  "..##...##..",
  ".##....###.",
  "##....####.",
  "........##.",
  "...........",
  ".##........",
  ".####....##",
  ".###....##.",
  "..##...##..",
  "...#####...",
]

export const GLYPH_REFRESH = [
  "...#####...",
  "..##...##..",
  ".##....###.",
  "##....####.",
  "##.....##..",
  "##.........",
  "##.......#.",
  "##......##.",
  ".##....##..",
  "..######...",
  "...####....",
]

export const GLYPH_REFRESH_WARN = [
  "....###....",
  "...#####...",
  "...##.##...",
  "..###.###..",
  "..###.###..",
  ".####.####.",
  ".####.####.",
  "###########",
  "####...####",
  "###########",
  ".#########.",
]

export const GLYPH_SWAP = [
  ".......#...",
  "......###..",
  ".#########.",
  "......###..",
  ".......#...",
  "...........",
  "...#.......",
  "..###......",
  ".#########.",
  "..###......",
  "...#.......",
]

export const GLYPH_CLOCK = [
  "..#####...",
  ".#.....#..",
  "#...#...#.",
  "#...#...#.",
  "#...###.#.",
  "#.......#.",
  ".#.....#..",
  "..#####...",
]

export const GLYPH_ARROW_RIGHT = [
  "....#...",
  "....##..",
  "#######.",
  "....##..",
  "....#...",
]

export const LED_DOT_ROWS = [
  ".OOO.",
  "OHMMO",
  "OMMMO",
  "OMSSO",
  ".OOO.",
]
