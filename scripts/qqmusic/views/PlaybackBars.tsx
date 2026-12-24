import {
  HStack,
  ZStack,
  modifiers,
  useEffect,
  useMemo,
  useState,
} from "scripting"
import type { Color } from "scripting"
import { useViewVisible } from "./ViewActivity"

const BAR_COUNT = 21
const BAR_WIDTH = 3.5
const BAR_GAP = 5
const IDLE_HEIGHT = 4
const MAX_HEIGHT = 36
const IDLE_SCALE = IDLE_HEIGHT / MAX_HEIGHT

function createBarSpecs(count: number, maxHeight: number, barRgb: string, idleHeight: number) {
  const denom = Math.max(1, count - 1)
  const idleScale = idleHeight / Math.max(1, maxHeight)
  return Array.from({ length: count }, (_, index) => {
    const envelope = 0.55 + 0.45 * Math.sin((index / denom) * Math.PI)
    const distance = Math.abs(index - denom / 2) / Math.max(1, denom / 2)
    const alpha = Math.round((0.86 - distance * 0.34) * 100) / 100
    const duration = 0.42 + (index % 5) * 0.09
    const delay = (index % 4) * 0.11
    return {
      index,
      activeScale: Math.max(idleScale, Math.round((0.28 + 0.72 * envelope) * 100) / 100),
      idleScale,
      duration,
      delay,
      color: `rgba(${barRgb},${alpha})` as Color,
    }
  })
}

export function PlaybackBars({
  active,
  barRgb = "255,255,255",
  barCount = BAR_COUNT,
  barWidth = BAR_WIDTH,
  barGap = BAR_GAP,
  maxHeight = MAX_HEIGHT,
  fillWidth = true,
}: {
  active: boolean
  barRgb?: string
  barCount?: number
  barWidth?: number
  barGap?: number
  maxHeight?: number
  fillWidth?: boolean
}) {
  const visible = useViewVisible()
  const running = active && visible
  const [animated, setAnimated] = useState(false)

  useEffect(() => {
    setAnimated(running)
  }, [running])

  const count = Math.max(3, Math.min(barCount, 32))
  const idleHeight = maxHeight <= 20 ? 3 : IDLE_HEIGHT
  const bars = useMemo(() => createBarSpecs(count, maxHeight, barRgb, idleHeight), [count, maxHeight, barRgb, idleHeight])
  const containerFrame = fillWidth ? { maxWidth: "infinity" as const, height: maxHeight } : { height: maxHeight }

  return (
    <HStack
      spacing={barGap}
      modifiers={modifiers()
        .frame(containerFrame)
        .accessibilityHidden(true)}
    >
      {bars.map(bar => (
        <ZStack
          key={bar.index}
          modifiers={modifiers()
            .frame({ width: barWidth, height: maxHeight })
            .background(bar.color)
            .clipShape({ type: "rect", cornerRadius: barWidth / 2, style: "continuous" })
            .scaleEffect({
              x: 1,
              y: animated ? bar.activeScale : bar.idleScale || IDLE_SCALE,
              anchor: "bottom",
            })
            .animation({
              animation: animated
                ? Animation.smooth({ duration: bar.duration }).repeatForever(true).delay(bar.delay)
                : Animation.easeOut(0.2),
              value: animated,
            })}
        />
      ))}
    </HStack>
  )
}
