import {
  Button,
  DragGesture,
  HStack,
  Image,
  ProgressView,
  Spacer,
  Text,
  VStack,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "scripting"
import type { Color } from "scripting"
import { haptic } from "./haptics"
import {
  TOOL_RAIL_BOTTOM_INSET,
  TOOL_RAIL_HANDLE_HEIGHT,
  TOOL_RAIL_HANDLE_WIDTH,
} from "./toolRailMetrics"

export type RailAction = {

  id: string

  systemImage: string

  label: string

  group?: string

  active?: boolean

  activeSystemImage?: string

  activeLabel?: string

  disabled?: boolean

  runningLabel?: string
  action: () => void
}

export type RailEdge = "leading" | "trailing"

type ToolRailProps = {

  systemImage: string
  actions: RailAction[]

  activeId?: string | null

  accessibilityLabel?: string

  storageKey: string

  defaultEdge?: RailEdge

  idleDimDelay?: number
}

const HANDLE_W = TOOL_RAIL_HANDLE_WIDTH
const HANDLE_H = TOOL_RAIL_HANDLE_HEIGHT
const BOTTOM_INSET = TOOL_RAIL_BOTTOM_INSET

const HANDLE_RADIUS = HANDLE_W / 2

const PANEL_WIDTH = 152
const PANEL_RADIUS = 18
const PANEL_V_PADDING = 6

const ROW_HEIGHT = 44
const ROW_H_PADDING = 14
const ICON_COLUMN = 20
const ICON_FONT = 17
const LABEL_FONT = 14
const ROW_SPACING = 10

const DIVIDER_WIDTH =
  PANEL_WIDTH - ROW_H_PADDING * 2 - ICON_COLUMN - ROW_SPACING

const GAP_TO_PANEL = 8

const DRAG_MIN_DISTANCE = 5

const SWITCH_EDGE_DISTANCE = 60

const TOP_BAR_SPACE = 100

const TOP_GAP = 12

const DEFAULT_IDLE_DIM_DELAY = 2500

const IDLE_OPACITY = 0.6
const PANEL_FILL: Color = "tertiarySystemBackground"
const SHADOW_COLOR: Color = "rgba(0,0,0,0.20)"
const SHADOW_RADIUS = 10
const SHADOW_Y = 3
const BUSY_COLOR: Color = "systemOrange"
const ACCENT_COLOR: Color = "systemBlue"
const DISABLED_COLOR: Color = "tertiaryLabel"
const SEPARATOR_COLOR: Color = "separator"

type RailAnchor = { edge: RailEdge; y: number }

function loadAnchor(key: string, fallbackEdge: RailEdge): RailAnchor {
  const raw = Storage.get<string>(key)
  if (!raw) return { edge: fallbackEdge, y: 0 }
  try {
    const parsed = JSON.parse(raw)
    const edge: RailEdge =
      parsed?.edge === "leading" || parsed?.edge === "trailing"
        ? parsed.edge
        : fallbackEdge
    const y =
      typeof parsed?.y === "number" && Number.isFinite(parsed.y) ? parsed.y : 0
    return { edge, y }
  } catch {

    return { edge: fallbackEdge, y: 0 }
  }
}

function clampNum(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value))
}

function contentHeightEstimate(): number {
  return Math.max(400, Device.screen.height - TOP_BAR_SPACE)
}

function maxUpFor(height: number): number {
  return Math.max(
    0,
    contentHeightEstimate() - height - BOTTOM_INSET - TOP_GAP,
  )
}

type RowProps = {
  item: RailAction
  running: boolean
  blocked: boolean
  onRun: (item: RailAction) => void
}

function ActionRow({ item, running, blocked, onRun }: RowProps) {
  const unavailable = item.disabled === true || blocked
  const iconTint: Color = running
    ? BUSY_COLOR
    : unavailable
      ? DISABLED_COLOR
      : ACCENT_COLOR
  const labelTint: Color = running
    ? BUSY_COLOR
    : unavailable
      ? DISABLED_COLOR
      : item.active
        ? ACCENT_COLOR
        : "label"

  const icon = item.active
    ? (item.activeSystemImage ?? item.systemImage)
    : item.systemImage
  const text = running
    ? (item.runningLabel ?? "处理中")
    : item.active
      ? (item.activeLabel ?? item.label)
      : item.label

  return (
    <Button
      buttonStyle="borderless"
      accessibilityLabel={text}
      action={() => onRun(item)}
    >
      <HStack
        alignment="center"
        spacing={ROW_SPACING}
        frame={{ maxWidth: "infinity", height: ROW_HEIGHT }}
        padding={{ horizontal: ROW_H_PADDING }}
      >
        <VStack
          alignment="center"
          frame={{ width: ICON_COLUMN }}
        >
          {running ? (
            <ProgressView progressViewStyle="circular" />
          ) : (
            <Image systemName={icon} font={ICON_FONT} foregroundStyle={iconTint} />
          )}
        </VStack>
        <Text font={LABEL_FONT} foregroundStyle={labelTint} lineLimit={1}>
          {text}
        </Text>
        <Spacer />
      </HStack>
    </Button>
  )
}

function GroupDivider() {
  return (
    <HStack
      spacing={0}
      frame={{ maxWidth: "infinity" }}
      padding={{ leading: ROW_H_PADDING + ICON_COLUMN + ROW_SPACING, trailing: ROW_H_PADDING }}
    >

      <VStack frame={{ width: DIVIDER_WIDTH, height: 1 }} background={SEPARATOR_COLOR} />
    </HStack>
  )
}

export function ToolRail({
  systemImage,
  actions,
  activeId = null,
  accessibilityLabel = "更多操作",
  storageKey,
  defaultEdge = "trailing",
  idleDimDelay = DEFAULT_IDLE_DIM_DELAY,
}: ToolRailProps) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [anchor, setAnchor] = useState<RailAnchor>(() =>
    loadAnchor(storageKey, defaultEdge),
  )
  const [dimmed, setDimmed] = useState(false)

  const busy = activeId != null
  const dockedTrailing = anchor.edge === "trailing"

  const anchorRef = useRef(anchor)
  const menuOpenRef = useRef(false)
  const dragStartRef = useRef<RailAnchor | null>(null)
  const draggingRef = useRef(false)
  const guardUntilRef = useRef(0)
  const idleTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)

  const setAnchorSync = (next: RailAnchor) => {
    anchorRef.current = next
    setAnchor(next)
  }

  const expandedHeight = useMemo(() => {
    let dividers = 0
    for (let i = 1; i < actions.length; i += 1) {
      if (actions[i - 1].group !== actions[i].group) dividers += 1
    }
    return (
      actions.length * ROW_HEIGHT +
      dividers +
      PANEL_V_PADDING * 2
    )
  }, [actions])

  const maxUpCollapsed = maxUpFor(HANDLE_H)
  const maxUpExpanded = maxUpFor(expandedHeight)

  const pokeIdle = () => {
    if (idleTimerRef.current) clearTimeout(idleTimerRef.current)
    withAnimation(Animation.easeOut(0.25), () => setDimmed(false))
    if (idleDimDelay <= 0) return
    idleTimerRef.current = setTimeout(() => {
      withAnimation(Animation.easeOut(0.45), () => setDimmed(true))
    }, idleDimDelay)
  }

  useEffect(() => {
    pokeIdle()
    return () => {
      if (idleTimerRef.current) clearTimeout(idleTimerRef.current)
    }
  }, [idleDimDelay])

  const toggleMenu = (open?: boolean) => {
    const next = open ?? !menuOpenRef.current
    if (next === menuOpenRef.current) return
    menuOpenRef.current = next

    if (next) {

      const clamped = clampNum(anchorRef.current.y, -maxUpExpanded, 0)
      if (clamped !== anchorRef.current.y) {
        setAnchorSync({ ...anchorRef.current, y: clamped })
      }
    }
    pokeIdle()
    withAnimation(Animation.snappy({ duration: 0.28 }), () => setMenuOpen(next))
  }

  const handleRun = (item: RailAction) => {

    if (busy || item.disabled) return
    haptic(0.6, 0.5)
    toggleMenu(false)
    item.action()
  }

  const handleToggle = () => {
    if (Date.now() < guardUntilRef.current) return
    haptic(0.4, 0.6)
    toggleMenu()
  }

  const dragGesture = DragGesture({
    coordinateSpace: "global",
    minDistance: 0,
  })
    .onChanged(details => {
      const moved =
        Math.abs(details.translation.width) >= DRAG_MIN_DISTANCE ||
        Math.abs(details.translation.height) >= DRAG_MIN_DISTANCE

      if (!draggingRef.current && !moved) return

      if (!draggingRef.current) {
        draggingRef.current = true
        dragStartRef.current = anchorRef.current
        guardUntilRef.current = Date.now() + 300
        pokeIdle()
        haptic(0.3, 0.6)
        toggleMenu(false)
      }

      const base = dragStartRef.current
      if (!base) return

      setAnchorSync({
        edge: base.edge,
        y: clampNum(base.y + details.translation.height, -maxUpCollapsed, 0),
      })
    })
    .onEnded(details => {
      if (!draggingRef.current) {
        handleToggle()
        return
      }

      draggingRef.current = false
      dragStartRef.current = null
      guardUntilRef.current = Date.now() + 300

      const base = anchorRef.current
      const horizontal = details.translation.width
      const switched =
        Math.abs(horizontal) >= SWITCH_EDGE_DISTANCE
          ? horizontal > 0
            ? "trailing"
            : "leading"
          : base.edge

      const snapped: RailAnchor = {
        edge: switched,
        y: Math.round(clampNum(base.y, -maxUpCollapsed, 0)),
      }
      withAnimation(Animation.snappy({ duration: 0.3 }), () =>
        setAnchorSync(snapped),
      )
      Storage.set(storageKey, JSON.stringify(snapped))
      haptic(0.5, 0.5)
    })

  const dy = clampNum(anchor.y, -maxUpCollapsed, 0)

  const handle = (
    <VStack
      alignment="center"
      frame={{ width: HANDLE_W, height: HANDLE_H }}
      background={{
        style: PANEL_FILL,
        shape: {
          type: "rect",
          cornerRadii: dockedTrailing
            ? { topLeading: HANDLE_RADIUS, bottomLeading: HANDLE_RADIUS }
            : { topTrailing: HANDLE_RADIUS, bottomTrailing: HANDLE_RADIUS },
        },
      }}
      shadow={{ color: SHADOW_COLOR, radius: SHADOW_RADIUS, x: 0, y: SHADOW_Y }}
      contentShape="rect"
      accessibilityLabel={menuOpen ? "收起工具面板" : accessibilityLabel}
      gesture={dragGesture}
    >
      <Image
        systemName={menuOpen ? "xmark" : systemImage}
        font={16}
        foregroundStyle={busy ? BUSY_COLOR : ACCENT_COLOR}
      />
    </VStack>
  )

  const panel = (
    <VStack
      spacing={0}
      frame={{ width: PANEL_WIDTH }}
      padding={{ vertical: PANEL_V_PADDING }}
      background={{
        style: PANEL_FILL,
        shape: { type: "rect", cornerRadius: PANEL_RADIUS },
      }}
      shadow={{ color: SHADOW_COLOR, radius: SHADOW_RADIUS, x: 0, y: SHADOW_Y }}
      transition={Transition.move(dockedTrailing ? "trailing" : "leading")
        .combined(Transition.opacity())
        .animation(Animation.snappy({ duration: 0.28 }))}
    >
      {actions.map((item, index) => {
        const prev = index > 0 ? actions[index - 1] : null
        const showDivider = prev != null && prev.group !== item.group

        return (
          <VStack key={item.id} spacing={0} frame={{ maxWidth: "infinity" }}>
            {showDivider ? <GroupDivider /> : null}
            <ActionRow
              item={item}
              running={activeId === item.id}
              blocked={busy}
              onRun={handleRun}
            />
          </VStack>
        )
      })}
    </VStack>
  )

  return (
    <HStack
      alignment="bottom"
      spacing={GAP_TO_PANEL}
      frame={{ maxWidth: "infinity" }}
      padding={{ bottom: BOTTOM_INSET }}
      offset={{ x: 0, y: dy }}
      opacity={menuOpen || !dimmed ? 1 : IDLE_OPACITY}
    >
      {dockedTrailing ? <Spacer /> : null}
      {menuOpen ? (
        dockedTrailing ? (
          <>
            {panel}
            {handle}
          </>
        ) : (
          <>
            {handle}
            {panel}
          </>
        )
      ) : (
        handle
      )}
      {dockedTrailing ? null : <Spacer />}
    </HStack>
  )
}
