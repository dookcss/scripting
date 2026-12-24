import {
  AppEvents,
  Canvas,
  GeometryReader,
  Rectangle,
  Script,
  TimelineCanvas,
  ZStack,
  useEffect,
  useMemo,
  useState,
} from "scripting"
import type { CanvasRenderingContext, CanvasSize, Rect, ScenePhase } from "scripting"
import type { HomePalette } from "./home-palette"
import { drawHorseCourier } from "./horse-courier-drawing"
import { drawPostalGlows, drawPostalLinework, drawPostalMotion } from "./postal-route-drawing"
import { buildPostalRouteScene } from "./postal-route-geometry"

const CONTAINER_EDGES = { regions: "container", edges: "all" } as const
const FLIGHT_SCHEDULE = { minimumInterval: 1 / 30 }
const GLOW_SCHEDULE = { minimumInterval: 1 / 12 }
const STATIC_SCENE_TIME = 9
const MINIMUM_ROUTE_WIDTH = 180
const MINIMUM_ROUTE_HEIGHT = 140
const FILL_FRAME = { maxWidth: "infinity", maxHeight: "infinity" } as const

function usePostalRouteActivity() {
  const [isVisible, setIsVisible] = useState(true)
  const [isSelected, setIsSelected] = useState(true)
  const [isSceneActive, setIsSceneActive] = useState(true)

  useEffect(() => {
    const handleScenePhase = (phase: ScenePhase) => setIsSceneActive(phase === "active")
    const scenePhase = AppEvents?.scenePhase
    scenePhase?.addListener(handleScenePhase)
    const unsubscribeTab = Script.env === "home_screen" ? Script.onHomeTabEvent?.(event => {
      if (event !== "reselected") setIsSelected(event === "selected")
    }) : null

    return () => {
      scenePhase?.removeListener(handleScenePhase)
      unsubscribeTab?.()
    }
  }, [])

  return {
    isPaused: !isVisible || !isSelected || !isSceneActive,
    onAppear: () => setIsVisible(true),
    onDisappear: () => setIsVisible(false),
  }
}

function createSceneResolver(safeArea: Rect) {
  let cachedSize: CanvasSize | null = null
  let cachedScene: ReturnType<typeof buildPostalRouteScene> | null = null

  return (size: CanvasSize) => {
    if (!cachedScene || cachedSize?.width !== size.width || cachedSize?.height !== size.height) {
      cachedSize = size
      cachedScene = buildPostalRouteScene(safeArea, size)
    }
    return cachedScene
  }
}

function PostalRouteCanvas({ safeArea: { x, y, width, height }, isPaused, palette }: {
  safeArea: Rect
  isPaused: boolean
  palette: HomePalette
}) {
  const resolveScene = useMemo(() => createSceneResolver({ x, y, width, height }), [x, y, width, height])
  const background = <Rectangle fill={palette.background} frame={FILL_FRAME} />
  if (typeof Canvas !== "function" || width < MINIMUM_ROUTE_WIDTH || height < MINIMUM_ROUTE_HEIGHT) {
    return <ZStack frame={FILL_FRAME} ignoresSafeArea={CONTAINER_EDGES}>{background}</ZStack>
  }

  const drawLinework = (ctx: CanvasRenderingContext, size: CanvasSize) => {
    drawPostalLinework(ctx, resolveScene(size), palette)
  }
  const drawGlows = (ctx: CanvasRenderingContext, size: CanvasSize, time: number) => {
    drawPostalGlows(ctx, size, time, palette.glows)
  }
  const drawMotion = (ctx: CanvasRenderingContext, size: CanvasSize, time: number) => {
    const scene = resolveScene(size)
    drawPostalMotion(ctx, scene, time, palette)
    drawHorseCourier(ctx, scene, time, palette)
  }

  if (typeof TimelineCanvas !== "function") {
    return (
      <Canvas
        frame={FILL_FRAME}
        ignoresSafeArea={CONTAINER_EDGES}
        draw={(ctx, size) => {
          ctx.fillStyle = palette.background
          ctx.fillRect(0, 0, size.width, size.height)
          drawGlows(ctx, size, STATIC_SCENE_TIME)
          drawLinework(ctx, size)
          drawMotion(ctx, size, STATIC_SCENE_TIME)
        }}
      />
    )
  }

  return (
    <ZStack frame={FILL_FRAME} ignoresSafeArea={CONTAINER_EDGES}>
      {background}
      <TimelineCanvas
        frame={FILL_FRAME}
        opaque={false}
        schedule={GLOW_SCHEDULE}
        paused={isPaused}
        draw={drawGlows}
      />
      <Canvas frame={FILL_FRAME} opaque={false} draw={drawLinework} />
      <TimelineCanvas
        frame={FILL_FRAME}
        opaque={false}
        schedule={FLIGHT_SCHEDULE}
        paused={isPaused}
        draw={drawMotion}
      />
    </ZStack>
  )
}

export function PostalRouteBackground({ palette }: { palette: HomePalette }) {
  const { isPaused, onAppear, onDisappear } = usePostalRouteActivity()

  return (
    <GeometryReader
      allowsHitTesting={false}
      accessibilityHidden={true}
      onAppear={onAppear}
      onDisappear={onDisappear}
    >
      {proxy => (
        <PostalRouteCanvas
          safeArea={{ x: proxy.safeAreaInsets.leading, y: proxy.safeAreaInsets.top, ...proxy.size }}
          isPaused={isPaused}
          palette={palette}
        />
      )}
    </GeometryReader>
  )
}
