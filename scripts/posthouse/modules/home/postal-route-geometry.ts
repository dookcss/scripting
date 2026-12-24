import type { CanvasSize, Point, Rect } from "scripting"

type Cubic = readonly [Point, Point, Point, Point]

export type FlightRouteId = "near" | "far"

type FlightTiming = {
  id: FlightRouteId
  period: number
  delay: number
}

type FlightRoute = FlightTiming & {
  curve: Cubic
  distances: readonly number[]
  length: number
}

export type PostOfficeLayout = {
  origin: Point
  scale: number
}

export const POST_OFFICE_ART = { width: 91, height: 54 } as const

const SAMPLE_COUNT = 64
const POST_OFFICE_CLEARANCE = 20
const POST_OFFICE_SCALE_LIMIT = 1.65
const STAMP_HEADER_OFFSET = 18
const STAMP_MINIMUM_CENTER_Y = 26
const DEPARTURE_OFFSETS = [{ x: 46, y: -37 }, { x: 32, y: -43 }] as const
const FLIGHT_TIMINGS: readonly [FlightTiming, FlightTiming] = [
  { id: "near", period: 12, delay: 0 },
  { id: "far", period: 13.5, delay: 5.5 },
]

function interpolate(start: number, end: number, fraction: number): number {
  return start + (end - start) * fraction
}

export function getCurvePoint([start, first, second, end]: Cubic, t: number): Point {
  const remaining = 1 - t
  const startWeight = remaining ** 3
  const firstWeight = 3 * remaining ** 2 * t
  const secondWeight = 3 * remaining * t ** 2
  const endWeight = t ** 3
  return {
    x: startWeight * start.x + firstWeight * first.x + secondWeight * second.x + endWeight * end.x,
    y: startWeight * start.y + firstWeight * first.y + secondWeight * second.y + endWeight * end.y,
  }
}

export function getCurveTangent([start, first, second, end]: Cubic, t: number): Point {
  const remaining = 1 - t
  const firstWeight = 3 * remaining ** 2
  const secondWeight = 6 * remaining * t
  const endWeight = 3 * t ** 2
  return {
    x: firstWeight * (first.x - start.x)
      + secondWeight * (second.x - first.x) + endWeight * (end.x - second.x),
    y: firstWeight * (first.y - start.y)
      + secondWeight * (second.y - first.y) + endWeight * (end.y - second.y),
  }
}

export function getCurveSegment(curve: Cubic, from: number, to: number): Cubic {
  const start = getCurvePoint(curve, from)
  const end = getCurvePoint(curve, to)
  const startTangent = getCurveTangent(curve, from)
  const endTangent = getCurveTangent(curve, to)
  const tangentScale = (to - from) / 3
  return [
    start,
    { x: start.x + tangentScale * startTangent.x, y: start.y + tangentScale * startTangent.y },
    { x: end.x - tangentScale * endTangent.x, y: end.y - tangentScale * endTangent.y },
    end,
  ]
}

function buildFlightRoute(curve: Cubic, timing: FlightTiming): FlightRoute {
  const distances = [0]
  let previous = curve[0]
  let length = 0
  for (let index = 1; index <= SAMPLE_COUNT; index += 1) {
    const point = getCurvePoint(curve, index / SAMPLE_COUNT)
    length += Math.hypot(point.x - previous.x, point.y - previous.y)
    distances.push(length)
    previous = point
  }
  return { ...timing, curve, distances, length }
}

export function getCurveParameter(route: FlightRoute, distance: number): number {
  if (distance <= 0) return 0
  if (distance >= route.length) return 1

  let left = 0
  let right = SAMPLE_COUNT
  while (right - left > 1) {
    const middle = (left + right) >>> 1
    if (route.distances[middle] < distance) left = middle
    else right = middle
  }
  const lower = route.distances[left]
  const upper = route.distances[right]
  return (left + (distance - lower) / (upper - lower)) / SAMPLE_COUNT
}

export function buildPostalRouteScene(safeArea: Rect, canvas: CanvasSize) {
  const left = Math.min(safeArea.x, Math.max(0, canvas.width - safeArea.width))
  const top = Math.min(safeArea.y, Math.max(0, canvas.height - safeArea.height))
  const width = Math.min(safeArea.width, canvas.width - left)
  const height = Math.min(safeArea.height, canvas.height - top)
  const postOffice: PostOfficeLayout = {
    origin: { x: left + 22, y: top + height - POST_OFFICE_CLEARANCE },
    scale: Math.min(POST_OFFICE_SCALE_LIMIT, Math.max(1.40, width / 245), height / 150),
  }
  const stamp = { x: left + 47, y: Math.max(STAMP_MINIMUM_CENTER_Y, top - STAMP_HEADER_OFFSET) }
  const [nearStart, farStart] = DEPARTURE_OFFSETS.map(offset => ({
    x: postOffice.origin.x + offset.x * postOffice.scale,
    y: postOffice.origin.y + offset.y * postOffice.scale,
  }))
  const nearEnd = { x: left + width - 42, y: Math.max(16, top - 21) }
  const farEnd = { x: left + width - 76, y: Math.max(12, top - 33) }
  const routePoint = (horizontal: number, vertical: number, start: Point, end: Point) => ({
    x: left + width * horizontal,
    y: interpolate(start.y, end.y, vertical),
  })
  const routes = [
    buildFlightRoute([
      nearStart,
      routePoint(0.70, 0.10, nearStart, nearEnd),
      {
        x: Math.min(left + width * 0.95, nearEnd.x - 12),
        y: interpolate(nearStart.y, nearEnd.y, 0.57),
      },
      nearEnd,
    ], FLIGHT_TIMINGS[0]),
    buildFlightRoute([
      farStart,
      routePoint(0.035, 0.49, farStart, farEnd),
      routePoint(0.52, 0.85, farStart, farEnd),
      farEnd,
    ], FLIGHT_TIMINGS[1]),
  ]

  return { postOffice, stamp, routes, horizontalBounds: { minX: left, maxX: left + width } }
}

export type PostalRouteScene = ReturnType<typeof buildPostalRouteScene>
export type { Cubic, FlightRoute }
