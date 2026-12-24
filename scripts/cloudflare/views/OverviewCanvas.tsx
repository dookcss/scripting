import { HStack, Image, ScrollView, Spacer, Text, VStack, type VirtualNode } from "scripting"
import type { UsageSummary } from "../API"
import type { CFConfig } from "../core/config"
import { formatBytes, formatCount } from "../core/usageLimits"
import {
  BRAND, HUE_ORANGE, HUE_PURPLE, HUE_SKY, INFO, SUCCESS, DANGER, TEXT_SECONDARY, TEXT_TERTIARY,
} from "../core/theme"
import { GlassPanel, GlassPill, glassListProps, glassSectionHeader } from "./glass"
import { glassTwoColumnGrid } from "./glassCanvas"
import { shortId } from "./DetailKit"
import { hapticSelect } from "./haptics"
import { overviewQuotaGrid, type UsageDetailKind } from "./overviewQuota"

export interface OverviewHandlers {
  openSettings: () => void
  openZones: () => void
  openWorkers: () => void
  openPages: () => void
  openStorage: () => void
  openDns: () => void
  openRoutes: () => void
  openTunnels: () => void
  openWaf: () => void
  openRules: () => void
  openUsageDetail: (kind: UsageDetailKind) => void
}

interface ServiceEntry {
  systemName: string
  color: any
  title: string
  subtitle: string
  action: () => void
}

function consoleHero(props: {
  configLoaded: boolean
  configured: boolean
  config: CFConfig | null
  summary: UsageSummary | null
  onPress: () => void
}): VirtualNode {
  const { configLoaded, configured, config, summary } = props

  const title = !configLoaded
    ? "Cloudflare 控制台"
    : configured
    ? (config?.accountId ? `边缘控制台 · ${shortId(config.accountId, 4)}` : "边缘控制台")
    : "欢迎使用 Cloudflare 控制台"
  const subtitle = !configLoaded
    ? "正在同步本地配置与边缘数据…"
    : configured
    ? (config?.zoneName ? `默认域名 · ${config.zoneName}` : "API 凭证已就绪 · 轻点管理账户")
    : "配置 API 令牌与账户 ID 开启运维"

  const stats = !configLoaded
    ? [
        { label: "Workers", value: "…" },
        { label: "R2 存储", value: "…" },
        { label: "D1 读取", value: "…" },
      ]
    : configured
    ? [
        {
          label: "Workers",
          value: summary?.workersRequests.error ? "—" : formatCount(summary?.workersRequests.used ?? 0),
        },
        {
          label: "R2 存储",
          value: summary?.r2Storage.error ? "—" : formatBytes(summary?.r2Storage.used ?? 0),
        },
        {
          label: "D1 读取",
          value: summary?.d1RowsRead.error ? "—" : formatCount(summary?.d1RowsRead.used ?? 0),
        },
      ]
    : [
        { label: "计算", value: "Workers" },
        { label: "存储", value: "KV / R2" },
        { label: "安全", value: "DNS / WAF" },
      ]

  return (
    <GlassPanel
      cornerRadius={24}
      contentInset={15}
      spacing={12}
      tint="brand"
      onTap={props.onPress}
    >
      <HStack spacing={12} alignment="center">
          <HStack
            frame={{ width: 44, height: 44, alignment: "center" }}
            background={{
              style: {
                colors: ["#FFB169", "#F6821F"],
                startPoint: "topLeading",
                endPoint: "bottomTrailing",
              } as any,
              shape: { type: "rect", cornerRadius: 14 },
            }}
          >
            <Image
              systemName={configured ? "cloud.fill" : "exclamationmark.triangle.fill"}
              font={20}
              foregroundStyle="#FFFFFF"
            />
          </HStack>

          <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
            <Text font={16} fontWeight="bold" lineLimit={1} minScaleFactor={0.8}>{title}</Text>
            <Text font={12} foregroundStyle={TEXT_SECONDARY} lineLimit={1}>{subtitle}</Text>
          </VStack>

          <GlassPill>
            <Image
              systemName="circle.fill"
              font={6}
              foregroundStyle={configured ? SUCCESS : "#F59E0B"}
            />
            <Text
              font={11}
              fontWeight="semibold"
              foregroundStyle={configured ? SUCCESS : "#F59E0B"}
            >
              {!configLoaded ? "同步中" : configured ? "已连接" : "去配置"}
            </Text>
          </GlassPill>
        </HStack>

        <HStack spacing={9} frame={{ maxWidth: "infinity" }}>
          {stats.map((item, idx) => (
            <VStack
              key={idx}
              alignment="leading"
              spacing={2}
              padding={{ top: 9, bottom: 9, leading: 10, trailing: 10 }}
              frame={{ maxWidth: "infinity", alignment: "leading" }}
              background={{
                style: { light: "rgba(255, 255, 255, 0.78)", dark: "rgba(255, 255, 255, 0.07)" } as any,
                shape: { type: "rect", cornerRadius: 12 },
              }}
            >
              <Text font={10} foregroundStyle={TEXT_SECONDARY} lineLimit={1} minScaleFactor={0.72}>
                {item.label}
              </Text>
              <Text
                font={15}
                fontWeight="bold"
                fontDesign="rounded"
                monospacedDigit
                contentTransition="numericText"
                lineLimit={1}
                minScaleFactor={0.62}
              >
                {item.value}
              </Text>
            </VStack>
          ))}
        </HStack>
      </GlassPanel>
  )
}

function featuredEntry(props: {
  config: CFConfig | null
  action: () => void
}): VirtualNode {
  return (
    <GlassPanel
      cornerRadius={20}
      contentInset={13}
      spacing={8}
      onTap={() => {
        hapticSelect()
        props.action()
      }}
    >
      <HStack spacing={11} alignment="center" frame={{ maxWidth: "infinity" }}>
        <HStack
          frame={{ width: 36, height: 36, alignment: "center" }}
          background={{ style: INFO as any, shape: { type: "rect", cornerRadius: 11 } }}
        >
          <Image systemName="globe" font={17} foregroundStyle="#FFFFFF" />
        </HStack>
        <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
          <HStack spacing={6} alignment="center">
            <Text font={14} fontWeight="bold" lineLimit={1}>域名与流量分析</Text>
            <GlassPill padding={{ top: 2, bottom: 2, leading: 6, trailing: 6 }}>
              <Text font={10} fontWeight="semibold" foregroundStyle={INFO}>核心</Text>
            </GlassPill>
          </HStack>
          <Text font={11} foregroundStyle={TEXT_SECONDARY} lineLimit={1}>
            {props.config?.zoneName
              ? `默认域名 ${props.config.zoneName} · 趋势图表与快捷运维`
              : "站点状态 · 趋势图表 · 缓存清理与快捷配置"}
          </Text>
        </VStack>
        <Image systemName="chevron.right" font={11} foregroundStyle={TEXT_TERTIARY} />
      </HStack>
    </GlassPanel>
  )
}

function serviceTile(entry: ServiceEntry): VirtualNode {
  return (
    <GlassPanel
      key={entry.title}
      cornerRadius={18}
      contentInset={12}
      spacing={8}
      onTap={() => {
        hapticSelect()
        entry.action()
      }}
    >
      <VStack
        alignment="leading"
        spacing={8}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
      >
        <HStack spacing={8} alignment="center">
          <HStack
            frame={{ width: 30, height: 30, alignment: "center" }}
            background={{ style: entry.color as any, shape: { type: "rect", cornerRadius: 9 } }}
          >
            <Image systemName={entry.systemName} font={14} foregroundStyle="#FFFFFF" />
          </HStack>
          <Spacer />
          <Image systemName="chevron.right" font={10} foregroundStyle={TEXT_TERTIARY} />
        </HStack>
        <VStack alignment="leading" spacing={1}>
          <Text font={13} fontWeight="bold" lineLimit={1}>{entry.title}</Text>
          <Text font={10} foregroundStyle={TEXT_SECONDARY} lineLimit={1}>{entry.subtitle}</Text>
        </VStack>
      </VStack>
    </GlassPanel>
  )
}

export function OverviewCanvas(props: {
  configLoaded: boolean
  config: CFConfig | null
  summary: UsageSummary | null
  usageLoading: boolean
  usageError: string
  onRetryUsage: () => void
  handlers: OverviewHandlers
}): VirtualNode {
  const { config, configLoaded, handlers } = props
  const configured = !!config?.apiToken

  const computeEntries: ServiceEntry[] = [
    {
      systemName: "cpu.fill",
      color: BRAND,
      title: "Workers",
      subtitle: "部署与编辑函数",
      action: handlers.openWorkers,
    },
    {
      systemName: "doc.richtext.fill",
      color: HUE_ORANGE,
      title: "Pages",
      subtitle: "静态站点与构建",
      action: handlers.openPages,
    },
    {
      systemName: "externaldrive.fill",
      color: HUE_SKY,
      title: "边缘存储",
      subtitle: "KV · R2 · D1",
      action: handlers.openStorage,
    },
  ]

  const networkEntries: ServiceEntry[] = [
    {
      systemName: "list.bullet.rectangle",
      color: HUE_SKY,
      title: "DNS 记录",
      subtitle: "域名解析与代理",
      action: handlers.openDns,
    },
    {
      systemName: "arrow.triangle.branch",
      color: SUCCESS,
      title: "路由映射",
      subtitle: "URL 路由绑定",
      action: handlers.openRoutes,
    },
    {
      systemName: "network",
      color: HUE_PURPLE,
      title: "安全隧道",
      subtitle: "Zero Trust 穿透",
      action: handlers.openTunnels,
    },
    {
      systemName: "shield.lefthalf.filled",
      color: DANGER,
      title: "WAF 防火墙",
      subtitle: "安全拦截与质询",
      action: handlers.openWaf,
    },
    {
      systemName: "slider.horizontal.3",
      color: BRAND,
      title: "规则配置",
      subtitle: "重定向与头改写",
      action: handlers.openRules,
    },
  ]

  return (
    <ScrollView
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      scrollIndicator="hidden"
      {...glassListProps("overview")}
    >
      <VStack
        spacing={10}
        padding={{ top: 2, bottom: 96, leading: 16, trailing: 16 }}
        frame={{ maxWidth: "infinity" }}
      >
          {consoleHero({
            configLoaded,
            configured,
            config,
            summary: props.summary,
            onPress: () => {
              hapticSelect()
              handlers.openSettings()
            },
          })}

          {configured ? (
            overviewQuotaGrid({
              summary: props.summary,
              loading: props.usageLoading,
              error: props.usageError,
              onRetry: props.onRetryUsage,
              onSelectDetail: handlers.openUsageDetail,
            })
          ) : null}

          <VStack spacing={6} frame={{ maxWidth: "infinity" }}>
            {glassSectionHeader({
              title: "计算与存储",
              systemName: "cpu",
              color: BRAND,
            })}
            <VStack spacing={10} frame={{ maxWidth: "infinity" }}>
              {featuredEntry({
                config,
                action: () => {
                  hapticSelect()
                  handlers.openZones()
                },
              })}
              {glassTwoColumnGrid(computeEntries.map(serviceTile))}
            </VStack>
          </VStack>

          <VStack spacing={6} frame={{ maxWidth: "infinity" }}>
            {glassSectionHeader({
              title: "网络与安全",
              systemName: "shield.lefthalf.filled",
              color: DANGER,
            })}
            {glassTwoColumnGrid(networkEntries.map(serviceTile))}
          </VStack>
      </VStack>
    </ScrollView>
  )
}
