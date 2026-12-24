import {
  Button, HStack, Image, List, Picker, Section, Spacer, Text, VStack,
  useEffect, useState,
  type VirtualNode,
} from "scripting"
import {
  listRules, RULE_KIND_DEFS, rulePermissionHint,
  type CFZone, type RuleGroup, type RuleKind,
} from "../API"
import {
  BRAND, LINK, SUCCESS, TEXT_PLACEHOLDER, TEXT_SECONDARY, WARNING,
} from "../core/theme"
import {
  BENTO_CARD_INSET, BENTO_ROW_PROPS, bentoEmptyCard, bentoInfoCard, bentoListCard, kpiTile,
} from "./BentoKit"
import { listLoading, statusBadge, statusBar } from "./DetailKit"
import { LoadingIcon } from "./LoadingIcon"
import { RuleKindView } from "./RuleKindView"
import { getKnownZoneHint, persistZoneSelection, resolveZoneSelection, zoneNameOf } from "./zoneSelection"
import { glassListProps } from "./glass"

function isEnterprise(zone?: CFZone): boolean {
  const id = zone?.plan?.id ?? ""
  const name = zone?.plan?.name ?? ""
  return /enterprise/i.test(id) || /enterprise/i.test(name)
}

export function RulesView(props?: { initialZoneId?: string }): VirtualNode {
  const [zones, setZones] = useState<CFZone[]>([])
  const [currentZoneId, setCurrentZoneId] = useState("")
  const [currentZoneName, setCurrentZoneName] = useState("")
  const [groups, setGroups] = useState<RuleGroup[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")

  const [selectedKind, setSelectedKind] = useState<RuleKind | null>(null)
  const [routeKey, setRouteKey] = useState(0)

  function openKind(kind: RuleKind) {
    setRouteKey(k => k + 1)
    setSelectedKind(kind)
  }

  const currentZone = zones.find(z => z.id === currentZoneId)
  const enterprise = isEnterprise(currentZone)

  function groupOf(kind: RuleKind): RuleGroup | undefined {
    return groups.find(g => g.kind === kind)
  }

  async function loadGroups(zoneId: string) {
    if (!zoneId) {
      setGroups([])
      return
    }
    await Promise.all(
      RULE_KIND_DEFS.map(async def => {
        let nextGroup: RuleGroup
        try {
          nextGroup = await listRules(def.kind, zoneId)
        } catch (e) {
          nextGroup = {
            kind: def.kind,
            rulesetId: null,
            rules: [],
            error: e instanceof Error ? e.message : String(e),
          }
        }
        setGroups(prev => {
          const rest = prev.filter(g => g.kind !== nextGroup.kind)
          return [...rest, nextGroup]
        })
        setLoading(false)
      }),
    )
  }

  async function loadData(silent = false) {
    if (silent) setRefreshing(true)
    else if (groups.length === 0) setLoading(true)
    if (!silent) setStatus("")
    try {
      const hint = await getKnownZoneHint(props?.initialZoneId)
      const selectionPromise = resolveZoneSelection(props?.initialZoneId, { forceRefresh: silent })

      if (hint.zoneId) {
        setCurrentZoneId(hint.zoneId)
        if (hint.zoneName) setCurrentZoneName(hint.zoneName)
        const [selection] = await Promise.all([
          selectionPromise,
          loadGroups(hint.zoneId),
        ])
        setZones(selection.zones)
        setCurrentZoneId(selection.zoneId)
        setCurrentZoneName(selection.zoneName)
        if (selection.zoneId !== hint.zoneId) {
          setGroups([])
          await loadGroups(selection.zoneId)
        }
      } else {
        const { zones: zoneList, zoneId, zoneName } = await selectionPromise
        setZones(zoneList)
        setCurrentZoneId(zoneId)
        setCurrentZoneName(zoneName)
        await loadGroups(zoneId)
      }
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    void loadData()
  }, [])

  async function handleZoneChange(newZoneId: string) {
    const name = zoneNameOf(zones, newZoneId)
    setCurrentZoneId(newZoneId)
    setCurrentZoneName(name)
    setRefreshing(true)
    setStatusType("info")
    setStatus(`正在切换域名：${name}…`)
    try {
      await persistZoneSelection(newZoneId, name)
      await loadGroups(newZoneId)
      setStatusType("success")
      setStatus(`已切换至：${name}`)
    } catch (e) {
      setStatusType("error")
      setStatus(`切换失败：${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setRefreshing(false)
    }
  }

  if (loading && groups.length === 0 && zones.length === 0 && !status) {
    return listLoading({
      text: "加载规则总览…",
      navigationTitle: "规则配置",
    })
  }

  const totalRules = groups.reduce((sum, g) => sum + g.rules.length, 0)
  const activeRules = groups.reduce(
    (sum, g) => sum + g.rules.filter(r => r.enabled !== false).length,
    0,
  )
  const failedGroups = groups.filter(g => g.error)

  return (
    <List
      navigationTitle="规则配置"
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      refreshable={() => loadData(true)}
      navigationDestination={{
        content: selectedKind && currentZoneId ? (
          <RuleKindView
            key={routeKey}
            kind={selectedKind}
            zoneId={currentZoneId}
            zoneName={currentZoneName}
            enterprise={enterprise}
          />
        ) : (
          <VStack />
        ),
        isPresented: selectedKind !== null,
        onChanged: (presented: boolean) => {
          if (!presented) setSelectedKind(null)
        },
      }}
      safeAreaInset={{
        bottom: { spacing: 0, content: statusBar({ text: status, type: statusType }) },
      }}
      toolbar={{
        topBarTrailing: (
          <Button action={() => void loadData(true)} buttonStyle="borderless">
            {refreshing ? (
              <LoadingIcon />
            ) : (
              <Image systemName="arrow.clockwise" font={17} foregroundStyle={LINK} />
            )}
          </Button>
        ),
      }}
    >

      <Section>
        <HStack spacing={10} padding={BENTO_CARD_INSET} frame={{ maxWidth: "infinity" }} {...BENTO_ROW_PROPS}>
          {kpiTile({
            label: "总规则数",
            value: String(totalRules),
            sublabel: `${RULE_KIND_DEFS.length} 类 Ruleset 引擎`,
            systemName: "slider.horizontal.3",
            color: BRAND,
          })}
          {kpiTile({
            label: "已启用",
            value: String(activeRules),
            sublabel: failedGroups.length > 0 ? `${failedGroups.length} 类权限受限` : "全部规则组可访问",
            systemName: "checkmark.circle.fill",
            color: failedGroups.length > 0 ? WARNING : SUCCESS,
          })}
        </HStack>
      </Section>

      {zones.length > 0 ? (
        <Section title="当前域名">
          <Picker
            title="选择域名"
            value={currentZoneId}
            onChanged={(val: string) => handleZoneChange(val)}
            pickerStyle="menu"
          >
            {zones.map(z => (
              <Text key={z.id} tag={z.id}>{z.name}</Text>
            ))}
          </Picker>
          {currentZone?.plan?.name ? (
            <HStack spacing={8}>
              <Text font={12} foregroundStyle={TEXT_SECONDARY}>套餐</Text>
              <Spacer />
              <Text font={12} foregroundStyle={enterprise ? BRAND : TEXT_SECONDARY}>
                {currentZone.plan.name}
              </Text>
            </HStack>
          ) : null}
        </Section>
      ) : null}

      <Section title={`规则类型${totalRules ? ` · 共 ${totalRules} 条` : ""}`}>
        {!currentZoneId ? (
          <VStack {...BENTO_ROW_PROPS}>
            {bentoEmptyCard({
              systemName: "globe",
              title: "请先选择或配置域名",
              subtitle: "需要关联一个 Cloudflare Zone 才能管理规则",
            })}
          </VStack>
        ) : (
          RULE_KIND_DEFS.map(def => {
            const group = groupOf(def.kind)
            const count = group?.rules.length ?? 0
            const activeCount = group?.rules.filter(r => r.enabled !== false).length ?? 0
            const failed = !!group?.error

            return (
              <VStack key={def.kind} {...BENTO_ROW_PROPS}>
                {bentoListCard({
                  systemName: def.icon,
                  color: def.color,
                  title: def.title,
                  subtitle: failed ? "读取失败，进入查看详情" : def.subtitle,
                  trailing: failed ? (
                    <Image systemName="exclamationmark.triangle" font={14} foregroundStyle={WARNING} />
                  ) : count === 0 ? (
                    statusBadge("未配置", TEXT_PLACEHOLDER)
                  ) : (
                    statusBadge(
                      activeCount === count ? `${count} 条` : `${activeCount}/${count} 条`,
                      def.color,
                    )
                  ),
                  showChevron: true,
                  onPress: () => openKind(def.kind),
                })}
              </VStack>
            )
          })
        )}
      </Section>

      {failedGroups.length > 0 ? (
        <Section>
          <VStack {...BENTO_ROW_PROPS}>
            {bentoInfoCard({
              tone: "warning",
              title: "Token 权限提示",
              systemName: "lock.shield",
              lines: [
                `${failedGroups.length} 类规则读取失败，通常是 API Token 缺少对应权限。`,
                `需按类型补上：${failedGroups.map(g => rulePermissionHint(g.kind)).join("、")}`,
              ],
            })}
          </VStack>
        </Section>
      ) : null}

      <Section>
        <VStack {...BENTO_ROW_PROPS}>
          {bentoInfoCard({
            title: "Ruleset Engine 说明",
            lines: [
              "• 所有类型共用 Ruleset Engine，同类规则按列表顺序依次评估。",
              "• 源规则的主机 / Host 头 / SNI 覆写仅 Enterprise 套餐可用，其余套餐仅支持端口修改。",
            ],
          })}
        </VStack>
      </Section>
    </List>
  )
}
