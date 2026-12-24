import {
  Button, HStack, Image, List, Section, Text, VStack,
  useEffect, useMemo, useState,
  type VirtualNode,
} from "scripting"
import { createZone, getCachedZones, listZones, type CFZone } from "../API"
import { loadConfig } from "../core/config"
import {
  BRAND, BRAND_SOFT, DANGER_STRONG, LINK, SUCCESS,
  SURFACE_SUBTLE, TEXT_MUTED, WARNING,
} from "../core/theme"
import {
  BENTO_CARD_INSET, BENTO_ROW_PROPS, bentoEmptyCard, bentoListCard, bentoSearchBar, kpiTile,
} from "./BentoKit"
import { listLoading, statusBadge, statusBar } from "./DetailKit"
import { FormActions, FormField, FormGroupHeader } from "./FormKit"
import { hapticSelect, hapticSuccess, hapticWarning } from "./haptics"
import { LoadingIcon } from "./LoadingIcon"
import { ZoneDetailView, getZoneAvatarColor } from "./ZoneDetailView"
import { zoneStatusColor, zoneStatusText } from "./zoneStatus"
import { glassListProps } from "./glass"

export function ZonesView(): VirtualNode {
  const [zones, setZones] = useState<CFZone[]>([])
  const [defaultZoneId, setDefaultZoneId] = useState<string>("")
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [searchText, setSearchText] = useState("")
  const [showAdd, setShowAdd] = useState(false)
  const [newDomainName, setNewDomainName] = useState("")
  const [submitting, setSubmitting] = useState(false)
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")

  const [selectedZone, setSelectedZone] = useState<CFZone | null>(null)
  const [routeKey, setRouteKey] = useState(0)

  function openZone(zone: CFZone) {
    hapticSelect()
    setRouteKey(k => k + 1)
    setSelectedZone(zone)
  }

  async function load(silent = false) {
    let hasShownData = zones.length > 0
    if (!silent && !hasShownData) {
      const [cached, cfg] = await Promise.all([getCachedZones(), loadConfig()])
      if (cfg?.zoneId) setDefaultZoneId(cfg.zoneId)
      if (cached && cached.length > 0) {
        setZones(cached)
        setLoading(false)
        hasShownData = true
      } else {
        setLoading(true)
      }
    }
    if (hasShownData || silent) {
      setRefreshing(true)
    }
    setStatus("")
    try {
      const [list, cfg] = await Promise.all([
        listZones(silent ? { force: true } : undefined),
        loadConfig(),
      ])
      setZones(list)
      setDefaultZoneId(cfg?.zoneId ?? "")
    } catch (e: any) {
      if (!hasShownData) {
        setStatusType("error")
        setStatus(e?.message || String(e))
      }
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    void load()
  }, [])

  async function handleCreateZone() {
    const name = newDomainName.trim().toLowerCase()
    if (!name) {
      hapticWarning()
      setStatusType("error")
      setStatus("请输入要添加的域名")
      return
    }
    setSubmitting(true)
    try {
      await createZone(name)
      hapticSuccess()
      setNewDomainName("")
      setShowAdd(false)
      setStatusType("success")
      setStatus(`成功添加域名: ${name}`)
      await load(true)
    } catch (e: any) {
      hapticWarning()
      setStatusType("error")
      setStatus(e?.message || String(e))
    } finally {
      setSubmitting(false)
    }
  }

  const filtered = useMemo(() => {
    const q = searchText.trim().toLowerCase()
    if (!q) return zones
    return zones.filter(z =>
      z.name.toLowerCase().includes(q) ||
      Boolean(z.account?.name && z.account.name.toLowerCase().includes(q))
    )
  }, [zones, searchText])

  const totalActive = useMemo(
    () => zones.filter(z => z.status === "active" && !z.paused).length,
    [zones],
  )
  const totalPending = zones.length - totalActive

  if (loading && zones.length === 0 && !status) {
    return listLoading({
      text: "加载域名列表中…",
      navigationTitle: "域名",
      titleDisplayMode: "large",
    })
  }

  return (
    <List
      navigationTitle="域名"
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      listSectionSpacing={14}
      refreshable={() => load(true)}
      navigationDestination={{
        content: selectedZone ? <ZoneDetailView key={routeKey} zone={selectedZone} /> : <VStack />,
        isPresented: selectedZone !== null,
        onChanged: (presented: boolean) => {
          if (!presented) {
            setSelectedZone(null)
            void loadConfig().then(cfg => setDefaultZoneId(cfg?.zoneId ?? ""))
          }
        },
      }}
      safeAreaInset={{
        bottom: {
          spacing: 0,
          content: statusBar({ text: status, type: statusType, onDismiss: () => setStatus("") }),
        },
      }}
      toolbar={{
        topBarTrailing: (
          <HStack spacing={14} buttonStyle="borderless">
            <Button
              action={() => {
                hapticSelect()
                setShowAdd(prev => !prev)
                setStatus("")
              }}
              buttonStyle="borderless"
            >
              <Image
                systemName={showAdd ? "xmark.circle" : "plus.circle"}
                font={17}
                foregroundStyle={showAdd ? DANGER_STRONG : BRAND}
              />
            </Button>
            <Button action={() => void load(true)} buttonStyle="borderless">
              {refreshing ? (
                <LoadingIcon />
              ) : (
                <Image systemName="arrow.clockwise" font={17} foregroundStyle={LINK} />
              )}
            </Button>
          </HStack>
        ),
      }}
    >

      <Section>
        <HStack spacing={10} padding={BENTO_CARD_INSET} frame={{ maxWidth: "infinity" }} {...BENTO_ROW_PROPS}>
          {kpiTile({
            label: "域名总数",
            value: String(zones.length),
            sublabel: "Cloudflare 托管区域",
            systemName: "globe",
            color: BRAND,
          })}
          {kpiTile({
            label: "已启用",
            value: String(totalActive),
            sublabel: totalPending > 0 ? `${totalPending} 个待接入或暂停` : "全部解析生效",
            systemName: "checkmark.shield.fill",
            color: totalPending > 0 ? WARNING : SUCCESS,
          })}
        </HStack>
      </Section>

      <Section>
        <VStack {...BENTO_ROW_PROPS}>
          {bentoSearchBar({
            value: searchText,
            onChanged: setSearchText,
            prompt: "搜索域名或所属账户",
          })}
        </VStack>
      </Section>

      {showAdd ? (
        <Section header={<FormGroupHeader title="添加新域名至 Cloudflare" />}>
          <FormField
            label="域名"
            value={newDomainName}
            onChanged={setNewDomainName}
            prompt="例: example.com"
            mono
          />
          <FormActions
            submitTitle={submitting ? "添加中…" : "确认添加"}
            onSubmit={handleCreateZone}
            onCancel={() => {
              setShowAdd(false)
              setNewDomainName("")
            }}
            systemName="plus.circle.fill"
          />
        </Section>
      ) : null}

      <Section title={`域名列表 (${filtered.length})`}>
        {filtered.length === 0 ? (
          <VStack {...BENTO_ROW_PROPS}>
            {bentoEmptyCard({
              systemName: searchText ? "magnifyingglass" : "globe",
              title: searchText ? "未找到匹配的域名" : "暂无域名",
              subtitle: searchText ? "请尝试调整搜索关键字" : "添加域名后即可管理 DNS、WAF 与流量分析",
              ...(searchText
                ? {
                    actionTitle: "清空搜索",
                    actionIcon: "xmark.circle",
                    onAction: () => setSearchText(""),
                  }
                : {
                    actionTitle: "添加新域名",
                    actionIcon: "plus.circle.fill",
                    onAction: () => setShowAdd(true),
                  }),
            })}
          </VStack>
        ) : (
          filtered.map(zone => {
            const avatarColor = getZoneAvatarColor(zone.name)
            const initial = (zone.name[0] || "D").toUpperCase()
            const planName = zone.plan?.name || "Free"
            const planTag = planName.replace(/\s*Website\s*/i, "").trim() || "Free"
            const isDefault = defaultZoneId !== "" && defaultZoneId === zone.id

            return (
              <VStack key={zone.id} {...BENTO_ROW_PROPS}>
                {bentoListCard({
                  leading: (
                    <HStack
                      frame={{ width: 36, height: 36, alignment: "center" }}
                      background={{ style: avatarColor as any, shape: { type: "rect", cornerRadius: 9 } }}
                    >
                      <Text font={16} fontWeight="bold" foregroundStyle="#FFFFFF">
                        {initial}
                      </Text>
                    </HStack>
                  ),
                  title: zone.name,
                  badges: (
                    <HStack spacing={4} alignment="center">
                      {isDefault ? (
                        <HStack
                          spacing={3}
                          padding={{ top: 2, bottom: 2, leading: 6, trailing: 6 }}
                          background={{ style: BRAND_SOFT as any, shape: "capsule" }}
                        >
                          <Image systemName="star.fill" font={8} foregroundStyle={BRAND} />
                          <Text font={10} fontWeight="semibold" foregroundStyle={BRAND}>
                            默认
                          </Text>
                        </HStack>
                      ) : null}
                      <HStack
                        padding={{ top: 2, bottom: 2, leading: 6, trailing: 6 }}
                        background={{ style: SURFACE_SUBTLE as any, shape: "capsule" }}
                      >
                        <Text font={10} fontWeight="semibold" foregroundStyle={TEXT_MUTED}>
                          {planTag}
                        </Text>
                      </HStack>
                    </HStack>
                  ),
                  subtitle: zone.account?.name || "Cloudflare 托管区域",
                  trailing: statusBadge(
                    zoneStatusText(zone.status, zone.paused),
                    zoneStatusColor(zone.status, zone.paused),
                  ),
                  showChevron: true,
                  onPress: () => openZone(zone),
                })}
              </VStack>
            )
          })
        )}
      </Section>
    </List>
  )
}
