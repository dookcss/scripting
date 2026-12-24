import {
  HStack, Path2D, PathShape, Text, VStack, ZStack,
  type Color, type CommonViewProps, type ShapeStyle, type VirtualNode,
} from "scripting"
import {
  BADGE_SPEC, buildPixelLabelRows, LED_DOT_ROWS, type PixelBadgeKind,
} from "./pixelGlyphs"
import {
  barBandsForTone, pillPaletteForTone, PX, snapPixel, SPRITE_UNIT, U,
  type PixelColor, type PixelTone,
} from "./pixelTokens"
import { getPixelProgressColumns } from "./pixelUsageModel"

export type NodeChild =
  | VirtualNode
  | boolean
  | undefined
  | null
  | (VirtualNode | undefined | null | boolean)[]

const BAYER4 = [
  [0, 8, 2, 10],
  [12, 4, 14, 6],
  [3, 11, 1, 9],
  [15, 7, 13, 5],
]

const SHELL_PALETTE = [
  PX.shellTop,
  PX.shellUpper,
  PX.shellMid,
  PX.shellLower,
  PX.shellBottom,
] as const

const STAR_MINI = [
  ".Y.",
  "YCY",
  ".Y.",
]

export function addSteppedRect(
  path: Path2D,
  x: number,
  y: number,
  w: number,
  h: number,
  steps = 2,
  u = U,
): void {
  if (w <= 0 || h <= 0) return
  const maxSteps = Math.max(0, Math.min(steps, Math.floor(Math.min(w, h) / (2 * u))))
  const s = maxSteps * u
  const right = x + w
  const bottom = y + h

  path.move({ x: x + s, y })
  path.addLine({ x: right - s, y })

  for (let i = 0; i < maxSteps; i++) {
    path.addLine({ x: right - s + i * u, y: y + (i + 1) * u })
    path.addLine({ x: right - s + (i + 1) * u, y: y + (i + 1) * u })
  }

  path.addLine({ x: right, y: bottom - s })

  for (let i = 0; i < maxSteps; i++) {
    path.addLine({ x: right - (i + 1) * u, y: bottom - s + i * u })
    path.addLine({ x: right - (i + 1) * u, y: bottom - s + (i + 1) * u })
  }

  path.addLine({ x: x + s, y: bottom })

  for (let i = 0; i < maxSteps; i++) {
    path.addLine({ x: x + s - i * u, y: bottom - (i + 1) * u })
    path.addLine({ x: x + s - (i + 1) * u, y: bottom - (i + 1) * u })
  }

  path.addLine({ x, y: y + s })

  for (let i = 0; i < maxSteps; i++) {
    path.addLine({ x: x + (i + 1) * u, y: y + s - i * u })
    path.addLine({ x: x + (i + 1) * u, y: y + s - (i + 1) * u })
  }

  path.closeSubpath()
}

function stampSprite(
  paths: Record<string, Path2D>,
  rows: string[],
  ox: number,
  oy: number,
  unit: number,
): void {
  for (let r = 0; r < rows.length; r++) {
    const row = rows[r]!
    let c = 0
    while (c < row.length) {
      const ch = row[c]!
      const target = paths[ch]
      if (!target) {
        c++
        continue
      }
      let end = c + 1
      while (end < row.length && row[end] === ch) end++
      target.addRect({
        x: Math.round((ox + c * unit) / unit) * unit,
        y: Math.round((oy + r * unit) / unit) * unit,
        width: (end - c) * unit,
        height: unit,
      })
      c = end
    }
  }
}

export function PixelSprite(props: {
  rows: string[]
  palette: Record<string, ShapeStyle | PixelColor>
  unit?: number
}): VirtualNode {
  const minUnit = snapPixel(0.8)
  const unit = Math.max(minUnit, snapPixel(props.unit ?? SPRITE_UNIT))
  const keys = Object.keys(props.palette)
  const paths: Record<string, Path2D> = {}
  for (const k of keys) paths[k] = new Path2D()

  let maxCols = 0
  for (let r = 0; r < props.rows.length; r++) {
    const row = props.rows[r]!
    if (row.length > maxCols) maxCols = row.length
    let c = 0
    while (c < row.length) {
      const ch = row[c]!
      const target = paths[ch]
      if (!target) {
        c++
        continue
      }
      let end = c + 1
      while (end < row.length && row[end] === ch) end++
      target.addRect({
        x: c * unit,
        y: r * unit,
        width: (end - c) * unit,
        height: unit,
      })
      c = end
    }
  }

  const w = maxCols * unit
  const h = props.rows.length * unit

  return (
    <ZStack alignment="topLeading" frame={{ width: w, height: h }}>
      {keys.map(k => (
        <PathShape key={k} path={paths[k]!} fill={props.palette[k] as any} />
      ))}
    </ZStack>
  )
}

export function PixelBadgeIcon(props: { kind: PixelBadgeKind; unit?: number }): VirtualNode {
  const spec = BADGE_SPEC[props.kind]
  return PixelSprite({
    rows: spec.rows,
    palette: spec.palette,
    unit: props.unit ?? SPRITE_UNIT,
  })
}

export function PixelStatusLed(props: { tone: PixelTone; unit?: number }): VirtualNode {
  const paletteMap: Record<PixelTone, { hi: Color; mid: Color; shade: Color }> = {
    success: { hi: "#D8FFEA", mid: "#3FE085", shade: "#18944D" },
    warning: { hi: "#FFF7CC", mid: "#FFBE3D", shade: "#BA7808" },
    danger: { hi: "#FFE1DE", mid: "#FF5E57", shade: "#B4221C" },
    accent: { hi: "#FFF0D6", mid: "#FF8C2E", shade: "#BE4F08" },
    normal: { hi: "#E3F3FF", mid: "#45A3FF", shade: "#1B63BE" },
    muted: { hi: "#EAE6F2", mid: "#9A93AD", shade: "#645E75" },
  }
  const c = paletteMap[props.tone]
  return PixelSprite({
    rows: LED_DOT_ROWS,
    palette: {
      O: PX.ink,
      H: c.hi,
      M: c.mid,
      S: c.shade,
    },
    unit: props.unit ?? SPRITE_UNIT,
  })
}

export function PixelHandheldBackdrop(props?: {
  cell?: number
  showAtmosphere?: boolean
  children?: NodeChild
}): VirtualNode {
  const cell = props?.cell ?? 3
  const showAtmosphere = props?.showAtmosphere ?? true
  const stops = SHELL_PALETTE.length
  const overlayIndices = [0, 1, 2, 3]

  return (
    <ZStack alignment="topLeading" frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <PathShape
        draw={(p, size) => p.addRect({ x: 0, y: 0, width: size.width, height: size.height })}
        fill={PX.shellBottom}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      />

      {overlayIndices.map(idx => (
        <PathShape
          key={`dither-${idx}`}
          draw={(p, size) => {
            const cols = Math.ceil(size.width / cell)
            const rows = Math.ceil(size.height / cell)
            for (let r = 0; r < rows; r++) {
              const ny = (r + 0.5) / Math.max(1, rows)
              let runStart = -1
              for (let c = 0; c <= cols; c++) {
                let match = false
                if (c < cols) {
                  const nx = (c + 0.5) / Math.max(1, cols)
                  const rawT = (nx * 0.62 + ny * 0.38 - 0.08) / 0.84
                  const t = Math.min(1, Math.max(0, rawT))
                  const threshold = (BAYER4[r & 3]![c & 3]! + 0.5) / 16
                  const scaled = t * (stops - 1)
                  const lower = Math.floor(scaled)
                  const bucket = Math.min(stops - 1, lower + (scaled - lower > threshold ? 1 : 0))
                  match = bucket === idx
                }
                if (match && runStart < 0) {
                  runStart = c
                } else if (!match && runStart >= 0) {
                  p.addRect({
                    x: runStart * cell,
                    y: r * cell,
                    width: (c - runStart) * cell,
                    height: cell,
                  })
                  runStart = -1
                }
              }
            }
          }}
          fill={SHELL_PALETTE[idx]}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        />
      ))}

      {showAtmosphere ? (
        <>
          <PathShape
            draw={(p, size) => {
              const u = 2
              const map = { Y: p }
              stampSprite(map, STAR_MINI, 4, size.height - 10, u)
              stampSprite(map, STAR_MINI, size.width - 10, size.height - 10, u)
              if (size.width > 220) {
                stampSprite(map, STAR_MINI, size.width * 0.50 - 3, 4, u)
              }
            }}
            fill={PX.starWarm}
            frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          />
          <PathShape
            draw={(p, size) => {
              const u = 2
              const map = { C: p }
              stampSprite(map, STAR_MINI, 4, size.height - 10, u)
              stampSprite(map, STAR_MINI, size.width - 10, size.height - 10, u)
              if (size.width > 220) {
                stampSprite(map, STAR_MINI, size.width * 0.50 - 3, 4, u)
              }
            }}
            fill={PX.starWhite}
            frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          />
        </>
      ) : null}

      {props?.children ?? null}
    </ZStack>
  )
}

export type PixelPanelVariant = "card" | "hero" | "sub" | "button"

export function PixelPanel(props: {
  children: NodeChild
  variant?: PixelPanelVariant
  padding?: number | { top?: number; bottom?: number; leading?: number; trailing?: number }
  borderWidth?: number
  depth?: number
  cornerRadiusSteps?: number
  frame?: CommonViewProps["frame"]
}): VirtualNode {
  const variant = props.variant ?? "card"
  const palette = variant === "hero"
    ? { fill: PX.heroFill, highlight: PX.heroHighlight, edge: PX.heroEdge, shadow: PX.heroShadow }
    : variant === "sub"
      ? { fill: PX.subFill, highlight: PX.subHighlight, edge: PX.subHighlight, shadow: PX.subShadow }
      : variant === "button"
        ? { fill: PX.btnFill, highlight: PX.btnHighlight, edge: PX.btnFill, shadow: PX.btnShadow }
        : { fill: PX.cardFill, highlight: PX.cardHighlight, edge: PX.cardEdge, shadow: PX.cardShadow }

  const u = props.borderWidth ?? U
  const outerSteps = props.cornerRadiusSteps ?? 2
  const innerSteps = Math.max(0, outerSteps - 1)
  const depth = props.depth ?? U

  return (
    <VStack
      spacing={0}
      frame={props.frame ?? { maxWidth: "infinity" }}
      background={{
        content: (
          <ZStack alignment="topLeading" frame={props.frame ?? { maxWidth: "infinity", maxHeight: "infinity" }}>
            {depth > 0 ? (
              <PathShape
                draw={(p, size) => addSteppedRect(p, 0, depth, size.width, size.height - depth, outerSteps, u)}
                fill={PX.panelDepth}
                frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
              />
            ) : null}
            <PathShape
              draw={(p, size) => addSteppedRect(p, 0, 0, size.width, size.height - depth, outerSteps, u)}
              fill={PX.ink}
              frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            />
            <PathShape
              draw={(p, size) =>
                addSteppedRect(
                  p,
                  u,
                  u,
                  Math.max(0, size.width - u * 2),
                  Math.max(0, size.height - depth - u * 2),
                  innerSteps,
                  u,
                )
              }
              fill={palette.fill}
              frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            />
            <PathShape
              draw={(p, size) => {
                const inset = outerSteps * u
                const w = size.width - inset * 2
                if (w <= 0) return
                p.addRect({ x: inset, y: u, width: w, height: u })
                p.addRect({ x: u, y: inset, width: u, height: Math.max(0, size.height - depth - inset * 2) })
              }}
              fill={palette.highlight}
              frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            />
            <PathShape
              draw={(p, size) => {
                const inset = outerSteps * u
                const frontHeight = size.height - depth
                const w = size.width - inset * 2
                if (w <= 0 || frontHeight <= u * 3) return
                p.addRect({ x: inset, y: frontHeight - u * 2, width: w, height: u })
                p.addRect({ x: size.width - u * 2, y: inset, width: u, height: Math.max(0, frontHeight - inset * 2) })
              }}
              fill={palette.shadow}
              frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            />
          </ZStack>
        ),
        alignment: "center",
      }}
    >
      <VStack spacing={0} padding={props.padding ?? 8}>
        {props.children}
      </VStack>
    </VStack>
  )
}

export function PixelKeyButton(props: {
  width: number
  height: number
  depth?: number
  accent?: boolean
  children: NodeChild
}): VirtualNode {
  const depth = props.depth ?? 2
  const u = snapPixel(4 / 3)
  const faceH = Math.max(12, props.height - depth)
  const fill = props.accent ? PX.btnAccentFill : PX.btnFill
  const shadow = props.accent ? PX.btnAccentShadow : PX.btnShadow

  return (
    <VStack
      spacing={0}
      padding={{ bottom: depth }}
      frame={{ width: props.width, height: props.height, alignment: "center" }}
      background={{
        content: (
          <ZStack alignment="topLeading" frame={{ width: props.width, height: props.height }}>
            {depth > 0 ? (
              <PathShape
                draw={(p, size) => addSteppedRect(p, 0, depth, size.width, size.height - depth, 1, u)}
                fill={PX.panelDepth}
                frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
              />
            ) : null}
            <PathShape
              draw={(p, size) => addSteppedRect(p, 0, 0, size.width, size.height - depth, 1, u)}
              fill={PX.ink}
              frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            />
            <PathShape
              draw={(p, size) =>
                addSteppedRect(
                  p,
                  u,
                  u,
                  Math.max(0, size.width - u * 2),
                  Math.max(0, size.height - depth - u * 2),
                  0,
                  u,
                )
              }
              fill={fill}
              frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            />
            <PathShape
              draw={(p, size) => {
                const w = Math.max(0, size.width - u * 2)
                const h = Math.max(0, size.height - depth - u * 2)
                if (w <= 0 || h <= 0) return
                p.addRect({ x: u, y: u, width: w, height: u })
                p.addRect({ x: u, y: u, width: u, height: h })
              }}
              fill={PX.btnHighlight}
              frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            />
            <PathShape
              draw={(p, size) => {
                const frontH = size.height - depth
                const w = Math.max(0, size.width - u * 2)
                const h = Math.max(0, frontH - u * 2)
                if (w <= 0 || h <= 0) return
                p.addRect({ x: u, y: frontH - u * 2, width: w, height: u })
                p.addRect({ x: size.width - u * 2, y: u, width: u, height: h })
              }}
              fill={shadow}
              frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            />
          </ZStack>
        ),
        alignment: "center",
      }}
    >
      <VStack spacing={0} frame={{ width: props.width, height: faceH, alignment: "center" }}>
        {props.children}
      </VStack>
    </VStack>
  )
}

export function PixelPill(props: {
  text: string
  tone?: PixelTone
  width?: number
  height?: number
}): VirtualNode {
  const tone = props.tone ?? "normal"
  const palette = pillPaletteForTone(tone)
  const rows = buildPixelLabelRows(props.text)
  const spriteW = rows && rows[0] ? rows[0].length * SPRITE_UNIT : 0
  const width = Math.max(props.width ?? 40, spriteW > 0 ? Math.ceil(spriteW + 10) : 0)
  const height = props.height ?? 16

  return (
    <ZStack
      frame={{ width, height }}
      background={{
        content: (
          <ZStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
            <PathShape
              draw={(p, size) => addSteppedRect(p, 0, 0, size.width, size.height, 2, 1)}
              fill={palette.fill}
              frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            />
            <PathShape
              draw={(p, size) => p.addRect({ x: 3, y: 1, width: Math.max(0, size.width - 6), height: 1 })}
              fill={{ light: "rgba(255,255,255,0.48)", dark: "rgba(255,255,255,0.16)" }}
              frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            />
            <PathShape
              draw={(p, size) => p.addRect({ x: 3, y: size.height - 2, width: Math.max(0, size.width - 6), height: 1 })}
              fill={{ light: "rgba(25,22,37,0.07)", dark: "rgba(0,0,0,0.22)" }}
              frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            />
          </ZStack>
        ),
        alignment: "center",
      }}
      accessibilityLabel={props.text}
    >
      {rows ? PixelSprite({ rows, palette: { "#": palette.text }, unit: SPRITE_UNIT }) : (
        <Text font={10} fontWeight="bold" foregroundStyle={palette.text} lineLimit={1}>
          {props.text}
        </Text>
      )}
    </ZStack>
  )
}

export function PixelProgressBar(props: {
  ratio: number | null
  tone?: PixelTone
  width?: number
  height?: number
  segmented?: boolean
}): VirtualNode {
  const height = Math.max(5, props.height ?? 6)
  const tone = props.tone ?? "normal"
  const bands = barBandsForTone(tone)
  const bezel = 1
  const innerH = Math.max(3, height - bezel * 2)
  const frame: CommonViewProps["frame"] = props.width != null
    ? { width: props.width, height }
    : { maxWidth: "infinity", minHeight: height, maxHeight: height }

  return (
    <ZStack
      alignment="topLeading"
      frame={frame}
      mask={
        <PathShape
          draw={(p, size) => addSteppedRect(p, 0, 0, size.width, height, 1, 1)}
          fill="white"
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        />
      }
      accessibilityHidden
    >
      <PathShape
        draw={(p, size) => addSteppedRect(p, 0, 0, size.width, height, 1, 1)}
        fill={PX.trackBorder}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      />

      <PathShape
        draw={(p, size) => {
          const iw = Math.max(0, size.width - bezel * 2)
          p.addRect({ x: bezel, y: bezel, width: iw, height: innerH })
        }}
        fill={PX.trackFill}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      />

      {props.ratio == null ? (
        <PathShape
          draw={(p, size) => {
            const iw = Math.max(0, size.width - bezel * 2)
            for (let x = bezel + 1; x < bezel + iw - 1; x += 6) {
              p.addRect({ x, y: bezel + 1, width: Math.min(3, bezel + iw - 1 - x), height: Math.max(1, innerH - 2) })
            }
          }}
          fill={PX.trackUnknown}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        />
      ) : (
        <>
          <PathShape
            draw={(p, size) => {
              const iw = Math.max(0, size.width - bezel * 2)
              p.addRect({ x: bezel, y: bezel, width: iw, height: 1 })
            }}
            fill={PX.trackShadow}
            frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          />
          <PathShape
            draw={(p, size) => {
              const iw = Math.max(0, size.width - bezel * 2)
              if (innerH >= 4) {
                p.addRect({ x: bezel, y: height - bezel - 1, width: iw, height: 1 })
              }
            }}
            fill={PX.trackHighlight}
            frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          />
          {props.segmented ? (
            <PathShape
              draw={(p, size) => {
                const iw = Math.max(0, size.width - bezel * 2)
                for (const q of [0.25, 0.5, 0.75]) {
                  const x = snapPixel(bezel + iw * q)
                  p.addRect({ x, y: bezel, width: 1, height: innerH })
                }
              }}
              fill={PX.trackTick}
              frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            />
          ) : null}
          {bands.map((color, band) => (
            <PathShape
              key={`band-${band}`}
              draw={(p, size) => {
                const iw = Math.max(0, size.width - bezel * 2)
                const { total, filled } = getPixelProgressColumns(iw, props.ratio)
                if (filled === 0) return
                const rawW = filled === total ? iw : Math.max(3, filled * U)
                const fillWidth = Math.min(iw, rawW)
                const y = band === 0 ? bezel : band === 1 ? bezel + 1 : height - bezel - 1
                const h = band === 1 ? Math.max(1, innerH - 2) : 1
                if (band === 2 && innerH < 3) return
                p.addRect({ x: bezel, y, width: fillWidth, height: h })
              }}
              fill={color}
              frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            />
          ))}
          <PathShape
            draw={(p, size) => {
              const iw = Math.max(0, size.width - bezel * 2)
              const { total, filled } = getPixelProgressColumns(iw, props.ratio)
              if (filled === 0 || filled === total) return
              const fillWidth = Math.min(iw, Math.max(3, filled * U))
              const tipX = bezel + fillWidth - 1
              p.addRect({ x: tipX, y: bezel + 1, width: 1, height: Math.max(1, innerH - 2) })
            }}
            fill={PX.starWhite}
            frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          />
          <PathShape
            draw={(p, size) => {
              const iw = Math.max(0, size.width - bezel * 2)
              const { total, filled } = getPixelProgressColumns(iw, props.ratio)
              if (filled === 0 || filled === total) return
              const fillWidth = Math.min(iw, Math.max(3, filled * U))
              if (fillWidth >= iw) return
              p.addRect({ x: bezel + fillWidth, y: bezel, width: 1, height: innerH })
            }}
            fill={PX.trackBorder}
            frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          />
          {props.segmented ? (
            <PathShape
              draw={(p, size) => {
                const iw = Math.max(0, size.width - bezel * 2)
                const { total, filled } = getPixelProgressColumns(iw, props.ratio)
                if (filled === 0) return
                const fillWidth = filled === total ? iw : Math.min(iw, Math.max(3, filled * U))
                for (const q of [0.25, 0.5, 0.75]) {
                  const x = snapPixel(bezel + iw * q)
                  if (x < bezel + fillWidth - 1) {
                    p.addRect({ x, y: bezel + 1, width: 1, height: Math.max(1, innerH - 2) })
                  }
                }
              }}
              fill={{ light: "rgba(25,22,37,0.22)", dark: "rgba(11,8,20,0.38)" }}
              frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            />
          ) : null}
        </>
      )}
    </ZStack>
  )
}

export function PixelSparkChart(props: {
  values: number[]
  width: number
  height: number
  tone?: PixelTone
}): VirtualNode {
  const values = props.values.length > 0 ? props.values : [0, 0]
  const count = values.length
  const maxVal = Math.max(1, ...values.map(v => (Number.isFinite(v) && v > 0 ? v : 0)))
  const bands = barBandsForTone(props.tone ?? "normal")
  const chartHeight = Math.max(16, props.height - 2)
  const gap = count > 18 ? 1.5 : 2
  const rawBarW = (props.width - gap * (count - 1)) / count
  const barW = Math.max(2, snapPixel(rawBarW))
  const totalUsedW = barW * count + gap * (count - 1)
  const startX = Math.max(0, snapPixel((props.width - totalUsedW) / 2))

  return (
    <ZStack alignment="topLeading" frame={{ width: props.width, height: props.height }}>
      <PathShape
        draw={(p, size) => {
          for (const ratio of [0.25, 0.5, 0.75]) {
            const y = snapPixel(chartHeight * ratio)
            for (let x = 0; x < size.width; x += 6) {
              p.addRect({ x, y, width: Math.min(3, size.width - x), height: 1 })
            }
          }
          p.addRect({ x: 0, y: chartHeight, width: size.width, height: 1 })
        }}
        fill={PX.trackShadow}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      />
      <PathShape
        draw={(p) => {
          for (let i = 0; i < count; i++) {
            const v = values[i] ?? 0
            const ratio = Number.isFinite(v) && v > 0 ? v / maxVal : 0
            const barH = ratio > 0 ? Math.max(U * 2, snapPixel(ratio * (chartHeight - 2))) : 2
            const x = snapPixel(startX + i * (barW + gap))
            const y = chartHeight - barH
            p.addRect({ x, y, width: barW, height: barH })
          }
        }}
        fill={bands[1]}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      />
      <PathShape
        draw={(p) => {
          for (let i = 0; i < count; i++) {
            const v = values[i] ?? 0
            if (!Number.isFinite(v) || v <= 0) continue
            const ratio = v / maxVal
            const barH = Math.max(U * 2, snapPixel(ratio * (chartHeight - 2)))
            const x = snapPixel(startX + i * (barW + gap))
            const y = chartHeight - barH
            p.addRect({ x, y, width: barW, height: Math.min(2, barH) })
          }
        }}
        fill={bands[0]}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      />
      <PathShape
        draw={(p) => {
          for (let i = 0; i < count; i++) {
            const v = values[i] ?? 0
            if (!Number.isFinite(v) || v <= 0) continue
            const ratio = v / maxVal
            const barH = Math.max(U * 2, snapPixel(ratio * (chartHeight - 2)))
            const x = snapPixel(startX + i * (barW + gap))
            const y = chartHeight - barH
            if (barH >= 4) {
              p.addRect({ x, y: chartHeight - 2, width: barW, height: 2 })
            }
          }
        }}
        fill={bands[2]}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      />
    </ZStack>
  )
}

export function PixelGlyphRow(props: {
  rows: string[]
  color?: PixelColor
  unit?: number
}): VirtualNode {
  return PixelSprite({
    rows: props.rows,
    palette: { "#": props.color ?? PX.textMain },
    unit: props.unit ?? SPRITE_UNIT,
  })
}

export function PixelSpacerLine(props: { width: number }): VirtualNode {
  return (
    <HStack frame={{ width: props.width, height: 1 }}>
      <PathShape
        draw={(p, size) => {
          for (let x = 0; x < size.width; x += 4) {
            p.addRect({ x, y: 0, width: 2, height: 1 })
          }
        }}
        fill={PX.cardShadow}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      />
    </HStack>
  )
}
