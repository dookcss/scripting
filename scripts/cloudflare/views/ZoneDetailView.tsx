import {
  Button, HStack, Image, List, Picker, RoundedRectangle, Section, Spacer, Text, VStack,
  useCallback, useColorScheme, useEffect, useState,
  type VirtualNode,
} from "scripting"
import {
  getZone, getZoneAnalytics, purgeZoneCache,
  type AccessDimension, type CFZone, type ZoneAnalyticsData,
} from "../API"
import { loadConfig } from "../core/config"
import { formatBytes, formatCount } from "../core/usageLimits"
import {
  AVATAR_PALETTE, BENTO_BG, BENTO_BORDER,
  BRAND, BRAND_DEEP, BRAND_SOFT, DANGER, DANGER_SOFT, HUE_SKY, INFO, LINK,
  SKELETON, SKELETON_FILL_SOFT, SUCCESS, SUCCESS_SOFT, TEXT_PLACEHOLDER, TEXT_SECONDARY,
  TEXT_TERTIARY, WARNING, WARNING_SOFT,
  type ColorToken,
} from "../core/theme"
import {
  BENTO_CARD_INSET, BENTO_ROW_PROPS, bentoEntryCard, bentoInfoCard, detailBannerCard, kpiTile,
  nativeDonutRing, nativeMiniChart, nativeTrendChart,
} from "./BentoKit"
import { statusBar } from "./DetailKit"
import { hapticSelect, hapticSuccess, hapticWarning } from "./haptics"
import { DNSView } from "./DNSView"
import { LoadingIcon } from "./LoadingIcon"
import { RoutesView } from "./RoutesView"
import { RulesView } from "./RulesView"
import { WAFView } from "./WAFView"
import { persistZoneSelection } from "./zoneSelection"
import { zoneStatusColor, zoneStatusText } from "./zoneStatus"
import {
  AccessRankPanel, GlobalTrafficPanel, SecurityEventsPanel,
} from "./zoneInsightPanels"
import { hoursOfWindow, useZoneOperations, useZoneTraffic } from "./zoneInsightsData"
import { zoneOperationsSection } from "./zoneOperationsPanel"
import { glassListProps } from "./glass"

type ZoneSubRoute = "dns" | "waf" | "routes" | "rules"

export function getZoneAvatarColor(name: string): any {
  let hash = 0
  for (let i = 0; i < name.length; i++) {
    hash = (hash << 5) - hash + name.charCodeAt(i)
    hash |= 0
  }
  const idx = Math.abs(hash) % AVATAR_PALETTE.length
  return AVATAR_PALETTE[idx]!
}

function changePill(value?: number | null, fallback?: string): VirtualNode {
  if (value == null || !Number.isFinite(value)) {
    return (
      <Text font={10} foregroundStyle={TEXT_TERTIARY}>
        {fallback ?? "—"}
      </Text>
    )
  }
  const up = value >= 0
  const color = up ? SUCCESS : DANGER
  const bg = up ? SUCCESS_SOFT : DANGER_SOFT
  return (
    <HStack
      spacing={2}
      padding={{ top: 2, bottom: 2, leading: 6, trailing: 6 }}
      background={{ style: bg as any, shape: "capsule" }}
    >
      <Text font={10} fontWeight="bold" foregroundStyle={color as any}>
        {up ? "↑" : "↓"} {Math.abs(value).toFixed(1)}%
      </Text>
    </HStack>
  )
}

function miniMetricCard(props: {
  title: string
  value: string
  isSkeleton: boolean
  subView: VirtualNode
  sparkValues: number[]
  sparkColor: ColorToken
  sparkMode?: "line" | "bar"
}): VirtualNode {
  return (
    <VStack
      alignment="leading"
      spacing={6}
      padding={12}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      background={{
        style: BENTO_BG as any,
        shape: { type: "rect", cornerRadius: 14 },
      }}
      overlay={<RoundedRectangle cornerRadius={14} stroke={BENTO_BORDER as any} />}
    >
      <Text font={11} foregroundStyle={TEXT_SECONDARY}>{props.title}</Text>
      <Text
        font={19}
        fontWeight="bold"
        fontDesign="rounded"
        monospacedDigit
        contentTransition="numericText"
        lineLimit={1}
        minScaleFactor={0.78}
        {...(props.isSkeleton ? { foregroundStyle: SKELETON as any } : {})}
      >
        {props.value}
      </Text>
      <HStack alignment="bottom" frame={{ maxWidth: "infinity" }}>
        {props.subView}
        <Spacer />
        {props.isSkeleton ? (
          <HStack
            frame={{ width: 64, height: 24 }}
            background={{ style: SKELETON_FILL_SOFT as any, shape: { type: "rect", cornerRadius: 4 } }}
          />
        ) : (
          nativeMiniChart({
            values: props.sparkValues,
            color: props.sparkColor,
            mode: props.sparkMode ?? "line",
            width: 64,
            height: 24,
          })
        )}
      </HStack>
    </VStack>
  )
}

export function zoneAnalyticsSections(props: {
  timeRange: string
  onTimeRangeChange: (v: string) => void
  analytics: ZoneAnalyticsData | null
  loadingAnalytics: boolean
}): VirtualNode {
  const colorScheme = useColorScheme()
  const { timeRange, analytics, loadingAnalytics } = props
  const timeRangeLabel = timeRange === "24h" ? "24 小时" : timeRange === "7d" ? "7 天" : "30 天"
  const isSkeleton = analytics == null
  const isSilentRefreshing = loadingAnalytics && analytics != null
  const PLACEHOLDER = "—"

  const reqData = analytics?.timeseries?.map(p => p.requests) || []
  const reqLabels = analytics?.timeseries?.map(p => p.timestamp) || []
  const bytesData = analytics?.timeseries?.map(p => p.bytes) || []
  const threatsData = analytics?.timeseries?.map(p => p.threats) || []
  const uniquesData = analytics?.timeseries?.map(p => p.uniques || 0) || []
  const pageviewsData = analytics?.timeseries?.map(p => p.pageviews || 0) || []

  return (
    <Section title="流量分析">
      <Picker
        title="时间范围"
        value={timeRange}
        onChanged={props.onTimeRangeChange as any}
        pickerStyle="segmented"
        {...BENTO_ROW_PROPS}
      >
        <Text tag="24h">24 小时</Text>
        <Text tag="7d">7 天</Text>
        <Text tag="30d">30 天</Text>
      </Picker>

      {isSkeleton || analytics?.hasPermission ? (
        <VStack spacing={10} padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>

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
            <HStack alignment="center">
              <Text font={12} foregroundStyle={TEXT_SECONDARY}>
                总请求 · 过去 {timeRangeLabel}
              </Text>
              <Spacer />
              {isSkeleton ? (
                <HStack spacing={6} alignment="center">
                  <LoadingIcon />
                  <Text font={11} foregroundStyle={TEXT_PLACEHOLDER}>加载中</Text>
                </HStack>
              ) : isSilentRefreshing ? (
                <LoadingIcon />
              ) : analytics!.totalRequestsChange != null ? (
                changePill(analytics!.totalRequestsChange)
              ) : analytics!.totalRequests > 0 ? (
                <HStack
                  padding={{ top: 2, bottom: 2, leading: 7, trailing: 7 }}
                  background={{ style: SUCCESS_SOFT as any, shape: "capsule" }}
                >
                  <Text font={11} fontWeight="semibold" foregroundStyle={SUCCESS}>运行正常</Text>
                </HStack>
              ) : null}
            </HStack>

            <Text
              font={32}
              fontWeight="bold"
              fontDesign="rounded"
              monospacedDigit
              contentTransition="numericText"
              {...(isSkeleton ? { foregroundStyle: SKELETON as any } : {})}
            >
              {isSkeleton ? PLACEHOLDER : analytics!.totalRequests.toLocaleString()}
            </Text>

            {isSkeleton ? (
              <VStack
                frame={{ maxWidth: "infinity", minHeight: 140, maxHeight: 140 }}
                background={{ style: SKELETON_FILL_SOFT as any, shape: { type: "rect", cornerRadius: 10 } }}
              />
            ) : (
              nativeTrendChart({
                values: reqData,
                labels: reqLabels,
                timeRange,
                height: 140,
              })
            )}
          </VStack>

          <HStack
            spacing={14}
            alignment="center"
            padding={14}
            frame={{ maxWidth: "infinity" }}
            background={{
              style: BENTO_BG as any,
              shape: { type: "rect", cornerRadius: 16 },
            }}
            overlay={<RoundedRectangle cornerRadius={16} stroke={BENTO_BORDER as any} />}
          >
            {nativeDonutRing({
              ratio: isSkeleton ? 0 : analytics!.cacheHitRatio,
              size: 56,
              color: BRAND,
              colorScheme,
            })}
            <VStack alignment="leading" spacing={2}>
              <Text font={12} foregroundStyle={TEXT_SECONDARY}>边缘缓存命中率</Text>
              <Text
                font={22}
                fontWeight="bold"
                fontDesign="rounded"
                monospacedDigit
                contentTransition="numericText"
                {...(isSkeleton ? { foregroundStyle: SKELETON as any } : {})}
              >
                {isSkeleton ? PLACEHOLDER : `${(analytics!.cacheHitRatio * 100).toFixed(1)}%`}
              </Text>
              <Text font={11} foregroundStyle={TEXT_TERTIARY}>
                {isSkeleton
                  ? "边缘命中 / 全部请求"
                  : `已缓存 ${formatCount(analytics!.cachedRequests)} / 总请求 ${formatCount(analytics!.totalRequests)}`}
              </Text>
            </VStack>
            <Spacer />
          </HStack>

          <HStack spacing={10} frame={{ maxWidth: "infinity" }}>
            {miniMetricCard({
              title: "总带宽",
              value: isSkeleton ? PLACEHOLDER : formatBytes(analytics!.totalBytes),
              isSkeleton,
              subView: isSkeleton
                ? <Text font={10} foregroundStyle={TEXT_PLACEHOLDER}>累计流量</Text>
                : changePill(analytics!.totalBytesChange, "累计流量"),
              sparkValues: bytesData,
              sparkColor: BRAND,
            })}
            {miniMetricCard({
              title: "拦截威胁",
              value: isSkeleton ? PLACEHOLDER : formatCount(analytics!.totalThreats),
              isSkeleton,
              subView: <Text font={10} foregroundStyle={TEXT_TERTIARY}>安全防护</Text>,
              sparkValues: threatsData,
              sparkColor: DANGER,
              sparkMode: "bar",
            })}
          </HStack>

          <HStack spacing={10} frame={{ maxWidth: "infinity" }}>
            {miniMetricCard({
              title: "独立访客",
              value: isSkeleton ? PLACEHOLDER : formatCount(analytics!.uniqueVisitors),
              isSkeleton,
              subView: isSkeleton
                ? <Text font={10} foregroundStyle={TEXT_PLACEHOLDER}>独立 IP</Text>
                : changePill(analytics!.uniqueVisitorsChange, "独立 IP"),
              sparkValues: uniquesData,
              sparkColor: INFO,
            })}
            {miniMetricCard({
              title: "页面浏览",
              value: isSkeleton ? PLACEHOLDER : formatCount(analytics!.pageviews),
              isSkeleton,
              subView: <Text font={10} foregroundStyle={TEXT_TERTIARY}>PV 浏览量</Text>,
              sparkValues: pageviewsData,
              sparkColor: SUCCESS,
            })}
          </HStack>
        </VStack>
      ) : (
        <VStack {...BENTO_ROW_PROPS}>
          {bentoInfoCard({
            tone: "warning",
            title: "流量分析未授权",
            systemName: "info.circle.fill",
            lines: [
              analytics?.errorMessage || "当前 API Token 缺少 Zone Analytics 权限。如需查看时序趋势与流量图表，请在 Cloudflare 控制台为该 Token 勾选「Zone Analytics (读取)」权限。",
            ],
          })}
        </VStack>
      )}
    </Section>
  )
}

function ZoneAnalyticsPanel(props: {
  timeRange: string
  onTimeRangeChange: (v: string) => void
  analytics: ZoneAnalyticsData | null
  loadingAnalytics: boolean
}): VirtualNode {
  return zoneAnalyticsSections(props)
}

export function ZoneDetailView(props: { zone: CFZone }): VirtualNode {
  const [zone, setZone] = useState<CFZone>(props.zone)
  const [loadingZone, setLoadingZone] = useState(false)
  const [timeRange, setTimeRange] = useState<string>("7d")
  const [analytics, setAnalytics] = useState<ZoneAnalyticsData | null>(null)
  const [loadingAnalytics, setLoadingAnalytics] = useState(true)
  const [isDefaultZone, setIsDefaultZone] = useState(false)
  const [showPurgeConfirm, setShowPurgeConfirm] = useState(false)
  const [pendingPaused, setPendingPaused] = useState<boolean | null>(null)
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")

  const [subRoute, setSubRoute] = useState<ZoneSubRoute | null>(null)
  const [routeKey, setRouteKey] = useState(0)
  const [accessDimension, setAccessDimension] = useState<AccessDimension>("country")

  const insightHours = hoursOfWindow(timeRange)
  const traffic = useZoneTraffic(zone.id, insightHours, accessDimension)
  const operations = useZoneOperations(zone.id, Boolean(zone.paused), paused => {
    setZone(prev => ({ ...prev, paused }))
  })

  function openSub(target: ZoneSubRoute) {
    hapticSelect()
    setRouteKey(k => k + 1)
    setSubRoute(target)
  }

  useEffect(() => {
    setZone(props.zone)
  }, [props.zone.id])

  useEffect(() => {
    void checkDefaultZone()
    void refreshZone(true)
  }, [zone.id])

  useEffect(() => {
    void loadAnalytics(timeRange as any)
  }, [zone.id, timeRange])

  async function refreshZone(silent = false) {
    if (!silent) setLoadingZone(true)
    try {
      const data = await getZone(zone.id)
      setZone(data)
    } catch {

    } finally {
      if (!silent) setLoadingZone(false)
    }
  }

  async function checkDefaultZone() {
    try {
      const cfg = await loadConfig()
      setIsDefaultZone(cfg?.zoneId === zone.id)
    } catch {

    }
  }

  async function loadAnalytics(range: "24h" | "7d" | "30d") {
    setLoadingAnalytics(true)
    try {
      const data = await getZoneAnalytics(zone.id, range)
      setAnalytics(data)
    } catch {

    } finally {
      setLoadingAnalytics(false)
    }
  }

  async function handleRefreshAll() {
    traffic.reload()
    operations.reload()
    await Promise.all([refreshZone(false), loadAnalytics(timeRange as any)])
  }

  async function handleSetDefaultZone() {
    if (isDefaultZone) {
      hapticSelect()
      setStatusType("info")
      setStatus("当前已是默认域名")
      return
    }
    try {
      await persistZoneSelection(zone.id, zone.name)
      hapticSuccess()
      setIsDefaultZone(true)
      setStatusType("success")
      setStatus(`已将 ${zone.name} 设为默认域名（桌面小组件已同步）`)
    } catch (e: any) {
      hapticWarning()
      setStatusType("error")
      setStatus(e?.message || String(e))
    }
  }

  async function handlePurgeCache() {
    try {
      await purgeZoneCache(zone.id, true)
      hapticSuccess()
      setStatusType("success")
      setStatus("已成功提交清理全部缓存请求")
    } catch (e: any) {
      hapticWarning()
      setStatusType("error")
      setStatus(e?.message || String(e))
    }
  }

  async function copyText(text: string, label: string) {
    try {
      await Pasteboard.setString(text)
      hapticSuccess()
      setStatusType("success")
      setStatus(`${label}已复制到剪贴板`)
    } catch {
      hapticWarning()
      setStatusType("error")
      setStatus("复制失败")
    }
  }

  const handleTimeRangeChange = useCallback((v: string) => {
    hapticSelect()
    setTimeRange(v)
  }, [])

  const handleDimensionChange = useCallback((v: AccessDimension) => {
    hapticSelect()
    setAccessDimension(v)
  }, [])

  const avatarColor = getZoneAvatarColor(zone.name)
  const planName = zone.plan?.name || "Free"
  const planTag = planName.replace(/\s*Website\s*/i, "").trim() || "Free"
  const statusColor = zoneStatusColor(zone.status, zone.paused)
  const statusLabel = zoneStatusText(zone.status, zone.paused)

  return (
    <List
      navigationTitle={zone.name}
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      listSectionSpacing={14}
      refreshable={handleRefreshAll}
      navigationDestination={{
        content: subRoute === "dns"
          ? <DNSView key={routeKey} initialZoneId={zone.id} />
          : subRoute === "waf"
          ? <WAFView key={routeKey} initialZoneId={zone.id} />
          : subRoute === "routes"
          ? <RoutesView key={routeKey} initialZoneId={zone.id} />
          : subRoute === "rules"
          ? <RulesView key={routeKey} initialZoneId={zone.id} />
          : <VStack />,
        isPresented: subRoute !== null,
        onChanged: (presented: boolean) => {
          if (!presented) setSubRoute(null)
        },
      }}
      confirmationDialog={{
        title: "清除全站缓存",
        titleVisibility: "visible",
        isPresented: showPurgeConfirm,
        onChanged: (v: boolean) => setShowPurgeConfirm(v),
        message: (
          <Text>
            {`确定要清除 ${zone.name} 在 Cloudflare 全球边缘节点的全部 CDN 缓存吗？此操作不可撤销。`}
          </Text>
        ),
        actions: (
          <>
            <Button
              title="清除全部缓存"
              role="destructive"
              action={() => {
                setShowPurgeConfirm(false)
                void handlePurgeCache()
              }}
            />
            <Button
              title="取消"
              role="cancel"
              action={() => setShowPurgeConfirm(false)}
            />
          </>
        ),
      }}
      safeAreaInset={{
        bottom: {
          spacing: 0,
          content: statusBar({ text: status, type: statusType, onDismiss: () => setStatus("") }),
        },
      }}
      toolbar={{
        topBarTrailing: (
          <Button
            action={() => void handleRefreshAll()}
            buttonStyle="borderless"
          >
            {loadingAnalytics || loadingZone ? (
              <LoadingIcon />
            ) : (
              <Image
                systemName="arrow.clockwise"
                font={17}
                foregroundStyle={LINK}
              />
            )}
          </Button>
        ),
      }}
    >

      <Section>
        <VStack {...BENTO_ROW_PROPS}>
          {detailBannerCard({
            systemName: "globe",
            color: avatarColor,
            subtitle: zone.account?.name || "Cloudflare 托管域名",
            chips: [
              { text: statusLabel, color: statusColor },
              { text: planTag, color: TEXT_SECONDARY },
              ...(zone.paused ? [{ text: "已暂停", color: BRAND_DEEP }] : []),
              ...(isDefaultZone ? [{ text: "默认域名", color: BRAND_DEEP }] : []),
            ],
            idLabel: "Zone ID",
            idValue: `${zone.id.slice(0, 6)}…${zone.id.slice(-4)}`,
            onCopyId: () => copyText(zone.id, "区域 ID"),
          })}
        </VStack>
      </Section>

      <ZoneAnalyticsPanel
        timeRange={timeRange}
        onTimeRangeChange={handleTimeRangeChange}
        analytics={analytics}
        loadingAnalytics={loadingAnalytics}
      />

      <Section title="域名服务">
        <VStack spacing={10} padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
          <HStack spacing={10} frame={{ maxWidth: "infinity" }}>
            {bentoEntryCard({
              systemName: "list.bullet.rectangle",
              color: HUE_SKY,
              title: "DNS 记录",
              subtitle: "解析与代理状态",
              action: () => openSub("dns"),
            })}
            {bentoEntryCard({
              systemName: "shield.lefthalf.filled",
              color: DANGER,
              title: "WAF 防火墙",
              subtitle: "安全规则与拦截",
              action: () => openSub("waf"),
            })}
          </HStack>

          <HStack spacing={10} frame={{ maxWidth: "infinity" }}>
            {bentoEntryCard({
              systemName: "arrow.triangle.branch",
              color: SUCCESS,
              title: "路由映射",
              subtitle: "边缘函数绑定",
              action: () => openSub("routes"),
            })}
            {bentoEntryCard({
              systemName: "slider.horizontal.3",
              color: BRAND,
              title: "规则配置",
              subtitle: "重定向 · 头改写",
              action: () => openSub("rules"),
            })}
          </HStack>
        </VStack>
      </Section>

      <Section title="基础配置">
        <HStack spacing={10} padding={BENTO_CARD_INSET} frame={{ maxWidth: "infinity" }} {...BENTO_ROW_PROPS}>
          {kpiTile({
            label: "Zone ID",
            value: `${zone.id.slice(0, 6)}…${zone.id.slice(-4)}`,
            sublabel: "轻点复制",
            systemName: "number",
            color: LINK,
            action: () => copyText(zone.id, "Zone ID"),
          })}
          {kpiTile({
            label: "接入模式",
            value: zone.type === "full" ? "全量托管" : zone.type || "全量托管",
            sublabel: zone.plan?.name || "Free",
            systemName: "server.rack",
            color: SUCCESS,
          })}
        </HStack>

        {zone.name_servers && zone.name_servers.length > 0 ? (
          <VStack padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
            <VStack
              alignment="leading"
              spacing={10}
              padding={14}
              frame={{ maxWidth: "infinity", alignment: "leading" }}
              background={{
                style: BENTO_BG as any,
                shape: { type: "rect", cornerRadius: 14 },
              }}
              overlay={<RoundedRectangle cornerRadius={14} stroke={BENTO_BORDER as any} />}
            >
              <HStack alignment="center" spacing={5}>
                <Image systemName="network" font={12} foregroundStyle={TEXT_SECONDARY} />
                <Text font={12} fontWeight="semibold" foregroundStyle={TEXT_SECONDARY}>
                  权威域名服务器
                </Text>
              </HStack>
              {zone.name_servers.map((ns, idx) => (
                <HStack key={idx} alignment="center">
                  <Text font={13} fontWeight="medium" fontDesign="monospaced" lineLimit={1}>
                    {ns}
                  </Text>
                  <Spacer />
                  <Button action={() => copyText(ns, "DNS 服务器地址")} buttonStyle="borderless">
                    <HStack spacing={4}>
                      <Text font={11} foregroundStyle={LINK}>复制</Text>
                      <Image systemName="doc.on.doc" font={11} foregroundStyle={LINK} />
                    </HStack>
                  </Button>
                </HStack>
              ))}
            </VStack>
          </VStack>
        ) : null}
      </Section>

      <GlobalTrafficPanel
        countries={traffic.countries}
        totalRequests={traffic.totalRequests}
        loading={traffic.countriesLoading}
        error={traffic.countriesError}
      />

      <AccessRankPanel
        dimension={accessDimension}
        onDimensionChange={handleDimensionChange}
        rows={traffic.rank}
        totalRequests={traffic.totalRequests}
        loading={traffic.rankLoading}
        error={traffic.rankError}
      />

      <SecurityEventsPanel
        events={traffic.events}
        loading={traffic.eventsLoading}
        error={traffic.eventsError}
      />

      {zoneOperationsSection({
        ...operations,
        pendingPause: pendingPaused,
        onRequestPause: next => setPendingPaused(next),
        onConfirmPause: () => {
          const next = pendingPaused
          setPendingPaused(null)
          if (next !== null) void operations.setPaused(next)
        },
        onCancelPause: () => setPendingPaused(null),
      })}

      <Section title="快捷操作">
        <VStack spacing={10} padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
          <HStack
            spacing={12}
            alignment="center"
            padding={14}
            frame={{ maxWidth: "infinity" }}
            background={{ style: BENTO_BG as any, shape: { type: "rect", cornerRadius: 14 } }}
            overlay={<RoundedRectangle cornerRadius={14} stroke={BENTO_BORDER as any} />}
            onTapGesture={() => void handleSetDefaultZone()}
            contentShape="rect"
          >
            <HStack
              frame={{ width: 32, height: 32, alignment: "center" }}
              background={{
                style: (isDefaultZone ? SUCCESS_SOFT : BRAND_SOFT) as any,
                shape: { type: "rect", cornerRadius: 9 },
              }}
            >
              <Image
                systemName={isDefaultZone ? "checkmark.circle.fill" : "star.fill"}
                font={15}
                foregroundStyle={isDefaultZone ? SUCCESS : BRAND}
              />
            </HStack>
            <VStack alignment="leading" spacing={2}>
              <Text font={14} fontWeight="semibold">
                {isDefaultZone ? "当前已是默认域名" : "设为默认域名"}
              </Text>
              <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                {isDefaultZone
                  ? "主控制台与桌面小组件已绑定此域名"
                  : "同步设为首页与桌面小组件的默认监控域名"}
              </Text>
            </VStack>
            <Spacer />
            {!isDefaultZone ? (
              <Image systemName="chevron.right" font={12} foregroundStyle={TEXT_TERTIARY} />
            ) : null}
          </HStack>

          <HStack
            spacing={12}
            alignment="center"
            padding={14}
            frame={{ maxWidth: "infinity" }}
            background={{ style: BENTO_BG as any, shape: { type: "rect", cornerRadius: 14 } }}
            overlay={<RoundedRectangle cornerRadius={14} stroke={BENTO_BORDER as any} />}
            onTapGesture={() => setShowPurgeConfirm(true)}
            contentShape="rect"
          >
            <HStack
              frame={{ width: 32, height: 32, alignment: "center" }}
              background={{ style: WARNING_SOFT as any, shape: { type: "rect", cornerRadius: 9 } }}
            >
              <Image systemName="sparkles" font={15} foregroundStyle={WARNING} />
            </HStack>
            <VStack alignment="leading" spacing={2}>
              <Text font={14} fontWeight="semibold" foregroundStyle={WARNING}>
                清除全部 CDN 缓存
              </Text>
              <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                刷新全球边缘节点缓存，此操作不可撤销
              </Text>
            </VStack>
            <Spacer />
            <Image systemName="chevron.right" font={12} foregroundStyle={TEXT_TERTIARY} />
          </HStack>
        </VStack>
      </Section>
    </List>
  )
}
