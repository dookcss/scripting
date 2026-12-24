import {
  Device, HStack, Image, RoundedRectangle, Spacer, Text, VStack, ZStack,
  type Shape,
  type VirtualNode,
} from "scripting"
import {
  CANVAS_BASE, TEXT_SECONDARY,
  type ColorToken,
} from "../core/theme"

function parseIosMajorVersion(): number {
  try {
    const raw = String(Device?.systemVersion ?? "")
    const major = parseInt(raw.split(".")[0] ?? "0", 10)
    return Number.isFinite(major) ? major : 0
  } catch {
    return 0
  }
}

export const IOS_MAJOR = parseIosMajorVersion()

let forceFallbackForPreview = false

export function setGlassFallbackForPreview(enabled: boolean): void {
  forceFallbackForPreview = enabled
}

export function supportsLiquidGlass(): boolean {
  if (forceFallbackForPreview) return false
  try {
    return IOS_MAJOR >= 26 && typeof UIGlass !== "undefined"
  } catch {
    return false
  }
}

export function supportsTabComponent(): boolean {
  return IOS_MAJOR >= 18
}
const glassEffectCache = new Map<string, Record<string, any>>()

export function glassEffectProps(options?: {
  cornerRadius?: number
  capsule?: boolean
  tint?: string
  interactive?: boolean
}): Record<string, any> {
  if (!supportsLiquidGlass()) return {}
  const key = `${options?.capsule ? "cap" : (options?.cornerRadius ?? 22)}|${options?.tint ?? ""}|${options?.interactive ? 1 : 0}`
  const cached = glassEffectCache.get(key)
  if (cached) return cached
  try {
    let glass = UIGlass.regular()
    if (options?.tint) glass = glass.tint(options.tint as any)
    if (options?.interactive) glass = glass.interactive(true)
    const shape: Shape = options?.capsule
      ? "capsule"
      : { type: "rect", cornerRadius: options?.cornerRadius ?? 22 }
    const result = { glassEffect: { glass, shape } }
    glassEffectCache.set(key, result)
    return result
  } catch {
    return {}
  }
}

export function glassTabBarProps(): Record<string, any> {
  return {}
}

export const TRANSPARENT_LIST_PROPS = {
  scrollContentBackground: "hidden" as const,
}

const glassListPropsCache = new Map<string, Record<string, any>>()

export function glassListProps(mood?: AmbientMood): Record<string, any> {
  let isDark = false
  try {
    isDark = Device.colorScheme === "dark"
  } catch {
    isDark = false
  }
  const key = mood ?? "overview"
  const cacheKey = `${key}:${isDark ? "d" : "l"}`
  const cached = glassListPropsCache.get(cacheKey)
  if (cached) return cached
  const colors = isDark ? DARK_MESH_BY_MOOD[key] : LIGHT_MESH_BY_MOOD[key]
  const canvas = {
    width: 3,
    height: 3,
    points: MESH_POINTS,
    colors,
    background: isDark ? CANVAS_BASE.dark : CANVAS_BASE.light,
    smoothsColors: true,
  }
  const result = {
    scrollContentBackground: "hidden" as const,
    scrollIndicator: "hidden" as const,
    navigationContainerBackground: canvas as any,
    background: { style: canvas as any, shape: "rect" as const },
  }
  glassListPropsCache.set(cacheKey, result)
  return result
}

export type AmbientMood = "overview" | "zones" | "compute" | "network"

const LIGHT_MESH_BY_MOOD: Record<AmbientMood, string[]> = {
  overview: [
    "#FFE3C7", "#F7F9FD", "#DCEAFF",
    "#FFF3E6", "#F6F8FC", "#ECF1FF",
    "#F1EAFF", "#F8F9FD", "#FFEDD8",
  ],
  zones: [
    "#D6EBFF", "#F5F8FD", "#FFE7CE",
    "#EDF5FF", "#F6F8FC", "#FFF3E5",
    "#E4F3F0", "#F5F7FB", "#E8EDFF",
  ],
  compute: [
    "#FFDFC0", "#F7F7FC", "#E3E5FF",
    "#FFF0E0", "#F6F7FB", "#EBEEFF",
    "#E1F5EE", "#F7F8FC", "#FFEEDA",
  ],
  network: [
    "#E3DEFF", "#F6F7FC", "#D5F1EA",
    "#F0ECFF", "#F5F7FB", "#E8F7F3",
    "#FFE3DC", "#F6F8FC", "#E0ECFF",
  ],
}

const DARK_MESH_BY_MOOD: Record<AmbientMood, string[]> = {
  overview: [
    "#3E1E08", "#0C101B", "#0D2144",
    "#1D1215", "#090C14", "#0E172B",
    "#19122C", "#0B0E17", "#2C170B",
  ],
  zones: [
    "#0C2643", "#0A0F1A", "#351D0B",
    "#0D192C", "#090C14", "#1B1314",
    "#0B2321", "#0A0E17", "#151A35",
  ],
  compute: [
    "#3C1C0A", "#0D101B", "#1D1739",
    "#211311", "#090C14", "#12152B",
    "#0A231C", "#0B0E17", "#2C180C",
  ],
  network: [
    "#20163D", "#0B0F1A", "#0A2725",
    "#161227", "#090C14", "#0D1D23",
    "#2E121A", "#0B0E17", "#0F1E37",
  ],
}

const MESH_POINTS: [number, number][] = [
  [0.0, 0.0], [0.5, 0.0], [1.0, 0.0],
  [0.0, 0.5], [0.52, 0.46], [1.0, 0.5],
  [0.0, 1.0], [0.5, 1.0], [1.0, 1.0],
]

export function AmbientBackground(props: { mood?: AmbientMood }): VirtualNode {
  let isDark = false
  try {
    isDark = Device.colorScheme === "dark"
  } catch {
    isDark = false
  }
  const mood = props.mood ?? "overview"
  const colors = isDark ? DARK_MESH_BY_MOOD[mood] : LIGHT_MESH_BY_MOOD[mood]

  return (
    <VStack
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      background={{
        width: 3,
        height: 3,
        points: MESH_POINTS,
        colors: colors as any,
        background: (isDark ? CANVAS_BASE.dark : CANVAS_BASE.light) as any,
        smoothsColors: true,
      }}
      ignoresSafeArea
    />
  )
}

export function GlassScaffold(props: {
  mood?: AmbientMood
  children: NodeChild
}): VirtualNode {
  return (
    <ZStack
      alignment="top"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
    >
      <AmbientBackground mood={props.mood} />
      {props.children}
    </ZStack>
  )
}

const GLASS_PALETTE = {
  rim: { light: "rgba(255, 255, 255, 0.92)", dark: "rgba(255, 255, 255, 0.18)" },
  fill: { light: "rgba(255, 255, 255, 0.66)", dark: "rgba(24, 30, 44, 0.62)" },
  subFill: { light: "rgba(255, 255, 255, 0.46)", dark: "rgba(255, 255, 255, 0.06)" },
  hairline: { light: "rgba(15, 23, 42, 0.06)", dark: "rgba(255, 255, 255, 0.10)" },
}

const BRAND_GLASS_FILL = {
  light: "rgba(255, 247, 239, 0.86)",
  dark: "rgba(58, 44, 34, 0.58)",
}

export function glassPalette(): typeof GLASS_PALETTE {
  return GLASS_PALETTE
}

export type NodeChild =
  | VirtualNode
  | boolean
  | undefined
  | null
  | (VirtualNode | undefined | null | boolean)[]

export function GlassPanel(props: {
  children: NodeChild
  cornerRadius?: number
  contentInset?: number
  spacing?: number
  alignment?: "leading" | "center" | "trailing"

  tint?: "brand" | "none"

  onTap?: () => void
}): VirtualNode {
  const radius = props.cornerRadius ?? 24
  const palette = glassPalette()
  const isBrand = props.tint === "brand"

  const fillStyle = isBrand ? BRAND_GLASS_FILL : palette.fill
  const tapProps = props.onTap
    ? { onTapGesture: props.onTap, contentShape: "rect" as const }
    : {}

  return (
    <VStack
      alignment={props.alignment ?? "leading"}
      spacing={props.spacing ?? 12}
      padding={props.contentInset ?? 16}
      frame={{ maxWidth: "infinity", alignment: props.alignment ?? "leading" }}
      background={{
        style: fillStyle as any,
        shape: { type: "rect", cornerRadius: radius },
      }}
      {...glassEffectProps({ cornerRadius: radius })}
      {...tapProps}
    >
      {props.children}
    </VStack>
  )
}

export function GlassPill(props: {
  children: NodeChild
  padding?: { top?: number; bottom?: number; leading?: number; trailing?: number }
  interactive?: boolean
}): VirtualNode {
  const palette = glassPalette()
  return (
    <HStack
      spacing={4}
      alignment="center"
      padding={props.padding ?? { top: 5, bottom: 5, leading: 10, trailing: 10 }}
      background={{ style: palette.fill as any, shape: "capsule" }}
      {...glassEffectProps({ capsule: true, interactive: props.interactive })}
    >
      {props.children}
    </HStack>
  )
}

export function glassSectionHeader(props: {
  title: string
  subtitle?: string
  systemName?: string
  color?: ColorToken | any
  trailing?: VirtualNode
}): VirtualNode {
  return (
    <HStack
      spacing={6}
      alignment="center"
      frame={{ maxWidth: "infinity" }}
      padding={{ leading: 2, trailing: 2 }}
    >
      {props.systemName ? (
        <Image
          systemName={props.systemName}
          font={11}
          fontWeight="semibold"
          foregroundStyle={(props.color ?? TEXT_SECONDARY) as any}
        />
      ) : null}
      <Text font={12} fontWeight="bold" foregroundStyle="secondaryLabel">
        {props.title}
      </Text>
      {props.subtitle ? (
        <Text font={11} foregroundStyle={TEXT_SECONDARY} lineLimit={1}>
          · {props.subtitle}
        </Text>
      ) : null}
      <Spacer />
      {props.trailing ?? null}
    </HStack>
  )
}
