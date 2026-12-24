import {
  BarChart, Button, Chart, HStack, Image, List, ProgressView, Rectangle,
  RoundedRectangle, Section, Spacer, Text, VStack,
  useEffect, useState,
  type VirtualNode,
} from "scripting"
import { getUsageSummary, type UsageMetric, type UsageSummary } from "../API"
import { loadUsageCache, saveUsageCache } from "../core/config"
import {
  formatBytes,
  formatCount,
  formatMs,
  formatUsedLimit,
  progressColor,
  progressRatio,
} from "../core/usageLimits"
import {
  BENTO_BG, BENTO_BORDER, BRAND, DANGER, DANGER_SOFT, HUE_SKY, INFO, LINK,
  SKELETON_FILL, SKELETON_FILL_SOFT, SUCCESS, SUCCESS_SOFT, TEXT_SECONDARY,
  TEXT_TERTIARY, WARNING, WARNING_SOFT,
  type ColorToken,
} from "../core/theme"
import { BENTO_CARD_INSET, BENTO_ROW_PROPS, bentoInfoCard, detailBannerCard } from "./BentoKit"
import { iconBadge, statusBadge } from "./DetailKit"
import { LoadingIcon } from "./LoadingIcon"
import { glassListProps } from "./glass"

export type UsageDetailKind = "workers" | "kv" | "d1" | "r2"

function quotaBadgeStyle(percent: number): { color: ColorToken; bg: ColorToken } {
  if (percent >= 90) return { color: DANGER, bg: DANGER_SOFT }
  if (percent >= 75) return { color: WARNING, bg: WARNING_SOFT }
  return { color: SUCCESS, bg: SUCCESS_SOFT }
}

function formatMetricMainValue(metric: UsageMetric, kind: "count" | "bytes" | "ms"): string {
  if (metric.error) return "—"
  if (metric.used == null) return "0"
  if (kind === "bytes") return formatBytes(metric.used)
  if (kind === "ms") return formatMs(metric.used)
  return formatCount(metric.used)
}

function formatMetricLimitValue(metric: UsageMetric, kind: "count" | "bytes" | "ms"): string {
  if (metric.limit == null) return ""
  if (kind === "bytes") return formatBytes(metric.limit)
  if (kind === "ms") return formatMs(metric.limit)
  return formatCount(metric.limit)
}

function quotaBentoCard(props: {
  systemName: string
  color: ColorToken | any
  title: string
  subtitle: string
  metric: UsageMetric
  kind?: "count" | "bytes"
  onTap: () => void
}): VirtualNode {
  const kind = props.kind ?? "count"
  const ratio = progressRatio(props.metric.used, props.metric.limit)
  const percent = props.metric.limit != null ? Math.round(ratio * 100) : null
  const err = props.metric.error
  const usedText = formatMetricMainValue(props.metric, kind)
  const limitText = formatMetricLimitValue(props.metric, kind)
  const badgeStyle = percent != null ? quotaBadgeStyle(percent) : null

  return (
    <Button action={props.onTap} buttonStyle="plain" frame={{ maxWidth: "infinity" }}>
      <VStack
        alignment="leading"
        spacing={8}
        padding={13}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
        background={{
          style: BENTO_BG as any,
          shape: { type: "rect", cornerRadius: 16 },
        }}
        overlay={<RoundedRectangle cornerRadius={16} stroke={BENTO_BORDER as any} />}
      >
        <HStack spacing={8} alignment="center">
          {iconBadge({ systemName: props.systemName, color: props.color, size: 26, font: 13 })}
          <Text font={13} fontWeight="bold" lineLimit={1}>{props.title}</Text>
          <Spacer />
          {err ? (
            statusBadge("异常", DANGER)
          ) : badgeStyle && percent != null ? (
            <HStack
              padding={{ top: 2, bottom: 2, leading: 6, trailing: 6 }}
              background={{ style: badgeStyle.bg as any, shape: "capsule" }}
            >
              <Text font={10} fontWeight="bold" foregroundStyle={badgeStyle.color as any}>
                {percent}%
              </Text>
            </HStack>
          ) : null}
        </HStack>

        <HStack spacing={4} alignment="firstTextBaseline">
          <Text
            font={20}
            fontWeight="bold"
            fontDesign="rounded"
            monospacedDigit
            contentTransition="numericText"
            lineLimit={1}
            minScaleFactor={0.78}
            {...(err ? { foregroundStyle: DANGER as any } : {})}
          >
            {usedText}
          </Text>
          {limitText && !err ? (
            <Text font={11} foregroundStyle={TEXT_SECONDARY} lineLimit={1}>
              / {limitText}
            </Text>
          ) : null}
        </HStack>

        {props.metric.limit != null && !err ? (
          <ProgressView
            value={ratio}
            total={1}
            progressViewStyle="linear"
            tint={progressColor(ratio)}
          />
        ) : null}

        <Text font={10} foregroundStyle={TEXT_TERTIARY} lineLimit={1}>
          {props.subtitle}
        </Text>
      </VStack>
    </Button>
  )
}

function quotaSkeletonCard(): VirtualNode {
  return (
    <VStack
      alignment="leading"
      spacing={10}
      padding={13}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      background={{
        style: BENTO_BG as any,
        shape: { type: "rect", cornerRadius: 16 },
      }}
      overlay={<RoundedRectangle cornerRadius={16} stroke={BENTO_BORDER as any} />}
    >
      <HStack spacing={8} alignment="center">
        <HStack
          frame={{ width: 26, height: 26 }}
          background={{ style: SKELETON_FILL as any, shape: { type: "rect", cornerRadius: 7 } }}
        />
        <HStack
          frame={{ width: 56, height: 12 }}
          background={{ style: SKELETON_FILL as any, shape: { type: "rect", cornerRadius: 4 } }}
        />
        <Spacer />
      </HStack>
      <HStack
        frame={{ width: 84, height: 20 }}
        background={{ style: SKELETON_FILL as any, shape: { type: "rect", cornerRadius: 5 } }}
      />
      <HStack
        frame={{ maxWidth: "infinity", minHeight: 4, maxHeight: 4 }}
        background={{ style: SKELETON_FILL_SOFT as any, shape: { type: "rect", cornerRadius: 2 } }}
      />
      <HStack
        frame={{ width: 92, height: 10 }}
        background={{ style: SKELETON_FILL_SOFT as any, shape: { type: "rect", cornerRadius: 3 } }}
      />
    </VStack>
  )
}

function detailMetricCard(props: {
  systemName: string
  color: ColorToken | any
  title: string
  metric: UsageMetric
  kind?: "count" | "bytes" | "ms"
  showProgress?: boolean
}): VirtualNode {
  const kind = props.kind ?? "count"
  const ratio = progressRatio(props.metric.used, props.metric.limit)
  const percent = props.metric.limit != null ? Math.round(ratio * 100) : null
  const right = formatUsedLimit(props.metric.used, props.metric.limit, kind)
  const err = props.metric.error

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
    >
      <HStack spacing={10} alignment="center">
        {iconBadge({ systemName: props.systemName, color: props.color, size: 28, font: 14 })}
        <Text fontWeight="semibold" font={14}>{props.title}</Text>
        <Spacer />
        {percent != null && !err ? (
          statusBadge(`${percent}%`, progressColor(ratio))
        ) : null}
      </HStack>

      <HStack alignment="firstTextBaseline" spacing={6}>
        <Text
          font={24}
          fontWeight="bold"
          fontDesign="rounded"
          monospacedDigit
          contentTransition="numericText"
          {...(err ? { foregroundStyle: DANGER as any } : {})}
        >
          {err ? "—" : formatMetricMainValue(props.metric, kind)}
        </Text>
        {!err && props.metric.limit != null ? (
          <Text font={12} foregroundStyle={TEXT_SECONDARY}>
            / {formatMetricLimitValue(props.metric, kind)}
          </Text>
        ) : (
          <Text font={12} foregroundStyle={TEXT_SECONDARY}>
            {err ? "" : right}
          </Text>
        )}
      </HStack>

      {props.showProgress !== false && props.metric.limit != null && !err ? (
        <ProgressView
          value={ratio}
          total={1}
          progressViewStyle="linear"
          tint={progressColor(ratio)}
        />
      ) : null}

      {err ? (
        <Text font={11} foregroundStyle={TEXT_SECONDARY}>
          {err.length > 80 ? err.slice(0, 80) + "…" : err}
        </Text>
      ) : null}
    </VStack>
  )
}

export function UsageDetailView(props: {
  kind: UsageDetailKind
  initial?: UsageSummary | null
}): VirtualNode {
  const [summary, setSummary] = useState<UsageSummary | null>(props.initial ?? null)
  const [loading, setLoading] = useState(!props.initial)
  const [error, setError] = useState("")

  async function load() {
    setLoading(true)
    setError("")
    try {
      const s = await getUsageSummary()
      setSummary(s)
      void saveUsageCache(s)
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    if (!props.initial) void load()
  }, [])

  const metaMap: Record<UsageDetailKind, {
    title: string
    icon: string
    color: ColorToken
    subtitle: string
    hint: string
  }> = {
    workers: {
      title: "Workers 用量",
      icon: "bolt.fill",
      color: BRAND,
      subtitle: "免费计划每日计算配额",
      hint: "请求额度每日 10 万次（按 UTC 日重置）；CPU 限制单次 10ms，无每日总时长上限。",
    },
    kv: {
      title: "KV 用量",
      icon: "key.fill",
      color: INFO,
      subtitle: "边缘键值存储读写与容量",
      hint: "读写操作按 UTC 日重置（读 10 万/日，写 1 千/日）；存储上限 1 GB。",
    },
    d1: {
      title: "D1 用量",
      icon: "cylinder.split.1x2",
      color: SUCCESS,
      subtitle: "Serverless SQL 行读写与容量",
      hint: "行读/写按 UTC 日重置（读 500 万/日，写 10 万/日）。若仅返回 query 计数则以查询次近似。",
    },
    r2: {
      title: "R2 用量",
      icon: "externaldrive.fill",
      color: HUE_SKY,
      subtitle: "对象存储容量与月度 A/B 类请求",
      hint: "A/B 类操作按自然月累计（A 类 100 万/月，B 类 1000 万/月）；存储免费额度 10 GB。",
    },
  }
  const meta = metaMap[props.kind]

  function chartBars(s: UsageSummary): Array<{ label: string; pct: number; color: ColorToken }> {
    const ratioPct = (m: UsageMetric) => Math.round(progressRatio(m.used, m.limit) * 100)
    if (props.kind === "workers") {
      return [{ label: "今日请求", pct: ratioPct(s.workersRequests), color: BRAND }]
    }
    if (props.kind === "kv") {
      return [
        { label: "今日读取", pct: ratioPct(s.kvReads), color: INFO },
        { label: "今日写入", pct: ratioPct(s.kvWrites), color: WARNING },
        { label: "空间占用", pct: ratioPct(s.kvStorage), color: SUCCESS },
      ]
    }
    if (props.kind === "d1") {
      return [
        { label: "今日行读", pct: ratioPct(s.d1RowsRead), color: SUCCESS },
        { label: "今日行写", pct: ratioPct(s.d1RowsWritten), color: BRAND },
        { label: "磁盘空间", pct: ratioPct(s.d1Storage), color: INFO },
      ]
    }
    return [
      { label: "空间占用", pct: ratioPct(s.r2Storage), color: HUE_SKY },
      { label: "A 类操作", pct: ratioPct(s.r2ClassA), color: BRAND },
      { label: "B 类操作", pct: ratioPct(s.r2ClassB), color: SUCCESS },
    ]
  }

  return (
    <List
      navigationTitle={meta.title}
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      listSectionSpacing={14}
      refreshable={load}
      toolbar={{
        topBarTrailing: (
          <Button action={load} buttonStyle="borderless">
            {loading ? (
              <LoadingIcon />
            ) : (
              <Image systemName="arrow.clockwise" font={17} foregroundStyle={LINK} />
            )}
          </Button>
        ),
      }}
    >
      <Section>
        <VStack {...BENTO_ROW_PROPS}>
          {detailBannerCard({
            systemName: meta.icon,
            color: meta.color,
            subtitle: meta.subtitle,
            chips: [
              { text: "Free 计划", color: meta.color },
              ...(summary?.day ? [{ text: `UTC ${summary.day}`, color: TEXT_SECONDARY }] : []),
            ],
          })}
        </VStack>
      </Section>

      {loading && !summary ? (
        <Section>
          <HStack spacing={10}>
            <LoadingIcon />
            <Text foregroundStyle={TEXT_SECONDARY}>加载用量数据…</Text>
          </HStack>
        </Section>
      ) : null}

      {error ? (
        <Section title="状态提示">
          <Text foregroundStyle={DANGER}>{error}</Text>
        </Section>
      ) : null}

      {summary ? (
        <Section title="额度消耗占比 (%)">
          <VStack padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
            <VStack
              spacing={8}
              padding={14}
              frame={{ maxWidth: "infinity", alignment: "leading" }}
              background={{
                style: BENTO_BG as any,
                shape: { type: "rect", cornerRadius: 16 },
              }}
              overlay={<RoundedRectangle cornerRadius={16} stroke={BENTO_BORDER as any} />}
            >
              <Chart
                chartXAxis="visible"
                chartYAxis="automatic"
                chartYScale={{ domain: { from: 0, to: 100 }, type: "linear" }}
                chartLegend="hidden"
                frame={{ maxWidth: "infinity", minHeight: 120, maxHeight: 120 }}
              >
                <BarChart
                  marks={chartBars(summary).map(b => ({
                    label: b.label,
                    value: Math.max(2, b.pct),
                    foregroundStyle: b.color as any,
                    cornerRadius: 6,
                  }))}
                />
              </Chart>
            </VStack>
          </VStack>
        </Section>
      ) : null}

      {summary && props.kind === "workers" ? (
        <Section title="详细指标">
          <VStack spacing={10} padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
            {detailMetricCard({
              systemName: "bolt.fill",
              color: BRAND,
              title: "Workers 请求 · 今日",
              metric: summary.workersRequests,
            })}
            {detailMetricCard({
              systemName: "cpu",
              color: TEXT_SECONDARY,
              title: "Workers CPU · 今日",
              metric: summary.workersCpuMs,
              kind: "ms",
              showProgress: false,
            })}
          </VStack>
        </Section>
      ) : null}

      {summary && props.kind === "kv" ? (
        <Section title="详细指标">
          <VStack spacing={10} padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
            {detailMetricCard({ systemName: "eye", color: INFO, title: "KV 读取 · 今日", metric: summary.kvReads })}
            {detailMetricCard({ systemName: "pencil", color: WARNING, title: "KV 写入 · 今日", metric: summary.kvWrites })}
            {detailMetricCard({ systemName: "externaldrive.fill", color: SUCCESS, title: "KV 存储占用", metric: summary.kvStorage, kind: "bytes" })}
          </VStack>
        </Section>
      ) : null}

      {summary && props.kind === "d1" ? (
        <Section title="详细指标">
          <VStack spacing={10} padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
            {detailMetricCard({ systemName: "eye", color: SUCCESS, title: "D1 行读取 · 今日", metric: summary.d1RowsRead })}
            {detailMetricCard({ systemName: "pencil", color: BRAND, title: "D1 行写入 · 今日", metric: summary.d1RowsWritten })}
            {detailMetricCard({ systemName: "cylinder", color: INFO, title: "D1 存储占用", metric: summary.d1Storage, kind: "bytes" })}
          </VStack>
        </Section>
      ) : null}

      {summary && props.kind === "r2" ? (
        <Section title="详细指标">
          <VStack spacing={10} padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
            {detailMetricCard({ systemName: "externaldrive.fill", color: HUE_SKY, title: "R2 存储占用", metric: summary.r2Storage, kind: "bytes" })}
            {detailMetricCard({ systemName: "arrow.up.circle", color: BRAND, title: "R2 A 类操作 · 本月", metric: summary.r2ClassA })}
            {detailMetricCard({ systemName: "arrow.down.circle", color: SUCCESS, title: "R2 B 类操作 · 本月", metric: summary.r2ClassB })}
          </VStack>
        </Section>
      ) : null}

      <Section>
        <VStack {...BENTO_ROW_PROPS}>
          {bentoInfoCard({
            title: "免费额度说明",
            lines: [meta.hint],
          })}
        </VStack>
      </Section>
    </List>
  )
}

export function usageBentoSection(props: {
  summary: UsageSummary | null
  loading: boolean
  error: string
  onRetry: () => void
  onSelectDetail: (kind: UsageDetailKind) => void
}): VirtualNode {
  const { summary, loading, error } = props

  return (
    <Section
      header={<Text>免费额度监控</Text>}
      {...(summary
        ? {
            footer: (
              <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                {`UTC 今日 ${summary.day} · 轻点卡片查看明细`}
              </Text>
            ),
          }
        : {})}
    >
      {loading && !summary ? (
        <VStack spacing={10} padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
          <HStack spacing={10} frame={{ maxWidth: "infinity" }}>
            {quotaSkeletonCard()}
            {quotaSkeletonCard()}
          </HStack>
          <HStack spacing={10} frame={{ maxWidth: "infinity" }}>
            {quotaSkeletonCard()}
            {quotaSkeletonCard()}
          </HStack>
        </VStack>
      ) : error && !summary ? (
        <VStack padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
          <VStack
            alignment="leading"
            spacing={8}
            padding={14}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
            background={{
              style: BENTO_BG as any,
              shape: { type: "rect", cornerRadius: 16 },
            }}
            overlay={<RoundedRectangle cornerRadius={16} stroke={BENTO_BORDER as any} />}
          >
            <HStack spacing={8} alignment="center">
              <Image systemName="exclamationmark.triangle.fill" foregroundStyle={WARNING} />
              <Text font={13} fontWeight="semibold">无法获取账户用量</Text>
              <Spacer />
              <Button title="重试" action={props.onRetry} />
            </HStack>
            <Text font={12} foregroundStyle={TEXT_SECONDARY} lineLimit={2}>{error}</Text>
          </VStack>
        </VStack>
      ) : summary ? (
        <VStack spacing={10} padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
          <HStack spacing={10} frame={{ maxWidth: "infinity" }}>
            {quotaBentoCard({
              systemName: "bolt.fill",
              color: BRAND,
              title: "Workers",
              subtitle: summary.workersCpuMs.used != null
                ? `CPU ${formatMs(summary.workersCpuMs.used)}`
                : "今日请求次数",
              metric: summary.workersRequests,
              onTap: () => props.onSelectDetail("workers"),
            })}
            {quotaBentoCard({
              systemName: "externaldrive.fill",
              color: HUE_SKY,
              title: "R2 存储",
              subtitle: "对象占用 · 含 A/B 类",
              metric: summary.r2Storage,
              kind: "bytes",
              onTap: () => props.onSelectDetail("r2"),
            })}
          </HStack>

          <HStack spacing={10} frame={{ maxWidth: "infinity" }}>
            {quotaBentoCard({
              systemName: "cylinder.split.1x2",
              color: SUCCESS,
              title: "D1 数据库",
              subtitle: summary.d1RowsWritten.used != null
                ? `写 ${formatCount(summary.d1RowsWritten.used)} 行`
                : "今日行读取",
              metric: summary.d1RowsRead,
              onTap: () => props.onSelectDetail("d1"),
            })}
            {quotaBentoCard({
              systemName: "key.fill",
              color: INFO,
              title: "KV 存储",
              subtitle: summary.kvReads.used != null
                ? `读 ${formatCount(summary.kvReads.used)} 次`
                : "今日写入次数",
              metric: summary.kvWrites,
              onTap: () => props.onSelectDetail("kv"),
            })}
          </HStack>
        </VStack>
      ) : null}
    </Section>
  )
}

export function UsageHomeSection(): VirtualNode {
  const [summary, setSummary] = useState<UsageSummary | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")

  async function load(silent = false) {
    if (!silent && !summary) setLoading(true)
    setError("")
    try {
      const s = await getUsageSummary()
      setSummary(s)
      void saveUsageCache(s)
    } catch (e) {
      if (!summary) setError(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void (async () => {
      const cached = await loadUsageCache()
      if (cached) {
        setSummary(cached)
        setLoading(false)
      }
      void load(!!cached)
    })()
  }, [])

  return usageBentoSection({
    summary,
    loading,
    error,
    onRetry: () => void load(false),
    onSelectDetail: () => {},
  })
}
