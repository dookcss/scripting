import {
  Annotation, Button, HStack, Image, Map, Picker, RoundedRectangle,
  Section, Spacer, Text, VStack, useState,
  type VirtualNode,
} from "scripting"
import {
  accessDimensionLabel, isBlockingAction, isChallengeAction,
  securityActionLabel, securitySourceLabel,
  type AccessDimension, type AccessRankItem, type SecurityEvent,
} from "../API"
import {
  BENTO_BG, BENTO_BORDER, BRAND, DANGER, DANGER_SOFT, INFO, INFO_SOFT, LINK,
  SKELETON_FILL_SOFT, SUCCESS, SUCCESS_SOFT, TEXT_PLACEHOLDER, TEXT_SECONDARY,
  TEXT_TERTIARY, WARNING, WARNING_SOFT,
  type ColorToken,
} from "../core/theme"
import {
  BENTO_CARD_INSET, BENTO_ROW_PROPS, bentoEmptyCard, bentoInfoCard, bentoSearchBar,
} from "./BentoKit"
import { countryGeo, countryLabel } from "./countryGeo"
import { formatDateCompact } from "./DetailKit"
import { hapticSelect } from "./haptics"
import { formatCount } from "../core/usageLimits"
import { LoadingIcon } from "./LoadingIcon"

const CARD_RADIUS = 16

export function relativeTimeText(iso: string): string {
  if (!iso) return "—"
  const then = new Date(iso).getTime()
  if (!Number.isFinite(then)) return "—"
  const diffMs = Date.now() - then
  if (diffMs < 0) return "刚刚"
  const minutes = Math.floor(diffMs / 60000)
  if (minutes < 1) return "刚刚"
  if (minutes < 60) return `${minutes} 分钟前`
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return `${hours} 小时前`
  const days = Math.floor(hours / 24)
  if (days < 30) return `${days} 天前`
  return formatDateCompact(iso)
}

function eventActionTone(action: string): { color: ColorToken; bg: ColorToken } {
  if (isBlockingAction(action)) return { color: DANGER, bg: DANGER_SOFT }
  if (isChallengeAction(action)) return { color: WARNING, bg: WARNING_SOFT }
  if (action === "allow" || action === "bypass") return { color: SUCCESS, bg: SUCCESS_SOFT }
  return { color: INFO, bg: INFO_SOFT }
}

function microBadge(text: string, color: ColorToken, bg: ColorToken): VirtualNode {
  return (
    <HStack
      padding={{ top: 2, bottom: 2, leading: 6, trailing: 6 }}
      background={{ style: bg as any, shape: "capsule" }}
    >
      <Text font={10} fontWeight="semibold" foregroundStyle={color as any} lineLimit={1}>
        {text}
      </Text>
    </HStack>
  )
}

function cardShell(
  children: VirtualNode,
  radius = CARD_RADIUS,
  onTap?: () => void,
): VirtualNode {
  return (
    <VStack
      alignment="leading"
      spacing={0}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      background={{
        style: BENTO_BG as any,
        shape: { type: "rect", cornerRadius: radius },
      }}
      overlay={<RoundedRectangle cornerRadius={radius} stroke={BENTO_BORDER as any} />}
      {...(onTap ? { onTapGesture: onTap, contentShape: "rect" } : {})}
    >
      {children}
    </VStack>
  )
}

const WORLD_REGION = {
  center: { latitude: 22, longitude: 12 },
  span: { latitudeDelta: 130, longitudeDelta: 340 },
}

function bubbleDiameter(count: number, maxCount: number): number {
  if (maxCount <= 0) return 18
  const ratio = Math.max(0, Math.min(1, count / maxCount))
  return Math.round(18 + 30 * Math.sqrt(ratio))
}

export function globalTrafficSection(props: {
  countries: AccessRankItem[]
  totalRequests?: number
  loading: boolean
  error: string
}): VirtualNode {
  const { countries, loading, error } = props
  const maxCount = countries.reduce((m, c) => Math.max(m, c.count), 0)
  const mapped = countries
    .map(item => ({ item, geo: countryGeo(item.key) }))
    .filter(entry => entry.geo != null)

  if (error) {
    return (
      <Section title="全球流量分布">
        <VStack padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
          {bentoInfoCard({
            tone: "warning",
            title: "流量分布不可用",
            systemName: "info.circle.fill",
            lines: [error],
          })}
        </VStack>
      </Section>
    )
  }

  if (loading && countries.length === 0) {
    return (
      <Section title="全球流量分布">
        <VStack padding={BENTO_CARD_INSET} spacing={10} {...BENTO_ROW_PROPS}>
          <VStack
            frame={{ maxWidth: "infinity", minHeight: 200, maxHeight: 200 }}
            background={{ style: SKELETON_FILL_SOFT as any, shape: { type: "rect", cornerRadius: CARD_RADIUS } }}
          />
        </VStack>
      </Section>
    )
  }

  if (countries.length === 0 || mapped.length === 0) {
    return (
      <Section title="全球流量分布">
        <VStack padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
          {bentoEmptyCard({
            systemName: "globe.asia.australia.fill",
            title: "该时段暂无访问",
            subtitle: "切换时间范围或等待新的请求进入",
          })}
        </VStack>
      </Section>
    )
  }

  return (
    <Section title="全球流量分布">
      <VStack padding={BENTO_CARD_INSET} spacing={10} {...BENTO_ROW_PROPS}>
        {cardShell(
          <Map
            initialCameraPosition={MapCameraPosition.region(WORLD_REGION)}
            frame={{ maxWidth: "infinity", minHeight: 200, maxHeight: 200 }}
            clipShape={{ type: "rect", cornerRadius: CARD_RADIUS } as any}
          >
            {mapped.map(entry => {
              const diameter = bubbleDiameter(entry.item.count, maxCount)
              return (
                <Annotation
                  key={`bubble-${entry.item.key}`}
                  coordinate={{
                    latitude: entry.geo!.latitude,
                    longitude: entry.geo!.longitude,
                  }}
                  anchor="center"
                >
                  <VStack
                    alignment="center"
                    frame={{ width: diameter, height: diameter }}
                    background={{ style: "rgba(249,115,22,0.68)", shape: "circle" }}
                  >
                    <Text
                      font={diameter >= 34 ? 10 : 8}
                      fontWeight="bold"
                      foregroundStyle="white"
                      lineLimit={1}
                    >
                      {entry.item.key.toUpperCase()}
                    </Text>
                  </VStack>
                </Annotation>
              )
            })}
          </Map>,
        )}
      </VStack>
    </Section>
  )
}

function statusTone(code: string): ColorToken {
  const n = Number(code)
  if (!Number.isFinite(n)) return TEXT_SECONDARY
  if (n >= 500) return DANGER
  if (n === 101) return TEXT_SECONDARY
  if (n >= 400) return WARNING
  if (n >= 300) return INFO
  return SUCCESS
}

function formatCountryCode(code: string): string {
  const normalized = String(code ?? "").trim().toUpperCase()
  return normalized || "—"
}

function formatSharePercent(share: number): string {
  return `${(share * 100).toFixed(share >= 0.1 ? 0 : 1)}%`
}

export function accessRankSection(props: {
  dimension: AccessDimension
  onDimensionChange: (next: AccessDimension) => void
  rows: AccessRankItem[]
  totalRequests?: number
  showCountryName?: boolean
  onToggleCountryDisplay?: () => void
  loading: boolean
  error: string
}): VirtualNode {
  const { dimension, rows, loading, error } = props
  const showCountryName = Boolean(props.showCountryName)
  const totalRequests = props.totalRequests ?? 0
  const maxCount = rows.reduce((m, r) => Math.max(m, r.count), 0)
  const isCountryClickable = dimension === "country" && Boolean(props.onToggleCountryDisplay)

  return (
    <Section title="访问明细">
      <Picker
        title="统计维度"
        value={dimension}
        onChanged={props.onDimensionChange as any}
        pickerStyle="segmented"
        {...BENTO_ROW_PROPS}
      >
        <Text tag="country">国家/地区</Text>
        <Text tag="status">状态码</Text>
        <Text tag="path">路径</Text>
        <Text tag="host">主机名</Text>
      </Picker>

      <VStack padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
        {error ? (
          bentoInfoCard({
            tone: "warning",
            title: `${accessDimensionLabel(dimension)}不可用`,
            systemName: "info.circle.fill",
            lines: [error],
          })
        ) : loading && rows.length === 0 ? (
          <HStack spacing={8} padding={16} frame={{ maxWidth: "infinity", alignment: "leading" }}>
            <LoadingIcon />
            <Text font={12} foregroundStyle={TEXT_SECONDARY}>统计中…</Text>
          </HStack>
        ) : rows.length === 0 ? (
          bentoEmptyCard({
            systemName: "chart.bar.xaxis",
            title: "该时段暂无访问记录",
            subtitle: "换一个时间范围再试",
          })
        ) : cardShell(
          <VStack
            alignment="leading"
            spacing={0}
            padding={{ top: 6, bottom: 6 }}
            frame={{ maxWidth: "infinity" }}
          >
            {rows.map((row, idx) => {
              const ratio = maxCount > 0 ? row.count / maxCount : 0
              const share = totalRequests > 0 ? row.count / totalRequests : 0
              const label = dimension === "country"
                ? (showCountryName ? countryLabel(row.key) : formatCountryCode(row.key))
                : row.key
              const tone = dimension === "status" ? statusTone(row.key) : BRAND
              const useMonospaced = dimension === "path"
                || dimension === "host"
                || (dimension === "country" && !showCountryName)
              return (
                <VStack
                  key={`${dimension}-${row.key}-${idx}`}
                  alignment="leading"
                  spacing={5}
                  padding={{ top: 8, bottom: 8, leading: 14, trailing: 14 }}
                  frame={{ maxWidth: "infinity", alignment: "leading" }}
                >
                  <HStack spacing={8} alignment="center" frame={{ maxWidth: "infinity" }}>
                    <Text
                      font={dimension === "path" || dimension === "host" ? 12 : 14}
                      fontWeight="medium"
                      fontDesign={useMonospaced ? "monospaced" : "default"}
                      lineLimit={1}
                      frame={{ maxWidth: "infinity", alignment: "leading" }}
                    >
                      {label}
                    </Text>
                    <Text font={13} fontWeight="semibold" fontDesign="rounded" monospacedDigit foregroundStyle={tone as any}>
                      {formatCount(row.count)}
                    </Text>
                  </HStack>
                  <HStack spacing={6} alignment="center">
                    <VStack
                      frame={{ width: Math.max(6, Math.round(ratio * 100)), height: 4 }}
                      background={{ style: tone as any, shape: "capsule" }}
                      opacity={0.85}
                    />
                    {dimension === "country" && totalRequests > 0 ? (
                      <Text font={10} foregroundStyle={TEXT_TERTIARY} monospacedDigit>
                        {formatSharePercent(share)}
                      </Text>
                    ) : null}
                  </HStack>
                </VStack>
              )
            })}
          </VStack>,
          CARD_RADIUS,
          isCountryClickable ? props.onToggleCountryDisplay : undefined,
        )}
      </VStack>
    </Section>
  )
}

function matchSecurityEvent(event: SecurityEvent, terms: string[]): boolean {
  if (terms.length === 0) return true
  const haystack = [
    event.clientRequestHTTPHost,
    event.clientRequestPath,
    `${event.clientRequestHTTPHost}${event.clientRequestPath}`,
    event.clientIP,
    event.clientCountryName,
    countryLabel(event.clientCountryName),
    event.action,
    securityActionLabel(event.action),
    event.source,
    securitySourceLabel(event.source),
    event.rayName,
    event.description,
    event.userAgent,
    event.ruleId,
  ]
    .filter(Boolean)
    .join(" ")
    .toLowerCase()
  return terms.every(term => haystack.includes(term))
}

export function securityEventsSection(props: {
  events: SecurityEvent[]
  loading: boolean
  error: string
  searchOpen?: boolean
  searchQuery?: string
  onToggleSearch?: () => void
  onSearchChange?: (query: string) => void
}): VirtualNode {
  const { events, loading, error } = props
  const searchOpen = Boolean(props.searchOpen)
  const searchQuery = props.searchQuery ?? ""
  const terms = searchQuery.trim().toLowerCase().split(/\s+/).filter(Boolean)
  const filteredEvents = terms.length > 0
    ? events.filter(event => matchSecurityEvent(event, terms))
    : events
  const hasSearch = Boolean(props.onToggleSearch && props.onSearchChange)

  const sectionHeader = (
    <HStack spacing={6} alignment="center" frame={{ maxWidth: "infinity" }}>
      <Text font={13} fontWeight="medium" foregroundStyle={TEXT_SECONDARY}>
        {terms.length > 0 ? `安全事件 (${filteredEvents.length}/${events.length})` : "安全事件"}
      </Text>
      <Spacer />
      {hasSearch && !error && events.length > 0 ? (
        <Button action={props.onToggleSearch!} buttonStyle="borderless">
          <HStack
            spacing={4}
            alignment="center"
            padding={{ top: 4, bottom: 4, leading: 8, trailing: 8 }}
            background={{ style: (searchOpen ? INFO_SOFT : BENTO_BG) as any, shape: "capsule" }}
          >
            <Image
              systemName={searchOpen ? "xmark" : "magnifyingglass"}
              font={12}
              foregroundStyle={searchOpen ? INFO : TEXT_SECONDARY}
            />
          </HStack>
        </Button>
      ) : null}
    </HStack>
  )

  if (error) {
    return (
      <Section title="安全事件">
        <VStack padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
          {bentoInfoCard({
            tone: "warning",
            title: "安全事件不可用",
            systemName: "shield.slash.fill",
            lines: [error],
          })}
        </VStack>
      </Section>
    )
  }

  if (loading && events.length === 0) {
    return (
      <Section title="安全事件">
        <VStack padding={BENTO_CARD_INSET} spacing={10} {...BENTO_ROW_PROPS}>
          {[0, 1, 2].map(idx => (
            <VStack
              key={idx}
              spacing={8}
              padding={14}
              frame={{ maxWidth: "infinity", alignment: "leading" }}
              background={{ style: BENTO_BG as any, shape: { type: "rect", cornerRadius: 14 } }}
              overlay={<RoundedRectangle cornerRadius={14} stroke={BENTO_BORDER as any} />}
            >
              <HStack spacing={8}>
                <VStack frame={{ width: 46, height: 14 }} background={{ style: SKELETON_FILL_SOFT as any, shape: "capsule" }} />
                <VStack frame={{ width: 74, height: 12 }} background={{ style: SKELETON_FILL_SOFT as any, shape: { type: "rect", cornerRadius: 4 } }} />
              </HStack>
              <VStack frame={{ width: 180, height: 12 }} background={{ style: SKELETON_FILL_SOFT as any, shape: { type: "rect", cornerRadius: 4 } }} />
            </VStack>
          ))}
        </VStack>
      </Section>
    )
  }

  if (events.length === 0) {
    return (
      <Section title="安全事件">
        <VStack padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
          {bentoEmptyCard({
            systemName: "shield.checkerboard",
            title: "该时段没有安全事件",
            subtitle: "没有规则触发拦截或质询",
          })}
        </VStack>
      </Section>
    )
  }

  return (
    <Section header={sectionHeader}>
      {searchOpen && props.onSearchChange ? (
        <VStack {...BENTO_ROW_PROPS}>
          {bentoSearchBar({
            value: searchQuery,
            onChanged: props.onSearchChange,
            prompt: "搜索路径、IP、地区、规则或 Ray ID…",
          })}
        </VStack>
      ) : null}

      {filteredEvents.length === 0 ? (
        <VStack padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
          {bentoEmptyCard({
            systemName: "magnifyingglass",
            title: "没有匹配的安全事件",
            subtitle: "尝试更换关键词，或用空格分隔多个条件",
            actionTitle: "清空搜索",
            actionIcon: "xmark.circle",
            onAction: () => {
              hapticSelect()
              props.onSearchChange?.("")
            },
          })}
        </VStack>
      ) : (
        <VStack padding={BENTO_CARD_INSET} spacing={10} {...BENTO_ROW_PROPS}>
          {filteredEvents.map((event, idx) => {
            const tone = eventActionTone(event.action)
            const path = `${event.clientRequestHTTPHost}${event.clientRequestPath}`
            return (
              <VStack
                key={`${event.rayName || event.datetime}-${idx}`}
                alignment="leading"
                spacing={7}
                padding={14}
                frame={{ maxWidth: "infinity", alignment: "leading" }}
                background={{ style: BENTO_BG as any, shape: { type: "rect", cornerRadius: 14 } }}
                overlay={<RoundedRectangle cornerRadius={14} stroke={BENTO_BORDER as any} />}
              >
                <HStack spacing={6} alignment="center">
                  {microBadge(securityActionLabel(event.action), tone.color, tone.bg)}
                  <Text font={11} foregroundStyle={TEXT_SECONDARY} lineLimit={1}>
                    {securitySourceLabel(event.source)}
                  </Text>
                  <Spacer />
                  <Text font={11} foregroundStyle={TEXT_TERTIARY}>
                    {relativeTimeText(event.datetime)}
                  </Text>
                </HStack>

                <Text
                  font={13}
                  fontWeight="medium"
                  fontDesign="monospaced"
                  lineLimit={2}
                  frame={{ maxWidth: "infinity", alignment: "leading" }}
                >
                  {path || "—"}
                </Text>

                <HStack spacing={8} alignment="center">
                  <HStack spacing={4} alignment="center">
                    <Image systemName="mappin.and.ellipse" font={10} foregroundStyle={TEXT_TERTIARY} />
                    <Text font={11} foregroundStyle={TEXT_SECONDARY} lineLimit={1}>
                      {`${event.clientIP} · ${countryLabel(event.clientCountryName)}`}
                    </Text>
                  </HStack>
                  <Spacer />
                  {event.rayName ? (
                    <Text font={10} fontDesign="monospaced" foregroundStyle={TEXT_PLACEHOLDER} lineLimit={1}>
                      {event.rayName}
                    </Text>
                  ) : null}
                </HStack>

                {event.description ? (
                  <Text font={11} foregroundStyle={TEXT_TERTIARY} lineLimit={2}>
                    {event.description}
                  </Text>
                ) : null}
              </VStack>
            )
          })}
        </VStack>
      )}
    </Section>
  )
}

export function GlobalTrafficPanel(props: {
  countries: AccessRankItem[]
  totalRequests?: number
  loading: boolean
  error: string
}): VirtualNode {
  return globalTrafficSection(props)
}

export function AccessRankPanel(props: {
  dimension: AccessDimension
  onDimensionChange: (next: AccessDimension) => void
  rows: AccessRankItem[]
  totalRequests?: number
  loading: boolean
  error: string
}): VirtualNode {
  const [showCountryName, setShowCountryName] = useState(false)
  return accessRankSection({
    ...props,
    showCountryName,
    onToggleCountryDisplay: () => {
      hapticSelect()
      setShowCountryName(prev => !prev)
    },
  })
}

export function SecurityEventsPanel(props: {
  events: SecurityEvent[]
  loading: boolean
  error: string
}): VirtualNode {
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchQuery, setSearchQuery] = useState("")

  const toggleSearch = () => {
    hapticSelect()
    setSearchOpen(prev => {
      if (prev) setSearchQuery("")
      return !prev
    })
  }

  return securityEventsSection({
    ...props,
    searchOpen,
    searchQuery,
    onToggleSearch: toggleSearch,
    onSearchChange: setSearchQuery,
  })
}
