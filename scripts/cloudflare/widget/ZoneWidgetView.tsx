import {
  HStack, Link, Spacer, Text, VStack, Widget,
  type VirtualNode,
} from "scripting"
import { formatBytes, formatCount } from "../core/usageLimits"
import {
  HEAD_CONTROL_H, pixelFooter, pixelHeader, pixelZoneSwitchButton, resolveWidgetSize,
  scriptRouteUrl,
} from "./pixelChrome"
import {
  PixelHandheldBackdrop, PixelPanel, PixelPill, PixelProgressBar, PixelSparkChart,
} from "./pixelPrimitives"
import { PX, snapPixel, type PixelTone } from "./pixelTokens"
import type { WidgetSnapshot, WidgetViewMode, ZoneSnapshot } from "./types"

function zoneDisplayName(name: string, compact: boolean): string {
  if (!compact) return name
  const clean = name.replace(/^www\./, "")
  if (clean.length <= 14) return clean
  const parts = clean.split(".")
  if (parts.length >= 2) {
    const head = parts[0]!
    return head.length <= 10 ? `${head}.${parts[parts.length - 1]}` : head.slice(0, 10)
  }
  return clean.slice(0, 14)
}

function zoneRoute(zone?: ZoneSnapshot | null): { route: string; extra?: Record<string, string> } {
  if (!zone) return { route: "zones" }
  return {
    route: "zone",
    extra: { zoneId: zone.zoneId, zoneName: zone.zoneName },
  }
}

function renderZoneEmpty(props: {
  compact?: boolean
  mode: WidgetViewMode
  modeLocked: boolean
  canSwitchZone: boolean
  rawParameter?: string
  message?: string
  size: { width: number; height: number }
}): VirtualNode {
  const compact = props.compact ?? false
  const padX = compact ? 10 : 12
  const padY = compact ? 9 : 8
  const gap = 8
  const contentW = props.size.width - padX * 2
  const bodyH = props.size.height - padY * 2 - (compact ? 22 : HEAD_CONTROL_H) - gap

  return (
    <PixelHandheldBackdrop cell={2} showAtmosphere>
      <VStack
        alignment="leading"
        spacing={gap}
        padding={{ top: padY, bottom: padY, leading: padX, trailing: padX }}
        frame={{ width: props.size.width, height: props.size.height, alignment: "topLeading" }}
      >
        {pixelHeader({
          title: "域名流量",
          mode: props.mode,
          modeLocked: props.modeLocked,
          route: "zones",
          contentWidth: contentW,
          rawParameter: props.rawParameter,
          hasError: !!props.message,
          compact,
          showZoneSwitch: props.canSwitchZone,
        })}

        <Link url={scriptRouteUrl("zones")} buttonStyle="plain">
          <PixelPanel
            variant="hero"
            padding={compact ? 8 : 11}
            cornerRadiusSteps={3}
            depth={2}
            frame={{ width: contentW, height: bodyH }}
          >
            <VStack alignment="leading" spacing={6} frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}>
              <HStack alignment="center" frame={{ maxWidth: "infinity" }}>
                <Text font={compact ? 12 : 13} fontWeight="heavy" foregroundStyle={PX.textMain} lineLimit={1}>
                  暂无域名流量数据
                </Text>
                <Spacer />
                {PixelPill({ text: "待接入", tone: "muted", width: 42, height: 15 })}
              </HStack>
              <Text font={10.5} foregroundStyle={PX.textSub} lineLimit={3}>
                {props.message || "请在账号中添加域名，或检查 Zone Analytics 读取权限。"}
              </Text>
              <Spacer />
              {props.canSwitchZone && compact ? pixelZoneSwitchButton({ compact: true }) : null}
            </VStack>
          </PixelPanel>
        </Link>
      </VStack>
    </PixelHandheldBackdrop>
  )
}

function renderSmallZone(props: {
  zone: ZoneSnapshot | null | undefined
  snapshot: WidgetSnapshot | null
  mode: WidgetViewMode
  modeLocked: boolean
  canSwitchZone: boolean
  rawParameter?: string
  size: { width: number; height: number }
}): VirtualNode {
  const z = props.zone
  if (!z) {
    return renderZoneEmpty({ ...props, compact: true, message: props.snapshot?.zoneError })
  }
  const dest = zoneRoute(z)
  const padX = 10
  const padY = 9
  const gap = 6
  const contentW = props.size.width - padX * 2
  const bodyH = props.size.height - padY * 2 - 22 - gap
  const heroH = snapPixel(bodyH * 0.54)
  const subH = Math.max(38, bodyH - heroH - gap)
  const halfW = snapPixel((contentW - gap) / 2)
  const hitPct = `${(z.cacheHitRatio * 100).toFixed(0)}%`
  const threatTone: PixelTone = z.totalThreats > 0 ? "danger" : "success"

  return (
    <PixelHandheldBackdrop cell={2} showAtmosphere>
      <VStack
        alignment="leading"
        spacing={gap}
        padding={{ top: padY, bottom: padY, leading: padX, trailing: padX }}
        frame={{ width: props.size.width, height: props.size.height, alignment: "topLeading" }}
      >
        {pixelHeader({
          title: zoneDisplayName(z.zoneName, true),
          mode: props.mode,
          modeLocked: props.modeLocked,
          route: dest.route,
          routeExtra: dest.extra,
          contentWidth: contentW,
          rawParameter: props.rawParameter,
          hasError: !z.hasPermission,
          compact: true,
        })}

        <PixelPanel
          variant="hero"
          padding={{ top: 6, bottom: 10, leading: 8, trailing: 8 }}
          cornerRadiusSteps={3}
          depth={2}
          frame={{ width: contentW, height: heroH }}
        >
          <VStack alignment="leading" spacing={3} frame={{ width: contentW - 16, height: heroH - 16, alignment: "topLeading" }}>
            <HStack alignment="center" frame={{ width: contentW - 16 }}>
              <Link url={scriptRouteUrl(dest.route, dest.extra)} buttonStyle="plain">
                <Text font={10.5} fontWeight="bold" foregroundStyle={PX.textSub} lineLimit={1}>
                  24h 请求
                </Text>
              </Link>
              <Spacer />
              {props.canSwitchZone ? pixelZoneSwitchButton({ compact: true }) : PixelPill({ text: hitPct, tone: "success", width: 36, height: 15 })}
            </HStack>
            <Spacer />
            <Link url={scriptRouteUrl(dest.route, dest.extra)} buttonStyle="plain">
              <HStack alignment="firstTextBaseline" spacing={4} frame={{ width: contentW - 16 }}>
                <Text
                  font={z.hasPermission ? 20 : 15}
                  fontWeight="heavy"
                  monospacedDigit
                  foregroundStyle={z.hasPermission ? PX.textMain : PX.accentWarning}
                  lineLimit={1}
                  minScaleFactor={0.7}
                >
                  {z.hasPermission ? formatCount(z.totalRequests) : "无权限"}
                </Text>
                <Spacer />
                <Text font={9.5} fontWeight="semibold" foregroundStyle={PX.textMuted} lineLimit={1}>
                  {formatBytes(z.totalBytes)}
                </Text>
              </HStack>
            </Link>
          </VStack>
        </PixelPanel>

        <Link url={scriptRouteUrl(dest.route, dest.extra)} buttonStyle="plain">
          <HStack spacing={gap} frame={{ width: contentW, height: subH }}>
            <PixelPanel
              variant="card"
              padding={{ top: 5, bottom: 8, leading: 7, trailing: 7 }}
              cornerRadiusSteps={2}
              depth={2}
              frame={{ width: halfW, height: subH }}
            >
              <VStack alignment="leading" spacing={2} frame={{ width: halfW - 14, height: subH - 13, alignment: "topLeading" }}>
                <Text font={9.5} fontWeight="bold" foregroundStyle={PX.textSub} lineLimit={1}>缓存命中</Text>
                <Spacer />
                <Text font={14} fontWeight="heavy" monospacedDigit foregroundStyle={PX.accentSuccess} lineLimit={1}>
                  {hitPct}
                </Text>
              </VStack>
            </PixelPanel>
            <PixelPanel
              variant="card"
              padding={{ top: 5, bottom: 8, leading: 7, trailing: 7 }}
              cornerRadiusSteps={2}
              depth={2}
              frame={{ width: contentW - halfW - gap, height: subH }}
            >
              <VStack alignment="leading" spacing={2} frame={{ width: contentW - halfW - gap - 14, height: subH - 13, alignment: "topLeading" }}>
                <Text font={9.5} fontWeight="bold" foregroundStyle={PX.textSub} lineLimit={1}>拦截威胁</Text>
                <Spacer />
                <Text
                  font={14}
                  fontWeight="heavy"
                  monospacedDigit
                  foregroundStyle={threatTone === "danger" ? PX.accentDanger : PX.textMain}
                  lineLimit={1}
                >
                  {formatCount(z.totalThreats)}
                </Text>
              </VStack>
            </PixelPanel>
          </HStack>
        </Link>
      </VStack>
    </PixelHandheldBackdrop>
  )
}

function renderMediumZone(props: {
  zone: ZoneSnapshot | null | undefined
  snapshot: WidgetSnapshot | null
  mode: WidgetViewMode
  modeLocked: boolean
  canSwitchZone: boolean
  rawParameter?: string
  size: { width: number; height: number }
}): VirtualNode {
  const z = props.zone
  if (!z) {
    return renderZoneEmpty({ ...props, message: props.snapshot?.zoneError })
  }
  const dest = zoneRoute(z)
  const padX = 11
  const padY = 8
  const gapHead = 6
  const gapCol = 7
  const contentW = props.size.width - padX * 2
  const bodyH = props.size.height - padY * 2 - HEAD_CONTROL_H - gapHead
  const leftW = snapPixel(contentW * 0.43)
  const rightW = contentW - leftW - gapCol
  const hitPct = `${(z.cacheHitRatio * 100).toFixed(1)}%`

  return (
    <PixelHandheldBackdrop cell={2} showAtmosphere>
      <VStack
        alignment="leading"
        spacing={gapHead}
        padding={{ top: padY, bottom: padY, leading: padX, trailing: padX }}
        frame={{ width: props.size.width, height: props.size.height, alignment: "topLeading" }}
      >
        {pixelHeader({
          title: z.zoneName,
          mode: props.mode,
          modeLocked: props.modeLocked,
          route: dest.route,
          routeExtra: dest.extra,
          contentWidth: contentW,
          rawParameter: props.rawParameter,
          hasError: !z.hasPermission,
          showZoneSwitch: props.canSwitchZone,
        })}

        <Link url={scriptRouteUrl(dest.route, dest.extra)} buttonStyle="plain">
          <HStack spacing={gapCol} alignment="top" frame={{ width: contentW, height: bodyH }}>
            <PixelPanel
              variant="hero"
              padding={{ top: 7, bottom: 9, leading: 9, trailing: 9 }}
              cornerRadiusSteps={3}
              depth={2}
              frame={{ width: leftW, height: bodyH }}
            >
              <VStack alignment="leading" spacing={4} frame={{ width: leftW - 18, height: bodyH - 16, alignment: "topLeading" }}>
                <HStack alignment="center" frame={{ width: leftW - 18 }}>
                  <Text font={11} fontWeight="bold" foregroundStyle={PX.textSub} lineLimit={1}>
                    24h 请求
                  </Text>
                  <Spacer />
                  {PixelPill({ text: hitPct, tone: "success", width: 46, height: 15 })}
                </HStack>

                <Text
                  font={z.hasPermission ? 22 : 16}
                  fontWeight="heavy"
                  monospacedDigit
                  foregroundStyle={z.hasPermission ? PX.textMain : PX.accentWarning}
                  lineLimit={1}
                  minScaleFactor={0.7}
                >
                  {z.hasPermission ? formatCount(z.totalRequests) : "未授权"}
                </Text>

                <Spacer />

                <HStack spacing={6} frame={{ width: leftW - 18 }}>
                  <VStack alignment="leading" spacing={1}>
                    <Text font={9.5} foregroundStyle={PX.textMuted}>带宽</Text>
                    <Text font={11} fontWeight="bold" monospacedDigit foregroundStyle={PX.textMain} lineLimit={1}>
                      {formatBytes(z.totalBytes)}
                    </Text>
                  </VStack>
                  <Spacer />
                  <VStack alignment="trailing" spacing={1}>
                    <Text font={9.5} foregroundStyle={PX.textMuted}>威胁</Text>
                    <Text
                      font={11}
                      fontWeight="bold"
                      monospacedDigit
                      foregroundStyle={z.totalThreats > 0 ? PX.accentDanger : PX.accentSuccess}
                      lineLimit={1}
                    >
                      {formatCount(z.totalThreats)}
                    </Text>
                  </VStack>
                </HStack>
              </VStack>
            </PixelPanel>

            <PixelPanel
              variant="card"
              padding={{ top: 7, bottom: 9, leading: 9, trailing: 9 }}
              cornerRadiusSteps={3}
              depth={2}
              frame={{ width: rightW, height: bodyH }}
            >
              <VStack alignment="leading" spacing={5} frame={{ width: rightW - 18, height: bodyH - 16, alignment: "topLeading" }}>
                <HStack alignment="center" frame={{ width: rightW - 18 }}>
                  <Text font={11} fontWeight="heavy" foregroundStyle={PX.textMain} lineLimit={1}>
                    24h 流量脉冲
                  </Text>
                  <Spacer />
                  <Text font={10} fontWeight="bold" monospacedDigit foregroundStyle={PX.textSub} lineLimit={1}>
                    {`访客 ${formatCount(z.uniqueVisitors)}`}
                  </Text>
                </HStack>

                {z.hasPermission ? (
                  PixelSparkChart({
                    values: z.sparkRequests,
                    width: rightW - 18,
                    height: Math.max(36, bodyH - 42),
                    tone: "normal",
                  })
                ) : (
                  <VStack frame={{ width: rightW - 18, height: Math.max(36, bodyH - 42), alignment: "center" }}>
                    <Text font={11} foregroundStyle={PX.accentWarning} lineLimit={2}>
                      {z.errorMessage || "缺少分析权限"}
                    </Text>
                  </VStack>
                )}
              </VStack>
            </PixelPanel>
          </HStack>
        </Link>
      </VStack>
    </PixelHandheldBackdrop>
  )
}

function renderLargeZone(props: {
  zone: ZoneSnapshot | null | undefined
  snapshot: WidgetSnapshot | null
  mode: WidgetViewMode
  modeLocked: boolean
  canSwitchZone: boolean
  rawParameter?: string
  size: { width: number; height: number }
}): VirtualNode {
  const z = props.zone
  if (!z) {
    return renderZoneEmpty({ ...props, message: props.snapshot?.zoneError })
  }
  const dest = zoneRoute(z)
  const padX = 12
  const padY = 10
  const gap = 8
  const contentW = props.size.width - padX * 2
  const footerH = 14
  const bodyH = props.size.height - padY * 2 - HEAD_CONTROL_H - footerH - gap * 2
  const heroH = snapPixel(bodyH * 0.30)
  const chartH = snapPixel(bodyH * 0.44)
  const cacheH = Math.max(54, bodyH - heroH - chartH - gap * 2)
  const hitPct = `${(z.cacheHitRatio * 100).toFixed(1)}%`

  return (
    <PixelHandheldBackdrop cell={2} showAtmosphere>
      <VStack
        alignment="leading"
        spacing={gap}
        padding={{ top: padY, bottom: padY, leading: padX, trailing: padX }}
        frame={{ width: props.size.width, height: props.size.height, alignment: "topLeading" }}
      >
        {pixelHeader({
          title: z.zoneName,
          mode: props.mode,
          modeLocked: props.modeLocked,
          route: dest.route,
          routeExtra: dest.extra,
          contentWidth: contentW,
          rawParameter: props.rawParameter,
          hasError: !z.hasPermission,
          showZoneSwitch: props.canSwitchZone,
        })}

        <Link url={scriptRouteUrl(dest.route, dest.extra)} buttonStyle="plain">
          <VStack spacing={gap} frame={{ width: contentW, height: bodyH }}>
            <PixelPanel
              variant="hero"
              padding={{ top: 7, bottom: 9, leading: 10, trailing: 10 }}
              cornerRadiusSteps={3}
              depth={2}
              frame={{ width: contentW, height: heroH }}
            >
              <VStack alignment="leading" spacing={4} frame={{ width: contentW - 20, height: heroH - 16, alignment: "topLeading" }}>
                <HStack alignment="center" frame={{ width: contentW - 20 }}>
                  <Text font={11.5} fontWeight="heavy" foregroundStyle={PX.textSub}>24h 边缘总请求</Text>
                  <Spacer />
                  {PixelPill({ text: `命中 ${hitPct}`, tone: "success", width: 70, height: 16 })}
                </HStack>
                <HStack alignment="firstTextBaseline" spacing={6} frame={{ width: contentW - 20 }}>
                  <Text font={24} fontWeight="heavy" monospacedDigit foregroundStyle={PX.textMain} lineLimit={1}>
                    {z.hasPermission ? formatCount(z.totalRequests) : "未授权"}
                  </Text>
                  <Spacer />
                  <Text font={10.5} fontWeight="bold" monospacedDigit foregroundStyle={PX.textSub}>
                    {`带宽 ${formatBytes(z.totalBytes)} · 威胁 ${formatCount(z.totalThreats)}`}
                  </Text>
                </HStack>
              </VStack>
            </PixelPanel>

            <PixelPanel
              variant="card"
              padding={{ top: 7, bottom: 9, leading: 10, trailing: 10 }}
              cornerRadiusSteps={3}
              depth={2}
              frame={{ width: contentW, height: chartH }}
            >
              <VStack alignment="leading" spacing={6} frame={{ width: contentW - 20, height: chartH - 16, alignment: "topLeading" }}>
                <HStack alignment="center" frame={{ width: contentW - 20 }}>
                  <Text font={11.5} fontWeight="heavy" foregroundStyle={PX.textMain}>24 小时请求分布</Text>
                  <Spacer />
                  <Text font={10.5} fontWeight="semibold" foregroundStyle={PX.textMuted}>
                    {`独立访客 ${formatCount(z.uniqueVisitors)}`}
                  </Text>
                </HStack>
                {z.hasPermission ? (
                  PixelSparkChart({
                    values: z.sparkRequests,
                    width: contentW - 20,
                    height: Math.max(54, chartH - 44),
                    tone: "normal",
                  })
                ) : (
                  <VStack frame={{ width: contentW - 20, height: Math.max(54, chartH - 44), alignment: "center" }}>
                    <Text font={11.5} foregroundStyle={PX.accentWarning}>
                      {z.errorMessage || "当前令牌缺少 Zone Analytics 读取权限"}
                    </Text>
                  </VStack>
                )}
              </VStack>
            </PixelPanel>

            <PixelPanel
              variant="sub"
              padding={{ top: 6, bottom: 8, leading: 10, trailing: 10 }}
              cornerRadiusSteps={3}
              depth={2}
              frame={{ width: contentW, height: cacheH }}
            >
              <VStack alignment="leading" spacing={5} frame={{ width: contentW - 20, height: cacheH - 14, alignment: "center" }}>
                <HStack alignment="center" frame={{ width: contentW - 20 }}>
                  <Text font={11} fontWeight="bold" foregroundStyle={PX.textMain}>CDN 缓存命中占比</Text>
                  <Spacer />
                  <Text font={10.5} fontWeight="bold" monospacedDigit foregroundStyle={PX.accentSuccess}>
                    {`${formatCount(z.cachedRequests)} / ${formatCount(z.totalRequests)}`}
                  </Text>
                </HStack>
                {PixelProgressBar({ ratio: z.cacheHitRatio, tone: "success", width: contentW - 20, height: 8, segmented: true })}
              </VStack>
            </PixelPanel>
          </VStack>
        </Link>

        {pixelFooter({
          fetchedAt: props.snapshot?.fetchedAt,
          hint: props.canSwitchZone ? "右上角换域名 · 点击进入分析" : "点击卡片查看流量分析",
          width: contentW,
        })}
      </VStack>
    </PixelHandheldBackdrop>
  )
}

export function ZoneWidgetView(props: {
  family: string
  snapshot: WidgetSnapshot | null
  mode: WidgetViewMode
  modeLocked: boolean
  zoneLocked: boolean
  rawParameter?: string
  displaySize?: { width: number; height: number }
}): VirtualNode {
  const zone = props.snapshot?.zone
  const canSwitchZone = !props.zoneLocked && (props.snapshot?.knownZones?.length ?? 0) > 1
  const size = resolveWidgetSize(props.displaySize ?? Widget.displaySize, props.family)

  if (props.family === "systemSmall") {
    return renderSmallZone({ ...props, zone, canSwitchZone, size })
  }
  if (props.family === "systemMedium") {
    return renderMediumZone({ ...props, zone, canSwitchZone, size })
  }
  return renderLargeZone({ ...props, zone, canSwitchZone, size })
}
