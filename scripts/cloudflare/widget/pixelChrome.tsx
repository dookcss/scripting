import {
  Button, DateLabel, HStack, Link, Script, Spacer, Text, VStack,
  type VirtualNode,
} from "scripting"
import { CycleWidgetModeIntent, CycleWidgetZoneIntent, RefreshWidgetIntent } from "../app_intents"
import { widgetModeLabel } from "./params"
import {
  CLOUD_SPRITE_PALETTE, CLOUD_SPRITE_ROWS, GLOBE_SPRITE_PALETTE, GLOBE_SPRITE_ROWS,
  GLYPH_ARROW_RIGHT, GLYPH_CLOCK, GLYPH_CYCLE, GLYPH_REFRESH, GLYPH_REFRESH_WARN,
  GLYPH_SWAP, INFRA_SPRITE_PALETTE, INFRA_SPRITE_ROWS,
} from "./pixelGlyphs"
import {
  PixelHandheldBackdrop, PixelKeyButton, PixelPanel, PixelPill, PixelSprite,
} from "./pixelPrimitives"
import { PX, snapPixel, SPRITE_UNIT } from "./pixelTokens"
import type { WidgetViewMode } from "./types"

export const HEAD_CONTROL_H = 24
export const MODE_PILL_W = 58
export const SWAP_PILL_W = 60
export const SMALL_BTN_SIZE = 22

export function scriptRouteUrl(route: string, extra?: Record<string, string>): string {
  return Script.createRunURLScheme(Script.name || "Cloudflare", {
    route,
    ...(extra ?? {}),
  })
}

export function widgetSizeFallback(family: string): { width: number; height: number } {
  if (family === "systemSmall") return { width: 158, height: 158 }
  if (family === "systemLarge") return { width: 338, height: 354 }
  return { width: 338, height: 158 }
}

export function resolveWidgetSize(
  displaySize: { width: number; height: number } | undefined,
  family: string,
): { width: number; height: number } {
  if (displaySize && Number.isFinite(displaySize.width) && displaySize.width > 0 && Number.isFinite(displaySize.height) && displaySize.height > 0) {
    return { width: displaySize.width, height: displaySize.height }
  }
  return widgetSizeFallback(family)
}

function brandMarkForMode(mode: WidgetViewMode, compact: boolean): { node: VirtualNode; width: number } {
  const unit = compact ? snapPixel(1.1) : SPRITE_UNIT
  if (mode === "zone") {
    return {
      node: PixelSprite({ rows: GLOBE_SPRITE_ROWS, palette: GLOBE_SPRITE_PALETTE, unit }),
      width: snapPixel(14 * unit),
    }
  }
  if (mode === "infra") {
    return {
      node: PixelSprite({ rows: INFRA_SPRITE_ROWS, palette: INFRA_SPRITE_PALETTE, unit }),
      width: snapPixel(14 * unit),
    }
  }
  return {
    node: PixelSprite({ rows: CLOUD_SPRITE_ROWS, palette: CLOUD_SPRITE_PALETTE, unit }),
    width: snapPixel(18 * unit),
  }
}

export function pixelModeCycleButton(props: {
  mode: WidgetViewMode
  compact?: boolean
}): VirtualNode {
  if (props.compact) {
    return (
      <Button intent={CycleWidgetModeIntent(undefined)} buttonStyle="plain" accessibilityLabel={`当前模式：${widgetModeLabel(props.mode)}，轻点切换`}>
        <PixelKeyButton width={SMALL_BTN_SIZE} height={22} depth={2}>
          {PixelSprite({
            rows: GLYPH_CYCLE,
            palette: { "#": PX.textMain },
            unit: 1,
          })}
        </PixelKeyButton>
      </Button>
    )
  }

  return (
    <Button intent={CycleWidgetModeIntent(undefined)} buttonStyle="plain" accessibilityLabel="切换展示模式">
      <PixelKeyButton width={MODE_PILL_W} height={HEAD_CONTROL_H} depth={2} accent>
        <HStack spacing={4} alignment="center">
          {PixelSprite({
            rows: GLYPH_CYCLE,
            palette: { "#": PX.accentBrand },
            unit: 1,
          })}
          <Text font={10.5} fontWeight="heavy" foregroundStyle={PX.textMain} lineLimit={1}>
            {widgetModeLabel(props.mode)}
          </Text>
        </HStack>
      </PixelKeyButton>
    </Button>
  )
}

export function pixelZoneSwitchButton(props: { compact?: boolean }): VirtualNode {
  if (props.compact) {
    return (
      <Button intent={CycleWidgetZoneIntent(undefined)} buttonStyle="plain" accessibilityLabel="切换域名">
        <PixelKeyButton width={44} height={18} depth={1}>
          <HStack spacing={3} alignment="center">
            {PixelSprite({ rows: GLYPH_SWAP, palette: { "#": PX.accentInfo }, unit: snapPixel(0.9) })}
            <Text font={9.5} fontWeight="heavy" foregroundStyle={PX.textMain} lineLimit={1}>
              换域
            </Text>
          </HStack>
        </PixelKeyButton>
      </Button>
    )
  }

  return (
    <Button intent={CycleWidgetZoneIntent(undefined)} buttonStyle="plain" accessibilityLabel="切换域名">
      <PixelKeyButton width={SWAP_PILL_W} height={HEAD_CONTROL_H} depth={2}>
        <HStack spacing={3} alignment="center">
          {PixelSprite({ rows: GLYPH_SWAP, palette: { "#": PX.accentInfo }, unit: 1 })}
          <Text font={10.5} fontWeight="heavy" foregroundStyle={PX.textMain} lineLimit={1}>
            换域名
          </Text>
        </HStack>
      </PixelKeyButton>
    </Button>
  )
}

export function pixelRefreshButton(props: {
  rawParameter?: string
  hasError?: boolean
  compact?: boolean
}): VirtualNode {
  const hasError = !!props.hasError
  const w = props.compact ? SMALL_BTN_SIZE : HEAD_CONTROL_H
  const h = props.compact ? 22 : HEAD_CONTROL_H
  return (
    <Button
      intent={RefreshWidgetIntent(props.rawParameter)}
      buttonStyle="plain"
      accessibilityLabel={hasError ? "刷新异常，轻点重试" : "刷新数据"}
    >
      <PixelKeyButton width={w} height={h} depth={2}>
        {PixelSprite({
          rows: hasError ? GLYPH_REFRESH_WARN : GLYPH_REFRESH,
          palette: { "#": hasError ? PX.accentDanger : PX.textMain },
          unit: 1,
        })}
      </PixelKeyButton>
    </Button>
  )
}

export function pixelHeader(props: {
  title: string
  mode: WidgetViewMode
  modeLocked: boolean
  route: string
  routeExtra?: Record<string, string>
  contentWidth: number
  rawParameter?: string
  hasError?: boolean
  compact?: boolean
  showZoneSwitch?: boolean
}): VirtualNode {
  const compact = props.compact ?? false
  const brand = brandMarkForMode(props.mode, compact)
  const refreshW = compact ? SMALL_BTN_SIZE : HEAD_CONTROL_H
  const modeW = props.modeLocked ? 0 : (compact ? SMALL_BTN_SIZE + 4 : MODE_PILL_W + 5)
  const zoneW = props.showZoneSwitch && !compact ? SWAP_PILL_W + 5 : 0
  const controlsW = refreshW + modeW + zoneW
  const titleBoxW = Math.max(40, props.contentWidth - controlsW - 6)
  const textW = Math.max(24, titleBoxW - brand.width - 5)

  return (
    <HStack spacing={5} alignment="center" frame={{ width: props.contentWidth, height: compact ? 22 : HEAD_CONTROL_H }}>
      <Link url={scriptRouteUrl(props.route, props.routeExtra)} buttonStyle="plain">
        <HStack spacing={5} alignment="center" frame={{ width: titleBoxW, alignment: "leading" }}>
          {brand.node}
          <Text
            font={compact ? 11.5 : 13}
            fontWeight="heavy"
            foregroundStyle={PX.textMain}
            lineLimit={1}
            minScaleFactor={0.72}
            frame={{ width: textW, alignment: "leading" }}
          >
            {props.title}
          </Text>
        </HStack>
      </Link>
      {props.showZoneSwitch && !compact ? pixelZoneSwitchButton({}) : null}
      {!props.modeLocked ? pixelModeCycleButton({ mode: props.mode, compact }) : null}
      {pixelRefreshButton({ rawParameter: props.rawParameter, hasError: props.hasError, compact })}
    </HStack>
  )
}

export function pixelFooter(props: {
  fetchedAt?: number
  hint?: string
  width: number
}): VirtualNode {
  return (
    <HStack spacing={4} alignment="center" frame={{ width: props.width, height: 14 }}>
      {PixelSprite({ rows: GLYPH_CLOCK, palette: { "#": PX.textMuted }, unit: 1 })}
      {props.fetchedAt ? (
        <HStack spacing={2} alignment="center">
          <DateLabel
            date={new Date(props.fetchedAt)}
            style="relative"
            font={9.5}
            foregroundStyle={PX.textMuted}
          />
          <Text font={9.5} foregroundStyle={PX.textMuted}>更新</Text>
        </HStack>
      ) : (
        <Text font={9.5} foregroundStyle={PX.textMuted}>等待同步</Text>
      )}
      <Spacer />
      {props.hint ? (
        <Text font={9.5} foregroundStyle={PX.textMuted} lineLimit={1}>
          {props.hint}
        </Text>
      ) : null}
    </HStack>
  )
}

export function pixelUnconfiguredView(props: {
  compact?: boolean
  size: { width: number; height: number }
}): VirtualNode {
  const compact = props.compact ?? false
  const padX = compact ? 10 : 14
  const padY = compact ? 10 : 12
  const innerW = Math.max(80, props.size.width - padX * 2)
  const innerH = Math.max(80, props.size.height - padY * 2)

  return (
    <PixelHandheldBackdrop cell={2} showAtmosphere>
      <Link url={scriptRouteUrl("settings")} buttonStyle="plain">
        <VStack
          alignment="leading"
          spacing={8}
          padding={{ top: padY, bottom: padY, leading: padX, trailing: padX }}
          frame={{ width: props.size.width, height: props.size.height, alignment: "topLeading" }}
        >
          <HStack spacing={6} alignment="center" frame={{ width: innerW }}>
            {PixelSprite({ rows: CLOUD_SPRITE_ROWS, palette: CLOUD_SPRITE_PALETTE, unit: SPRITE_UNIT })}
            <Text font={compact ? 12 : 13.5} fontWeight="heavy" foregroundStyle={PX.textMain} lineLimit={1}>
              Cloudflare
            </Text>
            <Spacer />
            {PixelPill({ text: "未配置", tone: "accent", width: 44, height: 16 })}
          </HStack>

          <PixelPanel
            variant="hero"
            padding={compact ? 8 : 11}
            cornerRadiusSteps={3}
            depth={2}
            frame={{ width: innerW, height: Math.max(60, innerH - 30) }}
          >
            <VStack alignment="leading" spacing={6} frame={{ maxWidth: "infinity", maxHeight: "infinity", alignment: "topLeading" }}>
              <Text font={compact ? 12 : 14} fontWeight="heavy" foregroundStyle={PX.textMain} lineLimit={1}>
                插入 API 凭证卡带
              </Text>
              <Text font={compact ? 10 : 11} foregroundStyle={PX.textSub} lineLimit={compact ? 3 : 2}>
                轻点前往设置填写 API 令牌与账户 ID，即可同步免费额度与流量监控。
              </Text>
              <Spacer />
              <HStack spacing={4} alignment="center">
                <Text font={10.5} fontWeight="bold" foregroundStyle={PX.accentBrand}>
                  前往配置
                </Text>
                {PixelSprite({ rows: GLYPH_ARROW_RIGHT, palette: { "#": PX.accentBrand }, unit: 1.25 })}
              </HStack>
            </VStack>
          </PixelPanel>
        </VStack>
      </Link>
    </PixelHandheldBackdrop>
  )
}
