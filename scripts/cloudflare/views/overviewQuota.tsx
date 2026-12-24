import {
  Button, HStack, Image, ProgressView, Spacer, Text, VStack,
  type VirtualNode,
} from "scripting"
import type { UsageMetric, UsageSummary } from "../API"
import { formatBytes, formatCount, formatMs, progressColor, progressRatio } from "../core/usageLimits"
import {
  BRAND, DANGER, HUE_SKY, INFO, SKELETON_FILL_SOFT, SUCCESS, TEXT_SECONDARY, TEXT_TERTIARY, WARNING,
} from "../core/theme"
import { GlassPanel, GlassPill, glassSectionHeader } from "./glass"
import { glassTwoColumnGrid } from "./glassCanvas"
import { hapticSelect } from "./haptics"

export type UsageDetailKind = "workers" | "kv" | "d1" | "r2"

interface QuotaCardSpec {
  kind: UsageDetailKind
  systemName: string
  color: any
  title: string
  metric: UsageMetric
  unit: "count" | "bytes"
  footnote: string
}

function quotaCards(summary: UsageSummary): QuotaCardSpec[] {
  return [
    {
      kind: "workers",
      systemName: "bolt.fill",
      color: BRAND,
      title: "Workers",
      metric: summary.workersRequests,
      unit: "count",
      footnote: summary.workersCpuMs.used != null
        ? `CPU ${formatMs(summary.workersCpuMs.used)}`
        : "今日请求次数",
    },
    {
      kind: "r2",
      systemName: "externaldrive.fill",
      color: HUE_SKY,
      title: "R2 存储",
      metric: summary.r2Storage,
      unit: "bytes",
      footnote: "对象占用 · 含 A/B 类",
    },
    {
      kind: "d1",
      systemName: "cylinder.split.1x2",
      color: SUCCESS,
      title: "D1 数据库",
      metric: summary.d1RowsRead,
      unit: "count",
      footnote: summary.d1RowsWritten.used != null
        ? `写 ${formatCount(summary.d1RowsWritten.used)} 行`
        : "今日行读取",
    },
    {
      kind: "kv",
      systemName: "key.fill",
      color: INFO,
      title: "KV 存储",
      metric: summary.kvWrites,
      unit: "count",
      footnote: summary.kvReads.used != null
        ? `读 ${formatCount(summary.kvReads.used)} 次`
        : "今日写入次数",
    },
  ]
}

function fmt(metric: UsageMetric, unit: "count" | "bytes"): string {
  if (metric.error) return "—"
  if (metric.used == null) return "0"
  return unit === "bytes" ? formatBytes(metric.used) : formatCount(metric.used)
}

function limitText(metric: UsageMetric, unit: "count" | "bytes"): string {
  if (metric.limit == null) return ""
  return unit === "bytes" ? formatBytes(metric.limit) : formatCount(metric.limit)
}

function quotaGlassCard(spec: QuotaCardSpec, onTap: () => void): VirtualNode {
  const ratio = progressRatio(spec.metric.used, spec.metric.limit)
  const percent = spec.metric.limit != null ? Math.round(ratio * 100) : null
  const isError = !!spec.metric.error
  const badgeColor = isError
    ? DANGER
    : percent == null
    ? TEXT_SECONDARY
    : percent >= 90
    ? DANGER
    : percent >= 75
    ? WARNING
    : SUCCESS
  const limit = limitText(spec.metric, spec.unit)

  return (
    <GlassPanel
      key={spec.kind}
      cornerRadius={20}
      contentInset={12}
      spacing={5}
      onTap={onTap}
    >
      <VStack
        alignment="leading"
        spacing={5}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
      >
        <HStack spacing={6} alignment="center">
          <Image systemName={spec.systemName} font={12} foregroundStyle={spec.color} />
          <Text font={12} fontWeight="bold" lineLimit={1}>{spec.title}</Text>
          <Spacer />
          {percent != null && !isError ? (
            <Text font={10} fontWeight="bold" foregroundStyle={badgeColor as any}>{percent}%</Text>
          ) : isError ? (
            <Text font={10} fontWeight="bold" foregroundStyle={DANGER as any}>异常</Text>
          ) : null}
        </HStack>

        <HStack spacing={3} alignment="firstTextBaseline">
          <Text
            font={20}
            fontWeight="bold"
            fontDesign="rounded"
            monospacedDigit
            contentTransition="numericText"
            lineLimit={1}
            minScaleFactor={0.7}
            {...(isError ? { foregroundStyle: DANGER as any } : {})}
          >
            {fmt(spec.metric, spec.unit)}
          </Text>
          {limit && !isError ? (
            <Text font={10} foregroundStyle={TEXT_SECONDARY} lineLimit={1}>/ {limit}</Text>
          ) : null}
        </HStack>

        {spec.metric.limit != null && !isError ? (
          <ProgressView
            value={ratio}
            total={1}
            progressViewStyle="linear"
            tint={progressColor(ratio)}
          />
        ) : null}

        <Text font={10} foregroundStyle={TEXT_TERTIARY} lineLimit={1}>{spec.footnote}</Text>
      </VStack>
    </GlassPanel>
  )
}

function skeletonCard(index: number): VirtualNode {
  const fill = SKELETON_FILL_SOFT
  return (
    <GlassPanel key={index} cornerRadius={20} contentInset={12} spacing={9}>
      <HStack spacing={7} alignment="center">
        <HStack frame={{ width: 16, height: 16 }} background={{ style: fill as any, shape: "circle" }} />
        <HStack frame={{ width: 58, height: 12 }} background={{ style: fill as any, shape: { type: "rect", cornerRadius: 4 } }} />
        <Spacer />
      </HStack>
      <HStack frame={{ width: 86, height: 22 }} background={{ style: fill as any, shape: { type: "rect", cornerRadius: 5 } }} />
      <HStack frame={{ maxWidth: "infinity", minHeight: 4, maxHeight: 4 }} background={{ style: fill as any, shape: { type: "rect", cornerRadius: 2 } }} />
    </GlassPanel>
  )
}

export function overviewQuotaGrid(props: {
  summary: UsageSummary | null
  loading: boolean
  error: string
  onRetry: () => void
  onSelectDetail: (kind: UsageDetailKind) => void
}): VirtualNode {
  const { summary, loading, error } = props

  return (
    <VStack spacing={6} frame={{ maxWidth: "infinity" }}>
      {glassSectionHeader({
        title: "免费额度监控",
        subtitle: summary ? `UTC ${summary.day}` : "今日",
        systemName: "gauge.with.dots.needle.33percent",
        color: BRAND,
      })}

      {loading && !summary ? (
        glassTwoColumnGrid(Array.from({ length: 4 }, (_, index) => skeletonCard(index)))
      ) : error && !summary ? (
        <GlassPanel cornerRadius={22} contentInset={16} spacing={10}>
          <HStack spacing={8} alignment="center">
            <Image systemName="exclamationmark.triangle.fill" font={14} foregroundStyle={WARNING} />
            <Text font={13} fontWeight="semibold">无法获取账户用量</Text>
            <Spacer />
            <Button title="重试" action={props.onRetry} />
          </HStack>
          <Text font={12} foregroundStyle={TEXT_SECONDARY} lineLimit={3}>{error}</Text>
        </GlassPanel>
      ) : summary ? (
        glassTwoColumnGrid(quotaCards(summary).map(spec =>
          quotaGlassCard(spec, () => {
            hapticSelect()
            props.onSelectDetail(spec.kind)
          }),
        ))
      ) : null}
    </VStack>
  )
}

export function usageDetailMetricCard(props: {
  systemName: string
  color: any
  title: string
  metric: UsageMetric
  kind?: "count" | "bytes" | "ms"
}): VirtualNode {
  const kind = props.kind ?? "count"
  const ratio = progressRatio(props.metric.used, props.metric.limit)
  const percent = props.metric.limit != null ? Math.round(ratio * 100) : null
  const isError = !!props.metric.error
  const main = isError
    ? "—"
    : kind === "bytes"
    ? formatBytes(props.metric.used)
    : kind === "ms"
    ? formatMs(props.metric.used)
    : formatCount(props.metric.used)

  return (
    <GlassPanel cornerRadius={20} contentInset={14} spacing={9}>
      <HStack spacing={9} alignment="center">
        <Image systemName={props.systemName} font={13} foregroundStyle={props.color} />
        <Text font={13} fontWeight="semibold" lineLimit={1}>{props.title}</Text>
        <Spacer />
        {percent != null && !isError ? (
          <GlassPill padding={{ top: 2, bottom: 2, leading: 7, trailing: 7 }}>
            <Text font={10} fontWeight="bold" foregroundStyle={progressColor(ratio)}>{percent}%</Text>
          </GlassPill>
        ) : null}
      </HStack>

      <HStack alignment="firstTextBaseline" spacing={5}>
        <Text
          font={23}
          fontWeight="bold"
          fontDesign="rounded"
          monospacedDigit
          contentTransition="numericText"
          lineLimit={1}
          minScaleFactor={0.72}
          {...(isError ? { foregroundStyle: DANGER as any } : {})}
        >
          {main}
        </Text>
        {!isError && props.metric.limit != null ? (
          <Text font={11} foregroundStyle={TEXT_SECONDARY} lineLimit={1}>
            / {kind === "bytes" ? formatBytes(props.metric.limit) : kind === "ms" ? formatMs(props.metric.limit) : formatCount(props.metric.limit)}
          </Text>
        ) : null}
      </HStack>

      {props.metric.limit != null && !isError ? (
        <ProgressView value={ratio} total={1} progressViewStyle="linear" tint={progressColor(ratio)} />
      ) : null}

      {isError ? (
        <Text font={11} foregroundStyle={TEXT_SECONDARY} lineLimit={2}>
          {String(props.metric.error).slice(0, 80)}
        </Text>
      ) : null}
    </GlassPanel>
  )
}
