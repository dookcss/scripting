import { Canvas, UnevenRoundedRectangle, ZStack } from "scripting"
import type { CanvasRenderingContext, CanvasSize, UnevenRoundedRectangleProps } from "scripting"
import type { HomePalette } from "./home-palette"

type CardEdges = {
  isFirst: boolean
  isLast: boolean
}

const CARD_RADIUS = 24
const CARD_LINE_WIDTH = 0.75
const MATERIAL_VISIBILITY = 0.50
const FILL_FRAME = { maxWidth: "infinity", maxHeight: "infinity" } as const

function drawCardEdge(ctx: CanvasRenderingContext, size: CanvasSize, edges: CardEdges, color: string): void {
  const { width, height } = size
  if (width <= CARD_LINE_WIDTH || height <= CARD_LINE_WIDTH) return

  const inset = CARD_LINE_WIDTH / 2
  const left = inset
  const right = width - inset
  const top = edges.isFirst ? inset : 0
  const bottom = edges.isLast ? height - inset : height
  const radius = Math.min(CARD_RADIUS - inset, (right - left) / 2, (bottom - top) / 2)

  ctx.lineWidth = CARD_LINE_WIDTH
  ctx.strokeStyle = color
  ctx.beginPath()
  ctx.moveTo(left, bottom - (edges.isLast ? radius : 0))
  ctx.lineTo(left, top + (edges.isFirst ? radius : 0))
  if (edges.isFirst) {
    ctx.arcTo(left, top, right, top, radius)
    ctx.arcTo(right, top, right, bottom, radius)
  } else {
    ctx.moveTo(right, top)
  }
  ctx.lineTo(right, bottom - (edges.isLast ? radius : 0))
  if (edges.isLast) {
    ctx.arcTo(right, bottom, left, bottom, radius)
    ctx.arcTo(left, bottom, left, top, radius)
  }
  if (edges.isFirst && edges.isLast) ctx.closePath()
  ctx.stroke()
}

export function HomeMailboxCardSurface({ colors, isFirst, isLast }: CardEdges & { colors: HomePalette["card"] }) {
  const shape: UnevenRoundedRectangleProps = {
    topLeadingRadius: isFirst ? CARD_RADIUS : 0,
    topTrailingRadius: isFirst ? CARD_RADIUS : 0,
    bottomLeadingRadius: isLast ? CARD_RADIUS : 0,
    bottomTrailingRadius: isLast ? CARD_RADIUS : 0,
    style: "circular",
  }

  return (
    <ZStack frame={FILL_FRAME} allowsHitTesting={false} accessibilityHidden={true}>
      <UnevenRoundedRectangle {...shape} fill="ultraThinMaterial" opacity={MATERIAL_VISIBILITY} />
      <UnevenRoundedRectangle {...shape} fill={colors.tint} />
      {typeof Canvas === "function" ? (
        <Canvas
          frame={FILL_FRAME}
          opaque={false}
          draw={(ctx, size) => drawCardEdge(ctx, size, { isFirst, isLast }, colors.edge)}
        />
      ) : null}
    </ZStack>
  )
}
