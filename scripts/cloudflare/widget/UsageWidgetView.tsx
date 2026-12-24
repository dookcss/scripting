import {
  HStack, Link, Spacer, Text, VStack, Widget,
  type VirtualNode,
} from "scripting"
import type { UsageSummary } from "../API"
import { formatUsedLimit, progressRatio } from "../core/usageLimits"
import {
  HEAD_CONTROL_H, pixelFooter, pixelHeader, resolveWidgetSize, scriptRouteUrl,
} from "./pixelChrome"
import {
  PixelBadgeIcon, PixelHandheldBackdrop, PixelPanel, PixelPill, PixelProgressBar,
  PixelSpacerLine,
} from "./pixelPrimitives"
import { PX, snapPixel, type PixelTone } from "./pixelTokens"
import { buildPixelQuotaModels, formatQuotaPercent, type PixelQuotaModel } from "./pixelUsageModel"
import type { WidgetSnapshot, WidgetViewMode } from "./types"

function renderHeroQuotaCard(props: {
  model: PixelQuotaModel
  width: number
  height: number
}): VirtualNode {
  const { model, width, height } = props
  const depth = 2
  const padX = 9
  const padTop = 7
  const padBottom = 7 + depth
  const innerW = Math.max(40, width - padX * 2)
  const innerH = Math.max(40, height - padTop - padBottom)
  const pillW = 38
  const titleW = Math.max(24, innerW - 20 - pillW - 8)

  return (
    <Link
      url={scriptRouteUrl(model.route)}
      buttonStyle="plain"
      accessibilityLabel={model.title}
      accessibilityValue={model.accessibilityValue}
    >
      <PixelPanel
        variant="hero"
        padding={{ top: padTop, bottom: padBottom, leading: padX, trailing: padX }}
        cornerRadiusSteps={3}
        depth={depth}
        frame={{ width, height }}
      >
        <VStack
          alignment="leading"
          spacing={4}
          frame={{ width: innerW, height: innerH, alignment: "topLeading" }}
        >
          <HStack spacing={4} alignment="center" frame={{ width: innerW, height: 20 }}>
            <PixelBadgeIcon kind={model.kind} unit={1.25} />
            <Text
              font={12.5}
              fontWeight="heavy"
              foregroundStyle={PX.textMain}
              lineLimit={1}
              minScaleFactor={0.8}
              frame={{ width: titleW, alignment: "leading" }}
            >
              {model.title}
            </Text>
            {PixelPill({ text: model.percentText, tone: model.tone, width: pillW, height: 15 })}
          </HStack>

          {PixelSpacerLine({ width: innerW })}

          <VStack alignment="leading" spacing={2} frame={{ width: innerW, alignment: "leading" }}>
            <Text
              font={24}
              fontWeight="heavy"
              monospacedDigit
              foregroundStyle={model.hasError ? PX.accentDanger : PX.textMain}
              lineLimit={1}
              minScaleFactor={0.7}
            >
              {model.usedText}
            </Text>
            <HStack spacing={4} alignment="center" frame={{ width: innerW }}>
              <Text font={10} fontWeight="semibold" foregroundStyle={PX.textSub} lineLimit={1} minScaleFactor={0.8}>
                {model.limitText ? `/ ${model.limitText}` : "今日请求"}
              </Text>
              <Spacer />
              <Text font={10} fontWeight="bold" foregroundStyle={PX.textMuted} lineLimit={1}>
                {model.extraText}
              </Text>
            </HStack>
          </VStack>

          <Spacer />
          {PixelProgressBar({ ratio: model.ratio, tone: model.tone, width: innerW, height: 8, segmented: true })}
        </VStack>
      </PixelPanel>
    </Link>
  )
}

function renderCompactRightRow(props: {
  model: PixelQuotaModel
  width: number
  height: number
  showExtra?: boolean
}): VirtualNode {
  const { model, width, height } = props
  const depth = 1
  const padX = 7
  const padTop = 4
  const padBottom = 4 + depth
  const innerW = Math.max(40, width - padX * 2)
  const innerH = Math.max(18, height - padTop - padBottom)
  const pillW = 34
  const shortVal = model.hasError
    ? model.usedText
    : model.limitText
      ? (props.showExtra ? `${model.usedText} / ${model.limitText}` : `${model.usedText}/${model.limitText}`.replace(/ MB/g, "MB").replace(/ GB/g, "GB"))
      : model.usedText
  const compactTitleW = 33
  const compactValW = Math.max(40, innerW - 16 - compactTitleW - pillW - 6)

  return (
    <Link
      url={scriptRouteUrl(model.route)}
      buttonStyle="plain"
      accessibilityLabel={model.title}
      accessibilityValue={model.accessibilityValue}
    >
      <PixelPanel
        variant="card"
        padding={{ top: padTop, bottom: padBottom, leading: padX, trailing: padX }}
        cornerRadiusSteps={2}
        depth={depth}
        frame={{ width, height }}
      >
        <VStack
          alignment="leading"
          spacing={3}
          frame={{ width: innerW, height: innerH, alignment: "center" }}
        >
          {props.showExtra ? (
            <HStack spacing={4} alignment="center" frame={{ width: innerW, height: 16 }}>
              <PixelBadgeIcon kind={model.kind} unit={1} />
              <Text font={11} fontWeight="heavy" foregroundStyle={PX.textMain} lineLimit={1} layoutPriority={1}>
                {model.title}
              </Text>
              <Text font={10} foregroundStyle={PX.textMuted} lineLimit={1}>
                {model.extraText}
              </Text>
              <Spacer />
              <Text
                font={10.5}
                fontWeight="bold"
                monospacedDigit
                foregroundStyle={model.hasError ? PX.accentDanger : PX.textSub}
                lineLimit={1}
                minScaleFactor={0.75}
              >
                {shortVal}
              </Text>
              {PixelPill({ text: model.percentText, tone: model.tone, width: pillW, height: 14 })}
            </HStack>
          ) : (
            <HStack spacing={2} alignment="center" frame={{ width: innerW, height: 16 }}>
              <PixelBadgeIcon kind={model.kind} unit={1} />
              <Text
                font={11}
                fontWeight="heavy"
                foregroundStyle={PX.textMain}
                lineLimit={1}
                frame={{ width: compactTitleW, alignment: "leading" }}
              >
                {model.shortTitle}
              </Text>
              <Text
                font={10}
                fontWeight="bold"
                monospacedDigit
                foregroundStyle={model.hasError ? PX.accentDanger : PX.textSub}
                lineLimit={1}
                minScaleFactor={0.85}
                frame={{ width: compactValW, alignment: "trailing" }}
              >
                {shortVal}
              </Text>
              {PixelPill({ text: model.percentText, tone: model.tone, width: pillW, height: 14 })}
            </HStack>
          )}
          {PixelProgressBar({ ratio: model.ratio, tone: model.tone, width: innerW, height: 6 })}
        </VStack>
      </PixelPanel>
    </Link>
  )
}

function renderSmallUsage(props: {
  usage: UsageSummary | null | undefined
  snapshot: WidgetSnapshot | null
  mode: WidgetViewMode
  modeLocked: boolean
  rawParameter?: string
  size: { width: number; height: number }
}): VirtualNode {
  const padX = 10
  const padY = 9
  const gap = 6
  const contentW = props.size.width - padX * 2
  const bodyH = props.size.height - padY * 2 - 22 - gap
  const heroH = snapPixel(bodyH * 0.60)
  const subH = Math.max(38, bodyH - heroH - gap)
  const models = buildPixelQuotaModels(props.usage, props.snapshot?.usageError)
  const workers = models[0]!
  const kv = models[1]!
  const r2 = models[3]!

  const heroInnerW = contentW - 16
  const heroInnerH = heroH - 12

  const subInnerW = contentW - 14
  const subInnerH = subH - 10

  return (
    <PixelHandheldBackdrop cell={2} showAtmosphere>
      <VStack
        alignment="leading"
        spacing={gap}
        padding={{ top: padY, bottom: padY, leading: padX, trailing: padX }}
        frame={{ width: props.size.width, height: props.size.height, alignment: "topLeading" }}
      >
        {pixelHeader({
          title: "额度",
          mode: props.mode,
          modeLocked: props.modeLocked,
          route: "usage:workers",
          contentWidth: contentW,
          rawParameter: props.rawParameter,
          hasError: !!props.snapshot?.usageError,
          compact: true,
        })}

        <Link url={scriptRouteUrl(workers.route)} buttonStyle="plain">
          <PixelPanel
            variant="hero"
            padding={{ top: 6, bottom: 10, leading: 8, trailing: 8 }}
            cornerRadiusSteps={3}
            depth={2}
            frame={{ width: contentW, height: heroH }}
          >
            <VStack alignment="leading" spacing={3} frame={{ width: heroInnerW, height: heroInnerH - 4, alignment: "topLeading" }}>
              <HStack spacing={4} alignment="center" frame={{ width: heroInnerW, height: 16 }}>
                <PixelBadgeIcon kind={workers.kind} unit={1} />
                <Text
                  font={11.5}
                  fontWeight="heavy"
                  foregroundStyle={PX.textMain}
                  lineLimit={1}
                  frame={{ width: heroInnerW - 16 - 34 - 8, alignment: "leading" }}
                >
                  {workers.title}
                </Text>
                {PixelPill({ text: workers.percentText, tone: workers.tone, width: 34, height: 14 })}
              </HStack>

              <HStack spacing={4} alignment="firstTextBaseline" frame={{ width: heroInnerW, alignment: "leading" }}>
                <Text
                  font={20}
                  fontWeight="heavy"
                  monospacedDigit
                  foregroundStyle={workers.hasError ? PX.accentDanger : PX.textMain}
                  lineLimit={1}
                  minScaleFactor={0.75}
                >
                  {workers.usedText}
                </Text>
                <Text font={10} fontWeight="semibold" foregroundStyle={PX.textSub} lineLimit={1}>
                  {workers.limitText ? `/ ${workers.limitText}` : ""}
                </Text>
              </HStack>

              {PixelProgressBar({ ratio: workers.ratio, tone: workers.tone, width: heroInnerW, height: 7, segmented: true })}
            </VStack>
          </PixelPanel>
        </Link>

        <Link url={scriptRouteUrl("usage:kv")} buttonStyle="plain">
          <PixelPanel
            variant="card"
            padding={{ top: 5, bottom: 7, leading: 7, trailing: 7 }}
            cornerRadiusSteps={2}
            depth={2}
            frame={{ width: contentW, height: subH }}
          >
            <VStack alignment="leading" spacing={3} frame={{ width: subInnerW, height: subInnerH - 2, alignment: "center" }}>
              {[kv, r2].map(item => (
                <HStack key={item.kind} spacing={3} alignment="center" frame={{ width: subInnerW, height: 15 }}>
                  <PixelBadgeIcon kind={item.kind} unit={snapPixel(0.88)} />
                  <Text
                    font={10.5}
                    fontWeight="heavy"
                    foregroundStyle={PX.textMain}
                    lineLimit={1}
                    frame={{ width: 30, alignment: "leading" }}
                  >
                    {item.shortTitle}
                  </Text>
                  <Text
                    font={10.5}
                    fontWeight="bold"
                    monospacedDigit
                    foregroundStyle={item.hasError ? PX.accentDanger : PX.textSub}
                    lineLimit={1}
                    minScaleFactor={0.78}
                    frame={{ width: subInnerW - 14 - 30 - 28 - 9, alignment: "trailing" }}
                  >
                    {item.usedText}
                  </Text>
                  {PixelPill({ text: item.percentText, tone: item.tone, width: 28, height: 13 })}
                </HStack>
              ))}
            </VStack>
          </PixelPanel>
        </Link>
      </VStack>
    </PixelHandheldBackdrop>
  )
}

function renderMediumUsage(props: {
  usage: UsageSummary | null | undefined
  snapshot: WidgetSnapshot | null
  mode: WidgetViewMode
  modeLocked: boolean
  rawParameter?: string
  size: { width: number; height: number }
}): VirtualNode {
  const padX = 11
  const padY = 8
  const gapHead = 6
  const gapCol = 7
  const gapRow = 5
  const contentW = props.size.width - padX * 2
  const bodyH = props.size.height - padY * 2 - HEAD_CONTROL_H - gapHead
  const leftW = snapPixel(contentW * 0.41)
  const rightW = contentW - leftW - gapCol
  const rightRowH = (bodyH - gapRow * 2) / 3
  const models = buildPixelQuotaModels(props.usage, props.snapshot?.usageError)
  const workers = models[0]!
  const secondary = models.slice(1)

  return (
    <PixelHandheldBackdrop cell={2} showAtmosphere>
      <VStack
        alignment="leading"
        spacing={gapHead}
        padding={{ top: padY, bottom: padY, leading: padX, trailing: padX }}
        frame={{ width: props.size.width, height: props.size.height, alignment: "topLeading" }}
      >
        {pixelHeader({
          title: "Cloudflare",
          mode: props.mode,
          modeLocked: props.modeLocked,
          route: "usage:workers",
          contentWidth: contentW,
          rawParameter: props.rawParameter,
          hasError: !!props.snapshot?.usageError,
        })}

        <HStack spacing={gapCol} alignment="top" frame={{ width: contentW, height: bodyH }}>
          {renderHeroQuotaCard({ model: workers, width: leftW, height: bodyH })}
          <VStack spacing={gapRow} frame={{ width: rightW, height: bodyH }}>
            {secondary.map(model => renderCompactRightRow({ model, width: rightW, height: rightRowH }))}
          </VStack>
        </HStack>
      </VStack>
    </PixelHandheldBackdrop>
  )
}

function renderLargeExtraBar(props: {
  label: string
  valueText: string
  used: number | null | undefined
  limit: number | null | undefined
  width: number
}): VirtualNode {
  const ratio = props.limit != null && props.limit > 0 && props.used != null
    ? progressRatio(props.used, props.limit)
    : null
  const tone: PixelTone = ratio == null ? "muted" : ratio >= 0.9 ? "danger" : ratio >= 0.75 ? "warning" : "normal"
  const pct = ratio != null ? formatQuotaPercent(ratio) : "—"

  return (
    <VStack alignment="leading" spacing={2} frame={{ width: props.width }}>
      <HStack spacing={4} alignment="center" frame={{ width: props.width }}>
        <Text font={10.5} fontWeight="bold" foregroundStyle={PX.textMain} lineLimit={1}>
          {props.label}
        </Text>
        <Spacer />
        <Text font={10.5} fontWeight="bold" monospacedDigit foregroundStyle={PX.textSub} lineLimit={1}>
          {props.valueText}
        </Text>
        {PixelPill({ text: pct, tone, width: 34, height: 14 })}
      </HStack>
      {PixelProgressBar({ ratio, tone, width: props.width, height: 6 })}
    </VStack>
  )
}

function renderLargeUsage(props: {
  usage: UsageSummary | null | undefined
  snapshot: WidgetSnapshot | null
  mode: WidgetViewMode
  modeLocked: boolean
  rawParameter?: string
  size: { width: number; height: number }
}): VirtualNode {
  const padX = 12
  const padY = 10
  const gap = 7
  const contentW = props.size.width - padX * 2
  const footerH = 14
  const bodyH = props.size.height - padY * 2 - HEAD_CONTROL_H - footerH - gap * 2
  const heroH = 74
  const rowGap = 5
  const rowH = 36
  const stackH = rowH * 3 + rowGap * 2
  const extraH = Math.max(76, bodyH - heroH - stackH - gap * 2)

  const models = buildPixelQuotaModels(props.usage, props.snapshot?.usageError)
  const workers = models[0]!
  const others = models.slice(1)
  const u = props.usage

  const heroInnerW = contentW - 20
  const heroInnerH = heroH - 16
  const extraInnerW = contentW - 20
  const extraInnerH = extraH - 16

  return (
    <PixelHandheldBackdrop cell={2} showAtmosphere>
      <VStack
        alignment="leading"
        spacing={gap}
        padding={{ top: padY, bottom: padY, leading: padX, trailing: padX }}
        frame={{ width: props.size.width, height: props.size.height, alignment: "topLeading" }}
      >
        {pixelHeader({
          title: "Cloudflare",
          mode: props.mode,
          modeLocked: props.modeLocked,
          route: "usage:workers",
          contentWidth: contentW,
          rawParameter: props.rawParameter,
          hasError: !!props.snapshot?.usageError,
        })}

        <Link url={scriptRouteUrl(workers.route)} buttonStyle="plain">
          <PixelPanel
            variant="hero"
            padding={{ top: 7, bottom: 9, leading: 10, trailing: 10 }}
            cornerRadiusSteps={3}
            depth={2}
            frame={{ width: contentW, height: heroH }}
          >
            <VStack alignment="leading" spacing={5} frame={{ width: heroInnerW, height: heroInnerH, alignment: "center" }}>
              <HStack spacing={6} alignment="center" frame={{ width: heroInnerW, height: 20 }}>
                <PixelBadgeIcon kind={workers.kind} unit={1.25} />
                <Text font={13} fontWeight="heavy" foregroundStyle={PX.textMain} lineLimit={1}>
                  {workers.title}
                </Text>
                <Spacer />
                <Text font={10.5} fontWeight="bold" foregroundStyle={PX.textMuted} lineLimit={1}>
                  {workers.extraText}
                </Text>
                {PixelPill({ text: workers.percentText, tone: workers.tone, width: 40, height: 16 })}
              </HStack>

              <HStack spacing={6} alignment="firstTextBaseline" frame={{ width: heroInnerW }}>
                <Text
                  font={22}
                  fontWeight="heavy"
                  monospacedDigit
                  foregroundStyle={workers.hasError ? PX.accentDanger : PX.textMain}
                  lineLimit={1}
                >
                  {workers.usedText}
                </Text>
                <Text font={11} fontWeight="semibold" foregroundStyle={PX.textSub} lineLimit={1}>
                  {workers.limitText ? `/ ${workers.limitText}` : ""}
                </Text>
                <Spacer />
                <Text font={10} foregroundStyle={PX.textMuted} lineLimit={1}>
                  今日 UTC 请求
                </Text>
              </HStack>

              {PixelProgressBar({ ratio: workers.ratio, tone: workers.tone, width: heroInnerW, height: 8, segmented: true })}
            </VStack>
          </PixelPanel>
        </Link>

        <VStack spacing={rowGap} frame={{ width: contentW, height: stackH }}>
          {others.map(model => renderCompactRightRow({ model, width: contentW, height: rowH, showExtra: true }))}
        </VStack>

        <PixelPanel
          variant="sub"
          padding={{ top: 7, bottom: 9, leading: 10, trailing: 10 }}
          cornerRadiusSteps={3}
          depth={2}
          frame={{ width: contentW, height: extraH }}
        >
          <VStack alignment="leading" spacing={6} frame={{ width: extraInnerW, height: extraInnerH, alignment: "center" }}>
            <HStack alignment="center" frame={{ width: extraInnerW }}>
              <Text font={11.5} fontWeight="heavy" foregroundStyle={PX.textMain}>
                关键写入与存储余量
              </Text>
              <Spacer />
              <Text font={10} fontWeight="semibold" foregroundStyle={PX.textMuted}>
                {u?.day ? `UTC ${u.day}` : "UTC 日期"}
              </Text>
            </HStack>
            {renderLargeExtraBar({
              label: "KV 写入",
              valueText: u ? formatUsedLimit(u.kvWrites.used, u.kvWrites.limit) : "—",
              used: u?.kvWrites.used,
              limit: u?.kvWrites.limit,
              width: extraInnerW,
            })}
            {renderLargeExtraBar({
              label: "R2 A 类操作",
              valueText: u ? formatUsedLimit(u.r2ClassA.used, u.r2ClassA.limit) : "—",
              used: u?.r2ClassA.used,
              limit: u?.r2ClassA.limit,
              width: extraInnerW,
            })}
          </VStack>
        </PixelPanel>

        {pixelFooter({
          fetchedAt: props.snapshot?.fetchedAt,
          hint: props.snapshot?.zoneName ? `域名 · ${props.snapshot.zoneName}` : "轻点卡片查看详情",
          width: contentW,
        })}
      </VStack>
    </PixelHandheldBackdrop>
  )
}

export function UsageWidgetView(props: {
  family: string
  snapshot: WidgetSnapshot | null
  mode: WidgetViewMode
  modeLocked: boolean
  rawParameter?: string
  displaySize?: { width: number; height: number }
}): VirtualNode {
  const usage = props.snapshot?.usage
  const size = resolveWidgetSize(props.displaySize ?? Widget.displaySize, props.family)
  if (props.family === "systemSmall") {
    return renderSmallUsage({ ...props, usage, size })
  }
  if (props.family === "systemMedium") {
    return renderMediumUsage({ ...props, usage, size })
  }
  return renderLargeUsage({ ...props, usage, size })
}
