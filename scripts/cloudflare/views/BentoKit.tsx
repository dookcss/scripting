import {
  BarChart, Button, Chart, DonutChart, HStack, Image, LineChart, Rectangle,
  RoundedRectangle, Spacer, Text, TextField, VStack, ZStack,
  type VirtualNode,
} from "scripting"
import {
  ALERT_BACKGROUND, ALERT_TITLE, BENTO_BG, BENTO_BORDER, BRAND, BRAND_DARK,
  BRAND_DEEP, BRAND_SOFT, HERO_CARD_BG, HERO_CARD_BORDER, HERO_SUBTILE_BG,
  HERO_SUBTILE_BORDER, HERO_TEXT_MUTED, INFO, LINK, SKELETON, SUCCESS,
  SURFACE_SUBTLE, TEXT_SECONDARY, TEXT_TERTIARY, WARNING, resolve,
  type ColorToken,
} from "../core/theme"
import { iconBadge, statusBadge, type HeroChip } from "./DetailKit"

export const BENTO_ROW_PROPS = {
  listRowBackground: <Rectangle fill="clear" />,
  listRowSeparator: "hidden" as const,
  listRowInsets: { top: 4, leading: 0, bottom: 4, trailing: 0 },
}

export const BENTO_CARD_INSET = { top: 2, bottom: 2, leading: 4, trailing: 4 } as const

export interface HeroStatItem {
  label: string
  value: string
}

export function consoleHeroCard(props: {
  configured: boolean
  title: string
  subtitle: string
  badgeText: string
  stats: HeroStatItem[]
  action: () => void
}): VirtualNode {
  const statusColor = props.configured ? SUCCESS : WARNING
  const statusBg = props.configured
    ? { light: "rgba(16, 185, 129, 0.22)", dark: "rgba(52, 211, 153, 0.22)" }
    : { light: "rgba(245, 158, 11, 0.22)", dark: "rgba(251, 191, 36, 0.22)" }

  return (
    <VStack padding={BENTO_CARD_INSET}>
      <VStack
        alignment="leading"
        spacing={12}
        padding={16}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
        background={{
          style: HERO_CARD_BG as any,
          shape: { type: "rect", cornerRadius: 18 },
        }}
        overlay={<RoundedRectangle cornerRadius={18} stroke={HERO_CARD_BORDER as any} />}
        onTapGesture={props.action}
        contentShape="rect"
      >
          <HStack spacing={12} alignment="center">
            <HStack
              frame={{ width: 42, height: 42, alignment: "center" }}
              background={{
                style: (props.configured ? BRAND : WARNING) as any,
                shape: { type: "rect", cornerRadius: 12 },
              }}
            >
              <Image
                systemName={props.configured ? "cloud.fill" : "exclamationmark.triangle.fill"}
                font={20}
                foregroundStyle="#FFFFFF"
              />
            </HStack>

            <VStack alignment="leading" spacing={2}>
              <Text
                font={16}
                fontWeight="bold"
                foregroundStyle="#FFFFFF"
                lineLimit={1}
                minScaleFactor={0.82}
              >
                {props.title}
              </Text>
              <Text font={12} foregroundStyle={HERO_TEXT_MUTED as any} lineLimit={1}>
                {props.subtitle}
              </Text>
            </VStack>

            <Spacer />

            <HStack
              spacing={5}
              padding={{ top: 4, bottom: 4, leading: 9, trailing: 9 }}
              background={{ style: statusBg as any, shape: "capsule" }}
            >
              <Image systemName="circle.fill" font={6} foregroundStyle={statusColor as any} />
              <Text font={11} fontWeight="semibold" foregroundStyle={statusColor as any} lineLimit={1}>
                {props.badgeText}
              </Text>
            </HStack>
          </HStack>

          {props.stats.length > 0 ? (
            <HStack spacing={8} frame={{ maxWidth: "infinity" }}>
              {props.stats.map((item, idx) => (
                <VStack
                  key={idx}
                  alignment="leading"
                  spacing={3}
                  padding={{ top: 9, bottom: 9, leading: 10, trailing: 10 }}
                  frame={{ maxWidth: "infinity", alignment: "leading" }}
                  background={{
                    style: HERO_SUBTILE_BG as any,
                    shape: { type: "rect", cornerRadius: 11 },
                  }}
                  overlay={<RoundedRectangle cornerRadius={11} stroke={HERO_SUBTILE_BORDER as any} />}
                >
                  <Text font={10} foregroundStyle={HERO_TEXT_MUTED as any} lineLimit={1}>
                    {item.label}
                  </Text>
                  <Text
                    font={16}
                    fontWeight="bold"
                    fontDesign="rounded"
                    monospacedDigit
                    contentTransition="numericText"
                    foregroundStyle="#FFFFFF"
                    lineLimit={1}
                    minScaleFactor={0.78}
                  >
                    {item.value}
                  </Text>
                </VStack>
              ))}
            </HStack>
          ) : null}
      </VStack>
    </VStack>
  )
}

export function featuredEntryCard(props: {
  systemName: string
  color: ColorToken | any
  title: string
  subtitle: string
  tag?: string
  action: () => void
}): VirtualNode {
  return (
    <HStack
      spacing={12}
      alignment="center"
      padding={{ top: 14, bottom: 14, leading: 14, trailing: 14 }}
      frame={{ maxWidth: "infinity" }}
      background={{
        style: BENTO_BG as any,
        shape: { type: "rect", cornerRadius: 16 },
      }}
      overlay={<RoundedRectangle cornerRadius={16} stroke={BENTO_BORDER as any} />}
      onTapGesture={props.action}
      contentShape="rect"
    >
      {iconBadge({ systemName: props.systemName, color: props.color, size: 36, font: 17 })}
      <VStack alignment="leading" spacing={2}>
        <HStack spacing={6} alignment="center">
          <Text font={15} fontWeight="bold">{props.title}</Text>
          {props.tag ? statusBadge(props.tag, props.color) : null}
        </HStack>
        <Text font={12} foregroundStyle={TEXT_SECONDARY} lineLimit={1}>
          {props.subtitle}
        </Text>
      </VStack>
      <Spacer />
      <Image systemName="chevron.right" font={12} foregroundStyle={TEXT_TERTIARY} />
    </HStack>
  )
}

export function bentoEntryCard(props: {
  systemName: string
  color: ColorToken | any
  title: string
  subtitle: string
  action: () => void
}): VirtualNode {
  return (
    <VStack
      alignment="leading"
      spacing={10}
      padding={14}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      background={{
        style: BENTO_BG as any,
        shape: { type: "rect", cornerRadius: 16 },
      }}
      overlay={<RoundedRectangle cornerRadius={16} stroke={BENTO_BORDER as any} />}
      onTapGesture={props.action}
      contentShape="rect"
    >
        <HStack alignment="center">
          {iconBadge({ systemName: props.systemName, color: props.color, size: 32, font: 15 })}
          <Spacer />
          <Image systemName="chevron.right" font={11} foregroundStyle={TEXT_TERTIARY} />
        </HStack>

        <VStack alignment="leading" spacing={2}>
          <Text font={15} fontWeight="bold" lineLimit={1}>
            {props.title}
          </Text>
          <Text font={11} foregroundStyle={TEXT_SECONDARY} lineLimit={1}>
            {props.subtitle}
          </Text>
        </VStack>
    </VStack>
  )
}

export function detailBannerCard(props: {
  systemName: string
  color: ColorToken | any
  subtitle: string
  chips: HeroChip[]
  idLabel?: string
  idValue?: string
  onCopyId?: () => void
  openUrlLabel?: string
  onOpenUrl?: () => void
  extraLines?: Array<{ label: string; value: string }>
}): VirtualNode {
  return (
    <VStack padding={BENTO_CARD_INSET}>
      <VStack
        alignment="leading"
        spacing={10}
        padding={14}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
        background={{
          style: BENTO_BG as any,
          shape: { type: "rect", cornerRadius: 16 },
        }}
        overlay={<RoundedRectangle cornerRadius={16} stroke={BENTO_BORDER as any} />}
      >
        <HStack spacing={10} alignment="center">
          {iconBadge({ systemName: props.systemName, color: props.color, size: 34, font: 16 })}
          <VStack alignment="leading" spacing={4}>
            <Text font={12} foregroundStyle={TEXT_SECONDARY} lineLimit={1}>
              {props.subtitle}
            </Text>
            {props.chips.length > 0 ? (
              <HStack spacing={6} alignment="center">
                {props.chips.map((c, idx) => (
                  <HStack key={idx} spacing={4} alignment="center">
                    {statusBadge(c.text, c.color ?? TEXT_SECONDARY)}
                  </HStack>
                ))}
              </HStack>
            ) : null}
          </VStack>
          <Spacer />
        </HStack>

        {props.idValue || props.onOpenUrl ? (
          <HStack spacing={8} alignment="center">
            {props.idValue ? (
              props.onCopyId ? (
                <Button action={props.onCopyId} buttonStyle="borderless">
                  <HStack
                    spacing={5}
                    padding={{ top: 4, bottom: 4, leading: 9, trailing: 9 }}
                    background={{
                      style: SURFACE_SUBTLE as any,
                      shape: "capsule",
                    }}
                  >
                    <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                      {props.idLabel ?? "ID"}:
                    </Text>
                    <Text font={11} fontWeight="medium" fontDesign="monospaced" foregroundStyle={LINK} lineLimit={1}>
                      {props.idValue}
                    </Text>
                    <Image systemName="doc.on.doc" font={10} foregroundStyle={LINK} />
                  </HStack>
                </Button>
              ) : (
                <HStack
                  spacing={4}
                  padding={{ top: 4, bottom: 4, leading: 9, trailing: 9 }}
                  background={{
                    style: SURFACE_SUBTLE as any,
                    shape: "capsule",
                  }}
                >
                  <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                    {props.idLabel ?? "ID"}:
                  </Text>
                  <Text font={11} fontDesign="monospaced" foregroundStyle={TEXT_SECONDARY} lineLimit={1}>
                    {props.idValue}
                  </Text>
                </HStack>
              )
            ) : null}

            <Spacer />

            {props.onOpenUrl ? (
              <Button action={props.onOpenUrl} buttonStyle="borderless">
                <HStack
                  spacing={4}
                  padding={{ top: 4, bottom: 4, leading: 10, trailing: 10 }}
                  background={{ style: BRAND_SOFT as any, shape: "capsule" }}
                >
                  <Text font={11} fontWeight="semibold" foregroundStyle={BRAND}>
                    {props.openUrlLabel ?? "访问站点"}
                  </Text>
                  <Image systemName="arrow.up.forward" font={10} foregroundStyle={BRAND} />
                </HStack>
              </Button>
            ) : null}
          </HStack>
        ) : null}

        {props.extraLines && props.extraLines.length > 0 ? (
          <VStack alignment="leading" spacing={4} padding={{ top: 2 }}>
            {props.extraLines.map((row, idx) => (
              <HStack key={idx}>
                <Text font={11} foregroundStyle={TEXT_SECONDARY}>{row.label}</Text>
                <Spacer />
                <Text font={11} fontWeight="medium" foregroundStyle={TEXT_SECONDARY} lineLimit={1}>
                  {row.value}
                </Text>
              </HStack>
            ))}
          </VStack>
        ) : null}
      </VStack>
    </VStack>
  )
}

export function kpiTile(props: {
  label: string
  value: string
  sublabel?: string
  systemName?: string
  color?: ColorToken | any
  action?: () => void
}): VirtualNode {
  const valueColorProp = props.color ? { foregroundStyle: props.color as any } : {}
  const card = (
    <VStack
      alignment="leading"
      spacing={5}
      padding={12}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      background={{
        style: BENTO_BG as any,
        shape: { type: "rect", cornerRadius: 14 },
      }}
      overlay={<RoundedRectangle cornerRadius={14} stroke={BENTO_BORDER as any} />}
    >
      <HStack spacing={4} alignment="center">
        {props.systemName ? (
          <Image
            systemName={props.systemName}
            font={11}
            foregroundStyle={(props.color ?? TEXT_SECONDARY) as any}
          />
        ) : null}
        <Text font={11} foregroundStyle={TEXT_SECONDARY} lineLimit={1}>
          {props.label}
        </Text>
      </HStack>
      <Text
        font={17}
        fontWeight="bold"
        fontDesign="rounded"
        monospacedDigit
        contentTransition="numericText"
        lineLimit={1}
        minScaleFactor={0.78}
        {...valueColorProp}
      >
        {props.value}
      </Text>
      {props.sublabel ? (
        <Text font={10} foregroundStyle={TEXT_TERTIARY} lineLimit={1}>
          {props.sublabel}
        </Text>
      ) : null}
    </VStack>
  )

  if (props.action) {
    return (
      <VStack frame={{ maxWidth: "infinity" }} onTapGesture={props.action} contentShape="rect">
        {card}
      </VStack>
    )
  }
  return card
}

export function nativeTrendChart(props: {
  values: number[]
  labels: string[]
  timeRange: string
  height?: number
}): VirtualNode {
  const totalHeight = props.height ?? 148
  const axisHeight = 14
  const axisSpacing = 4
  const yAxisInset = 28
  const plotHeight = Math.max(72, totalHeight - axisHeight - axisSpacing)
  const safeValues = props.values.length > 0 ? props.values : [0, 0]
  const marks = safeValues.map((v, idx) => ({
    label: String(idx),
    value: Math.max(0, v),
    foregroundStyle: BRAND as any,
    interpolationMethod: "catmullRom" as const,
    lineStyle: { lineWidth: 2.5 },
  }))

  const ticks = axisTicks(props.labels, props.timeRange, safeValues.length)
  const showGrid = safeValues.length <= 8

  return (
    <VStack spacing={axisSpacing} frame={{ maxWidth: "infinity", minHeight: totalHeight, maxHeight: totalHeight }}>
      <Chart
        chartXAxis={{ gridLine: showGrid, tick: false, valueLabel: false }}
        chartYAxis="automatic"
        chartLegend="hidden"
        frame={{ maxWidth: "infinity", minHeight: plotHeight, maxHeight: plotHeight }}
      >
        <LineChart marks={marks} />
      </Chart>

      <HStack
        spacing={0}
        frame={{ maxWidth: "infinity", minHeight: axisHeight, maxHeight: axisHeight }}
        padding={{ leading: 0, trailing: yAxisInset }}
      >
        {ticks.map(tick => (
          <Text
            key={`tick-${tick.index}`}
            font={9}
            foregroundStyle={TEXT_TERTIARY}
            monospacedDigit
            lineLimit={1}
            frame={{ maxWidth: "infinity" }}
          >
            {tick.text}
          </Text>
        ))}
      </HStack>
    </VStack>
  )
}

interface AxisTick {
  index: number
  text: string
}

function axisTicks(labels: string[], timeRange: string, pointCount: number): AxisTick[] {
  const total = Math.min(labels.length, pointCount)
  if (total <= 0) return []

  if (total <= 8) {
    return Array.from({ length: total }, (_, index) => ({ index, text: formatAxisTick(labels[index] ?? "", timeRange) }))
  }

  const maxTicks = timeRange === "24h" ? 6 : 5
  const desired = Math.min(maxTicks, total)
  const indices: number[] = []
  for (let i = 0; i < desired; i++) {
    indices.push(desired === 1 ? 0 : Math.round((i * (total - 1)) / (desired - 1)))
  }

  const unique = Array.from(new Set(indices))
  return unique.map(index => ({ index, text: formatAxisTick(labels[index] ?? "", timeRange) }))
}

function formatAxisTick(iso: string, timeRange: string): string {
  if (!iso) return ""
  const d = new Date(iso)
  if (isNaN(d.getTime())) return iso
  if (timeRange === "24h") {
    const hh = String(d.getHours()).padStart(2, "0")
    const mm = String(d.getMinutes()).padStart(2, "0")
    return `${hh}:${mm}`
  }
  return `${d.getMonth() + 1}/${d.getDate()}`
}

export function nativeMiniChart(props: {
  values: number[]
  color: ColorToken | any
  mode?: "line" | "bar"
  width?: number
  height?: number
}): VirtualNode {
  const safe = props.values.length > 0 ? props.values : [0, 0]
  const w = props.width ?? 68
  const h = props.height ?? 26

  if (props.mode === "bar") {
    return (
      <Chart
        chartXAxis="hidden"
        chartYAxis="hidden"
        chartLegend="hidden"
        frame={{ width: w, height: h }}
      >
        <BarChart
          marks={safe.map((v, i) => ({
            label: String(i),
            value: Math.max(0, v),
            foregroundStyle: props.color as any,
            cornerRadius: 2,
          }))}
        />
      </Chart>
    )
  }

  return (
    <Chart
      chartXAxis="hidden"
      chartYAxis="hidden"
      chartLegend="hidden"
      frame={{ width: w, height: h }}
    >
      <LineChart
        marks={safe.map((v, i) => ({
          label: String(i),
          value: Math.max(0, v),
          foregroundStyle: props.color as any,
          interpolationMethod: "catmullRom" as const,
          lineStyle: { lineWidth: 2 },
        }))}
      />
    </Chart>
  )
}

export function nativeDonutRing(props: {
  ratio: number
  size?: number
  color?: ColorToken | string
  colorScheme?: "light" | "dark"
}): VirtualNode {
  const size = props.size ?? 58
  const clamped = Math.max(0, Math.min(1, props.ratio))
  const hit = Math.round(clamped * 1000) / 10
  const miss = Math.max(0, 100 - hit)
  const accentToken = props.color ?? BRAND
  const scheme = props.colorScheme ?? "light"
  const accentColor = typeof accentToken === "string"
    ? accentToken
    : resolve(accentToken, scheme)
  const emptyTrack = scheme === "dark" ? "#3A3026" : "#F3ECE4"

  return (
    <ZStack frame={{ width: size, height: size }}>
      <Chart
        chartLegend="hidden"
        chartForegroundStyleScale={{
          "命中": (hit > 0 ? accentColor : resolve(SKELETON, scheme)) as any,
          "回源": emptyTrack as any,
        }}
        frame={{ width: size, height: size }}
      >
        <DonutChart
          marks={[
            {
              category: "命中",
              value: hit > 0 ? hit : 0.01,
              innerRadius: { type: "ratio", value: 0.68 },
              foregroundStyle: (hit > 0 ? accentColor : resolve(SKELETON, scheme)) as any,
            },
            {
              category: "回源",
              value: miss,
              innerRadius: { type: "ratio", value: 0.68 },
              foregroundStyle: emptyTrack as any,
            },
          ]}
        />
      </Chart>
      <Text font={12} fontWeight="bold" fontDesign="rounded">
        {hit > 0 ? `${Math.round(hit)}%` : "—"}
      </Text>
    </ZStack>
  )
}

export function bentoListCard(props: {
  leading?: VirtualNode
  systemName?: string
  color?: ColorToken | any
  title: string
  titleColor?: ColorToken | any
  badges?: VirtualNode
  subtitle?: string
  subtitleMono?: boolean
  meta?: string
  trailing?: VirtualNode
  showChevron?: boolean
  onPress?: () => void
  accentColor?: ColorToken | any
}): VirtualNode {
  const borderColor = props.accentColor ?? BENTO_BORDER
  const leftIcon = props.leading ?? (
    props.systemName
      ? iconBadge({
          systemName: props.systemName,
          color: props.color ?? BRAND,
          size: 34,
          font: 16,
        })
      : null
  )

  const titleColorProp = props.titleColor ? { foregroundStyle: props.titleColor as any } : {}
  const subtitleMonoProp = props.subtitleMono ? { fontDesign: "monospaced" as const } : {}
  const tapProps = props.onPress
    ? { onTapGesture: props.onPress, contentShape: "rect" as const }
    : {}
  const showChevron = props.showChevron !== false

  return (
    <VStack padding={BENTO_CARD_INSET}>
      <HStack
        spacing={10}
        alignment="center"
        padding={{ top: 12, bottom: 12, leading: 14, trailing: 14 }}
        frame={{ maxWidth: "infinity" }}
        background={{
          style: BENTO_BG as any,
          shape: { type: "rect", cornerRadius: 15 },
        }}
        overlay={<RoundedRectangle cornerRadius={15} stroke={borderColor as any} />}
        {...tapProps}
      >
        {leftIcon}
        <VStack alignment="leading" spacing={3} frame={{ maxWidth: "infinity", alignment: "leading" }}>
          <HStack spacing={6} alignment="center">
            <Text font={15} fontWeight="semibold" lineLimit={1} {...titleColorProp}>
              {props.title}
            </Text>
            {props.badges ?? null}
          </HStack>
          {props.subtitle ? (
            <Text
              font={12}
              foregroundStyle={TEXT_SECONDARY}
              lineLimit={1}
              {...subtitleMonoProp}
            >
              {props.subtitle}
            </Text>
          ) : null}
          {props.meta ? (
            <Text font={11} foregroundStyle={TEXT_TERTIARY} lineLimit={1}>
              {props.meta}
            </Text>
          ) : null}
        </VStack>
        {props.trailing ?? null}
        {showChevron ? (
          <Image systemName="chevron.right" font={11} foregroundStyle={TEXT_TERTIARY} />
        ) : null}
      </HStack>
    </VStack>
  )
}

export function bentoEmptyCard(props: {
  systemName?: string
  title: string
  subtitle?: string
  actionTitle?: string
  actionIcon?: string
  onAction?: () => void
}): VirtualNode {
  return (
    <VStack padding={BENTO_CARD_INSET}>
      <VStack
        alignment="center"
        spacing={8}
        padding={{ top: 24, bottom: 24, leading: 16, trailing: 16 }}
        frame={{ maxWidth: "infinity", alignment: "center" }}
        background={{
          style: BENTO_BG as any,
          shape: { type: "rect", cornerRadius: 16 },
        }}
        overlay={<RoundedRectangle cornerRadius={16} stroke={BENTO_BORDER as any} />}
      >
        <HStack
          frame={{ width: 44, height: 44, alignment: "center" }}
          background={{ style: SURFACE_SUBTLE as any, shape: "circle" }}
        >
          <Image
            systemName={props.systemName ?? "tray"}
            font={20}
            foregroundStyle={TEXT_TERTIARY}
          />
        </HStack>
        <Text font={14} fontWeight="semibold" foregroundStyle={TEXT_SECONDARY}>
          {props.title}
        </Text>
        {props.subtitle ? (
          <Text font={12} foregroundStyle={TEXT_TERTIARY} multilineTextAlignment="center">
            {props.subtitle}
          </Text>
        ) : null}
        {props.actionTitle && props.onAction ? (
          <Button action={props.onAction} buttonStyle="borderless">
            <HStack
              spacing={5}
              padding={{ top: 7, bottom: 7, leading: 14, trailing: 14 }}
              background={{ style: BRAND_SOFT as any, shape: "capsule" }}
            >
              {props.actionIcon ? (
                <Image systemName={props.actionIcon} font={12} foregroundStyle={BRAND} />
              ) : null}
              <Text font={12} fontWeight="semibold" foregroundStyle={BRAND}>
                {props.actionTitle}
              </Text>
            </HStack>
          </Button>
        ) : null}
      </VStack>
    </VStack>
  )
}

export function bentoSearchBar(props: {
  value: string
  onChanged: (v: string) => void
  prompt: string
}): VirtualNode {
  return (
    <VStack padding={BENTO_CARD_INSET}>
      <HStack
        spacing={8}
        alignment="center"
        padding={{ top: 10, bottom: 10, leading: 12, trailing: 12 }}
        frame={{ maxWidth: "infinity" }}
        background={{
          style: BENTO_BG as any,
          shape: { type: "rect", cornerRadius: 13 },
        }}
        overlay={<RoundedRectangle cornerRadius={13} stroke={BENTO_BORDER as any} />}
      >
        <Image systemName="magnifyingglass" font={14} foregroundStyle={TEXT_SECONDARY} />
        <TextField
          title="搜索"
          prompt={props.prompt}
          value={props.value}
          onChanged={props.onChanged}
          autocorrectionDisabled
          textInputAutocapitalization="never"
          submitLabel="search"
        />
        {props.value ? (
          <Button action={() => props.onChanged("")} buttonStyle="borderless">
            <Image systemName="xmark.circle.fill" font={15} foregroundStyle={TEXT_TERTIARY} />
          </Button>
        ) : null}
      </HStack>
    </VStack>
  )
}

export function bentoInfoCard(props: {
  tone?: "info" | "warning"
  title?: string
  lines: string[]
  systemName?: string
}): VirtualNode {
  const isWarn = props.tone === "warning"
  const borderOverlay = isWarn
    ? {}
    : { overlay: <RoundedRectangle cornerRadius={14} stroke={BENTO_BORDER as any} /> }
  return (
    <VStack padding={BENTO_CARD_INSET}>
      <VStack
        alignment="leading"
        spacing={6}
        padding={14}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
        background={{
          style: (isWarn ? ALERT_BACKGROUND : BENTO_BG) as any,
          shape: { type: "rect", cornerRadius: 14 },
        }}
        {...borderOverlay}
      >
        <HStack spacing={6} alignment="center">
          <Image
            systemName={props.systemName ?? (isWarn ? "exclamationmark.triangle.fill" : "info.circle.fill")}
            font={13}
            foregroundStyle={(isWarn ? BRAND_DEEP : INFO) as any}
          />
          <Text
            font={12}
            fontWeight="semibold"
            foregroundStyle={(isWarn ? ALERT_TITLE : TEXT_SECONDARY) as any}
          >
            {props.title ?? (isWarn ? "注意事项" : "使用说明")}
          </Text>
        </HStack>
        {props.lines.map((line, idx) => (
          <Text
            key={idx}
            font={12}
            foregroundStyle={(isWarn ? BRAND_DARK : TEXT_SECONDARY) as any}
          >
            {line}
          </Text>
        ))}
      </VStack>
    </VStack>
  )
}
