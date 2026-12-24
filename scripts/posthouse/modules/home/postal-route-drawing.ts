import type { CanvasRenderingContext, CanvasSize, Point } from "scripting"
import { POSTAL_PLANE_OPACITY } from "./home-palette"
import type { GlowColors, HomePalette } from "./home-palette"
import {
  getCurveParameter,
  getCurvePoint,
  getCurveSegment,
  getCurveTangent,
  POST_OFFICE_ART,
} from "./postal-route-geometry"
import type { Cubic, FlightRoute, PostalRouteScene, PostOfficeLayout } from "./postal-route-geometry"

type Context = CanvasRenderingContext

const FULL_TURN = 2 * Math.PI
const GLOW_PERIOD = 12
const STAMP_PERIOD = 60
const STAMP_TILT = -Math.PI / 12
const STAMP_RING_WIDTH = 1.25
const WINDOW_PERIOD = 5
const WINDOW_RECTS = [[18, -21], [44, -21]] as const
const WINDOW_WIDTH = 6
const WINDOW_HEIGHT = 8
const ROUTE_DASH = [4, 6]
const PLANES_PER_ROUTE = 2
const PLANE_FADE_IN = 0.10
const PLANE_FADE_OUT = 0.15
const PULSE_LENGTH = 38
const PULSE_OPACITY = 0.25
const GLOW_STOPS = [0, 0.40, 0.74, 1] as const
const BLUE_GLOW_PHASE = 0.4

function getBreath(time: number, period: number, phase = 0): number {
  return (1 - Math.cos(FULL_TURN * ((time / period + phase) % 1))) / 2
}

function drawGlow(ctx: Context, center: Point, radius: number, colors: GlowColors): void {
  const { x, y } = center
  const gradient = ctx.createRadialGradient(x, y, 0, x, y, radius)
  GLOW_STOPS.forEach((stop, index) => gradient.addColorStop(stop, colors[index]))
  ctx.fillStyle = gradient
  ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2)
}

export function drawPostalGlows(ctx: Context, size: CanvasSize, time: number, glows: HomePalette["glows"]): void {
  const { width, height } = size
  if (width <= 0 || height <= 0) return

  const radius = Math.min(width * 0.61, height * 0.57)
  const amberScale = 0.94 + 0.13 * getBreath(time, GLOW_PERIOD)
  const blueScale = 0.95 + 0.12 * getBreath(time, GLOW_PERIOD, BLUE_GLOW_PHASE)
  drawGlow(ctx, { x: width * 0.085, y: height * 0.88 }, radius * amberScale, glows.amber)
  drawGlow(ctx, { x: width * 0.93, y: height * 0.08 }, radius * blueScale, glows.blue)
}

function traceCurve(ctx: Context, [start, first, second, end]: Cubic): void {
  ctx.beginPath()
  ctx.moveTo(start.x, start.y)
  ctx.bezierCurveTo(first.x, first.y, second.x, second.y, end.x, end.y)
}

function drawPostOfficeOutline(ctx: Context, scale: number, color: string): void {
  ctx.strokeStyle = color
  ctx.lineWidth = 1.35 / scale
  ctx.beginPath()
  ctx.moveTo(7, -27)
  ctx.lineTo(34, -44)
  ctx.lineTo(61, -27)
  ctx.closePath()
  ctx.moveTo(12, -27)
  ctx.lineTo(12, 0)
  ctx.lineTo(56, 0)
  ctx.lineTo(56, -27)
  ctx.moveTo(28, 0)
  ctx.lineTo(28, -13)
  ctx.quadraticCurveTo(34, -21, 40, -13)
  ctx.lineTo(40, 0)
  ctx.moveTo(34, -44)
  ctx.lineTo(34, -POST_OFFICE_ART.height)
  ctx.lineTo(46, -POST_OFFICE_ART.height)
  ctx.lineTo(43, -50)
  ctx.lineTo(34, -50)
  ctx.moveTo(72, 0)
  ctx.lineTo(72, -11)
  ctx.moveTo(65, -11)
  ctx.lineTo(65, -18)
  ctx.quadraticCurveTo(65, -21, 68, -21)
  ctx.lineTo(76, -21)
  ctx.quadraticCurveTo(79, -21, 79, -18)
  ctx.lineTo(79, -11)
  ctx.closePath()
  ctx.stroke()
}

function drawPostOfficeDetails(ctx: Context, scale: number, color: string): void {
  ctx.strokeStyle = color
  ctx.lineWidth = 1 / scale
  ctx.beginPath()
  ctx.moveTo(0, 0)
  ctx.lineTo(POST_OFFICE_ART.width, 0)
  ctx.moveTo(26, 3)
  ctx.lineTo(42, 3)
  ctx.rect(29, -37, 10, 6)
  ctx.moveTo(29, -37)
  ctx.lineTo(34, -33)
  ctx.lineTo(39, -37)
  ctx.moveTo(68, -16)
  ctx.lineTo(76, -16)
  for (const [x, y] of WINDOW_RECTS) {
    ctx.rect(x - 0.8, y - 0.8, WINDOW_WIDTH + 1.6, WINDOW_HEIGHT + 1.6)
  }
  ctx.stroke()
}

function drawPostOffice(ctx: Context, { origin, scale }: PostOfficeLayout, colors: HomePalette["postOffice"]): void {
  ctx.save()
  ctx.translate(origin.x, origin.y)
  ctx.scale(scale, scale)
  ctx.lineJoin = "round"
  ctx.lineCap = "round"
  drawPostOfficeOutline(ctx, scale, colors.outline)
  drawPostOfficeDetails(ctx, scale, colors.detail)
  ctx.restore()
}

function drawStampMark(ctx: Context, origin: Point, colors: HomePalette["stamp"]): void {
  ctx.save()
  ctx.translate(origin.x, origin.y)
  ctx.rotate(STAMP_TILT)
  ctx.lineWidth = 1
  ctx.lineCap = "round"
  ctx.strokeStyle = colors.wave
  ctx.beginPath()
  for (const y of [-6, 0, 6]) {
    ctx.moveTo(24, y)
    ctx.bezierCurveTo(34, y - 8, 41, y + 8, 51, y)
    ctx.bezierCurveTo(58, y - 5, 65, y - 4, 72, y - 1)
  }
  ctx.stroke()

  ctx.strokeStyle = colors.ring
  ctx.beginPath()
  ctx.rect(-7, -4, 14, 8)
  ctx.moveTo(-7, -4)
  ctx.lineTo(0, 1)
  ctx.lineTo(7, -4)
  ctx.stroke()
  ctx.restore()
}

export function drawPostalLinework(ctx: Context, scene: PostalRouteScene, palette: HomePalette): void {
  ctx.save()
  ctx.lineWidth = 1
  ctx.setLineDash(ROUTE_DASH)
  for (const route of scene.routes) {
    traceCurve(ctx, route.curve)
    ctx.strokeStyle = palette.routes[route.id].line
    ctx.stroke()
  }
  ctx.restore()

  drawPostOffice(ctx, scene.postOffice, palette.postOffice)
  drawStampMark(ctx, scene.stamp, palette.stamp)
}

function drawStampRings(ctx: Context, origin: Point, time: number, color: string): void {
  ctx.save()
  ctx.translate(origin.x, origin.y)
  ctx.rotate(STAMP_TILT + FULL_TURN * ((time % STAMP_PERIOD) / STAMP_PERIOD))
  ctx.lineWidth = STAMP_RING_WIDTH
  ctx.strokeStyle = color
  ctx.beginPath()
  ctx.arc(0, 0, 21, 0, FULL_TURN)
  ctx.moveTo(17, 0)
  ctx.arc(0, 0, 17, 0, FULL_TURN)
  ctx.moveTo(0, -11)
  ctx.arc(0, 0, 11, -Math.PI / 2, -0.12)
  ctx.moveTo(0, 11)
  ctx.arc(0, 0, 11, Math.PI / 2, Math.PI - 0.12)
  ctx.stroke()
  ctx.restore()
}

function drawPostOfficeWindows(
  ctx: Context,
  { origin, scale }: PostOfficeLayout,
  time: number,
  color: string,
): void {
  ctx.save()
  ctx.translate(origin.x, origin.y)
  ctx.scale(scale, scale)
  ctx.fillStyle = color
  ctx.globalAlpha = 0.35 + 0.30 * getBreath(time, WINDOW_PERIOD)
  for (const [x, y] of WINDOW_RECTS) ctx.fillRect(x, y, WINDOW_WIDTH, WINDOW_HEIGHT)
  ctx.restore()
}

function getFlightOpacity(progress: number): number {
  const phase = Math.min(progress / PLANE_FADE_IN, (1 - progress) / PLANE_FADE_OUT, 1)
  const clamped = Math.max(0, phase)
  return clamped * clamped * (3 - 2 * clamped)
}

type FlightFrame = {
  route: FlightRoute
  distance: number
  opacity: number
}

function drawSignalPulse(ctx: Context, { route, distance, opacity }: FlightFrame, color: string): void {
  const startDistance = Math.max(0, distance - PULSE_LENGTH)
  if (distance <= startDistance) return

  const from = getCurveParameter(route, startDistance)
  const to = getCurveParameter(route, distance)
  const segment = getCurveSegment(route.curve, from, to)
  const [start, , , end] = segment
  const gradient = ctx.createLinearGradient(start.x, start.y, end.x, end.y)
  gradient.addColorStop(0, "clear")
  gradient.addColorStop(0.72, color)
  gradient.addColorStop(1, "clear")
  ctx.save()
  ctx.globalAlpha = PULSE_OPACITY * opacity
  ctx.lineWidth = 1
  ctx.setLineDash(ROUTE_DASH)
  ctx.lineDashOffset = startDistance % (ROUTE_DASH[0] + ROUTE_DASH[1])
  ctx.strokeStyle = gradient
  traceCurve(ctx, segment)
  ctx.stroke()
  ctx.restore()
}

function drawPaperPlane(ctx: Context, { route, distance, opacity }: FlightFrame, color: string): void {
  const alpha = POSTAL_PLANE_OPACITY * opacity
  const t = getCurveParameter(route, distance)
  const point = getCurvePoint(route.curve, t)
  const tangent = getCurveTangent(route.curve, t)
  ctx.save()
  ctx.translate(point.x, point.y)
  ctx.rotate(Math.atan2(tangent.y, tangent.x))
  ctx.lineWidth = 1
  ctx.lineJoin = "round"
  ctx.beginPath()
  ctx.moveTo(9, 0)
  ctx.lineTo(-8, -6)
  ctx.lineTo(-4, 0)
  ctx.lineTo(-8, 6)
  ctx.closePath()
  ctx.fillStyle = color
  ctx.globalAlpha = alpha * 0.14
  ctx.fill()
  ctx.moveTo(-4, 0)
  ctx.lineTo(9, 0)
  ctx.strokeStyle = color
  ctx.globalAlpha = alpha
  ctx.stroke()
  ctx.restore()
}

function getFlightProgress(route: FlightRoute, time: number): number {
  const elapsed = time - route.delay
  return elapsed > 0 && route.length > 0 ? (elapsed % route.period) / route.period : 0
}

function getVisibleFlights(routes: readonly FlightRoute[], time: number): FlightFrame[] {
  const flights: FlightFrame[] = []
  for (const route of routes) {
    const spacing = route.period / PLANES_PER_ROUTE
    for (let planeIndex = 0; planeIndex < PLANES_PER_ROUTE; planeIndex += 1) {
      const progress = getFlightProgress(route, time + planeIndex * spacing)
      const opacity = getFlightOpacity(progress)
      if (opacity > 0) flights.push({ route, distance: progress * route.length, opacity })
    }
  }
  return flights
}

export function drawPostalMotion(ctx: Context, scene: PostalRouteScene, time: number, palette: HomePalette): void {
  drawStampRings(ctx, scene.stamp, time, palette.stamp.ring)
  drawPostOfficeWindows(ctx, scene.postOffice, time, palette.postOffice.window)

  const flights = getVisibleFlights(scene.routes, time)
  for (const flight of flights) drawSignalPulse(ctx, flight, palette.routes[flight.route.id].pulse)
  for (const flight of flights) drawPaperPlane(ctx, flight, palette.routes[flight.route.id].plane)
}
