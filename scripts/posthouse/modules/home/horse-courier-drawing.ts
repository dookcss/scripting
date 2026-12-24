import type { CanvasRenderingContext, Point } from "scripting"
import { POSTAL_PLANE_OPACITY } from "./home-palette"
import type { HomePalette } from "./home-palette"
import { POST_OFFICE_ART } from "./postal-route-geometry"
import type { PostalRouteScene } from "./postal-route-geometry"

type Context = CanvasRenderingContext
type CourierPalette = Pick<HomePalette, "routes" | "postOffice">
type CourierAnchors = Pick<PostalRouteScene, "postOffice" | "horizontalBounds">
type Placement = { origin: Point; scale: number }
type Leg = { rootX: number; kneeOffsetX: number; hoofOffsetX: number }
type LegPose = { cos: number; sin: number; hoofY: number }

const TURN = 2 * Math.PI
const GROUND_Y = 72
const CAP_TOP_Y = 16.5
const ROAD_START_X = 8
const ROAD_END_X = 112
const ROAD_DASH = [6, 8]
const ROAD_DASH_LENGTH = ROAD_DASH[0] + ROAD_DASH[1]
const ROAD_SPEED = 25
const OFFICE_HEIGHT_RATIO = 0.675
const MAX_BODY_HEIGHT_RATIO = 0.70
const ANCHOR_GAP = 12
const STROKE_WIDTH = 1.2
const FAR_LEG_OPACITY = 0.74
const STRIDE_PERIOD = 1.1
const LEG_SWING_RADIANS = Math.PI / 10
const LEG_ROOT_Y = 52
const KNEE_DROP = 9
const HOOF_DROP = 18
const HOOF_LIFT = 4.4
const BOUNCE = 1.8
const DUST_LIFETIME = 0.36
const LANTERN_PERIOD = 5
const LANTERN_CENTER = { x: 77, y: 39.5 }
const LANTERN_GLOW_RADIUS = 5.6
const LANTERN_CORE_RADIUS = 2.55
const FOREGROUND_LEGS: readonly Leg[] = [
  { rootX: 44, kneeOffsetX: 5, hoofOffsetX: 7 },
  { rootX: 70, kneeOffsetX: -5, hoofOffsetX: -7 },
]
const BACKGROUND_LEGS: readonly Leg[] = [
  { rootX: 42, kneeOffsetX: -5, hoofOffsetX: -8 },
  { rootX: 72, kneeOffsetX: 5, hoofOffsetX: 8 },
]

export function getHorseCourierPlacement({ postOffice, horizontalBounds }: CourierAnchors): Placement | null {
  const scale = (POST_OFFICE_ART.height * postOffice.scale * OFFICE_HEIGHT_RATIO) / (GROUND_Y - CAP_TOP_Y)
  const edgeInset = postOffice.origin.x - horizontalBounds.minX
  const roadRight = horizontalBounds.maxX - edgeInset
  const roadLeft = roadRight - (ROAD_END_X - ROAD_START_X) * scale
  const officeRight = postOffice.origin.x + POST_OFFICE_ART.width * postOffice.scale
  if (roadLeft - officeRight < ANCHOR_GAP) return null

  return {
    origin: { x: roadRight - ROAD_END_X * scale, y: postOffice.origin.y },
    scale,
  }
}

function drawRoad(ctx: Context, time: number, color: string): void {
  ctx.save()
  ctx.strokeStyle = color
  ctx.globalAlpha = 0.7
  ctx.setLineDash(ROAD_DASH)
  ctx.lineDashOffset = (time * ROAD_SPEED) % ROAD_DASH_LENGTH
  ctx.beginPath()
  ctx.moveTo(ROAD_START_X, GROUND_Y)
  ctx.lineTo(ROAD_END_X, GROUND_Y)
  ctx.stroke()
  ctx.restore()
}

function getLegPose(phase: number, bodyOffset: number, hoofContactY: number): LegPose {
  const strideAngle = TURN * phase
  const rotation = -LEG_SWING_RADIANS * Math.cos(strideAngle)
  const lift = phase < 0.5 ? 0 : HOOF_LIFT * Math.sin(strideAngle) ** 2
  return { cos: Math.cos(rotation), sin: Math.sin(rotation), hoofY: hoofContactY - bodyOffset - lift }
}

function drawLegs(ctx: Context, legs: readonly Leg[], pose: LegPose): void {
  ctx.beginPath()
  for (const { rootX, kneeOffsetX, hoofOffsetX } of legs) {
    const rotatedHoofY = LEG_ROOT_Y + hoofOffsetX * pose.sin + HOOF_DROP * pose.cos
    const kneeY = LEG_ROOT_Y + kneeOffsetX * pose.sin + KNEE_DROP * pose.cos
    const kneeAdjustment = 0.45 * (pose.hoofY - rotatedHoofY)
    ctx.moveTo(rootX, LEG_ROOT_Y)
    ctx.lineTo(rootX + kneeOffsetX * pose.cos - KNEE_DROP * pose.sin, kneeY + kneeAdjustment)
    ctx.lineTo(rootX + hoofOffsetX * pose.cos - HOOF_DROP * pose.sin, pose.hoofY)
  }
  ctx.stroke()
}

function drawDust(ctx: Context, phase: number, color: string): void {
  const stepAge = ((phase % 0.5) * STRIDE_PERIOD) / DUST_LIFETIME
  if (stepAge >= 1) return

  const legs = phase < 0.5 ? FOREGROUND_LEGS : BACKGROUND_LEGS
  const hind = legs[0]
  const landingX = hind.rootX + hind.hoofOffsetX * Math.cos(LEG_SWING_RADIANS)
    + HOOF_DROP * Math.sin(LEG_SWING_RADIANS)
  const x = landingX - 3 - 12 * stepAge
  const y = GROUND_Y - 1.5 + 2.2 * stepAge
  const alpha = (1 - stepAge) ** 2

  ctx.save()
  ctx.fillStyle = color
  ctx.globalAlpha = 0.64 * alpha
  ctx.beginPath()
  ctx.arc(x, y, 0.75, 0, TURN)
  ctx.fill()
  ctx.globalAlpha = 0.38 * alpha
  ctx.beginPath()
  ctx.arc(x - 4.2, y + 0.8, 0.55, 0, TURN)
  ctx.fill()
  ctx.restore()
}

function drawHorse(ctx: Context, wind: number): void {
  ctx.beginPath()
  ctx.moveTo(36, 44)
  ctx.quadraticCurveTo(26, 46 + 1.3 * wind, 21, 55 + 2.1 * wind)
  ctx.moveTo(36, 46)
  ctx.bezierCurveTo(36, 40, 44, 39, 55, 40)
  ctx.bezierCurveTo(64, 41, 70, 40, 74, 37)
  ctx.lineTo(83, 27)
  ctx.lineTo(86, 24)
  ctx.lineTo(87, 28)
  ctx.lineTo(95, 33)
  ctx.lineTo(92, 37)
  ctx.lineTo(84, 35)
  ctx.lineTo(77, 48)
  ctx.bezierCurveTo(74, 53, 66, 53, 55, 53)
  ctx.bezierCurveTo(44, 53, 36, 52, 36, 46)
  ctx.closePath()
  ctx.moveTo(87.5, 31.7)
  ctx.lineTo(88.5, 32.1)
  ctx.stroke()
}

function drawPostbag(ctx: Context): void {
  ctx.save()
  ctx.translate(46, 34)
  ctx.rotate(-Math.PI / 15)
  ctx.beginPath()
  ctx.moveTo(1, 0)
  ctx.arcTo(7, 0, 7, 5, 1)
  ctx.arcTo(7, 5, 0, 5, 1)
  ctx.arcTo(0, 5, 0, 0, 1)
  ctx.arcTo(0, 0, 7, 0, 1)
  ctx.closePath()
  ctx.stroke()
  ctx.restore()
}

function drawRider(ctx: Context, wind: number): void {
  ctx.beginPath()
  ctx.arc(59, 20, 3.5, 0, TURN)
  ctx.moveTo(56, 18)
  ctx.lineTo(65, 17)
  ctx.moveTo(57, 26)
  ctx.lineTo(52, 40)
  ctx.lineTo(61, 43)
  ctx.lineTo(58, 49)
  ctx.moveTo(56, 29)
  ctx.lineTo(69, 32)
  ctx.lineTo(77, 33)
  ctx.lineTo(77, 37)
  ctx.moveTo(55, 27)
  ctx.quadraticCurveTo(45, 30 - 1.1 * wind, 35, 32 + 1.8 * wind)
  ctx.stroke()
  drawPostbag(ctx)
}

function drawLantern(ctx: Context, time: number, warm: string): void {
  const { x, y } = LANTERN_CENTER
  const radius = LANTERN_GLOW_RADIUS
  const breath = (1 - Math.cos(TURN * ((time % LANTERN_PERIOD) / LANTERN_PERIOD))) / 2
  const glow = ctx.createRadialGradient(x, y, 0, x, y, radius)
  glow.addColorStop(0, warm)
  glow.addColorStop(1, "clear")

  ctx.save()
  ctx.fillStyle = glow
  ctx.globalAlpha = 0.18 + 0.14 * breath
  ctx.fillRect(x - radius, y - radius, 2 * radius, 2 * radius)
  ctx.fillStyle = warm
  ctx.globalAlpha = 0.63 + 0.22 * breath
  ctx.beginPath()
  ctx.arc(x, y, LANTERN_CORE_RADIUS, 0, TURN)
  ctx.fill()
  ctx.restore()
}

export function drawHorseCourier(ctx: Context, anchors: CourierAnchors, time: number, palette: CourierPalette): void {
  const placement = getHorseCourierPlacement(anchors)
  if (!placement) return

  const { origin, scale } = placement
  const phase = (time % STRIDE_PERIOD) / STRIDE_PERIOD
  const stepAngle = 2 * TURN * phase
  const officeHeight = POST_OFFICE_ART.height * anchors.postOffice.scale
  const maxBounce = Math.min(BOUNCE, officeHeight * (MAX_BODY_HEIGHT_RATIO - OFFICE_HEIGHT_RATIO))
  const bodyOffset = -maxBounce * (1 - Math.cos(stepAngle)) / (2 * scale)
  const wind = Math.sin(stepAngle + Math.PI / 4)
  const hoofContactY = GROUND_Y - STROKE_WIDTH / (2 * scale)

  ctx.save()
  ctx.translate(origin.x, origin.y)
  ctx.scale(scale, scale)
  ctx.translate(0, -GROUND_Y)
  ctx.lineCap = "round"
  ctx.lineJoin = "round"
  ctx.lineWidth = STROKE_WIDTH / scale
  drawRoad(ctx, time, palette.postOffice.outline)
  drawDust(ctx, phase, palette.postOffice.detail)

  ctx.translate(0, bodyOffset)
  ctx.strokeStyle = palette.routes.far.plane
  ctx.globalAlpha = POSTAL_PLANE_OPACITY * FAR_LEG_OPACITY
  drawLegs(ctx, BACKGROUND_LEGS, getLegPose((phase + 0.5) % 1, bodyOffset, hoofContactY))
  ctx.globalAlpha = POSTAL_PLANE_OPACITY
  drawHorse(ctx, wind)
  drawLegs(ctx, FOREGROUND_LEGS, getLegPose(phase, bodyOffset, hoofContactY))
  drawRider(ctx, wind)
  drawLantern(ctx, time, palette.postOffice.window)
  ctx.restore()
}
