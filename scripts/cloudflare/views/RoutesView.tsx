import {
  Button, HStack, Image, List, Picker, Section, Text, VStack,
  useEffect, useState,
  type VirtualNode,
} from "scripting"
import {
  createRoute, deleteCustomDomain, deleteRoute, listCustomDomains, listRoutes, putCustomDomain,
  type CFZone, type CustomDomain, type Route,
} from "../API"
import { BRAND, INFO, LINK, SUCCESS } from "../core/theme"
import {
  BENTO_CARD_INSET, BENTO_ROW_PROPS, bentoEmptyCard, bentoListCard, kpiTile,
} from "./BentoKit"
import { listLoading, statusBadge, statusBar } from "./DetailKit"
import { FormActions, FormField, FormGroupHeader } from "./FormKit"
import { LoadingIcon } from "./LoadingIcon"
import { getKnownZoneHint, persistZoneSelection, resolveZoneSelection, zoneNameOf } from "./zoneSelection"
import { glassListProps } from "./glass"

type PendingRemoval =
  | { kind: "custom_domain"; id: string; label: string; service: string }
  | { kind: "route"; id: string; label: string; service: string }

export function RoutesView(props?: { initialZoneId?: string }): VirtualNode {
  const [routes, setRoutes] = useState<Route[]>([])
  const [customDomains, setCustomDomains] = useState<CustomDomain[]>([])
  const [zones, setZones] = useState<CFZone[]>([])
  const [currentZoneId, setCurrentZoneId] = useState("")
  const [currentZoneName, setCurrentZoneName] = useState("")
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [showCreate, setShowCreate] = useState(false)

  const [bindType, setBindType] = useState<"custom_domain" | "zone_route">("custom_domain")
  const [newPattern, setNewPattern] = useState("")
  const [newScript, setNewScript] = useState("")
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")
  const [pendingRemoval, setPendingRemoval] = useState<PendingRemoval | null>(null)
  const [showRemoveConfirm, setShowRemoveConfirm] = useState(false)

  async function loadData(silent = false) {
    if (!silent && routes.length === 0 && customDomains.length === 0) {
      setLoading(true)
    } else {
      setRefreshing(true)
    }
    setStatus("")
    try {
      const hint = await getKnownZoneHint(props?.initialZoneId)
      if (hint.zoneId) {
        setCurrentZoneId(hint.zoneId)
        if (hint.zoneName) setCurrentZoneName(hint.zoneName)
      }

      const selectionPromise = resolveZoneSelection(props?.initialZoneId, { forceRefresh: silent })
      const domainsPromise = listCustomDomains()
        .then(list => setCustomDomains(list))
        .catch(() => {})
      const hintRoutesPromise = hint.zoneId
        ? listRoutes(hint.zoneId)
            .then(list => setRoutes(list ?? []))
            .catch(() => {})
        : Promise.resolve()

      const [selection] = await Promise.all([selectionPromise, domainsPromise, hintRoutesPromise])
      const { zones: zoneList, zoneId: activeZoneId, zoneName: activeZoneName } = selection

      setZones(zoneList)
      setCurrentZoneId(activeZoneId)
      setCurrentZoneName(activeZoneName)

      if (activeZoneId && activeZoneId !== hint.zoneId) {
        const routeList = await listRoutes(activeZoneId).catch(() => [])
        setRoutes(routeList ?? [])
      } else if (!activeZoneId) {
        setRoutes([])
      }
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      setStatusType("error")
      setStatus(msg)
    } finally {
      setLoading(false)
      setRefreshing(false)
    }
  }

  useEffect(() => {
    void loadData()
  }, [])

  if (loading && routes.length === 0 && customDomains.length === 0 && zones.length === 0 && !status) {
    return listLoading({
      text: "加载路由绑定…",
      navigationTitle: "路由映射",
    })
  }

  async function handleZoneChange(newZoneId: string) {
    const name = zoneNameOf(zones, newZoneId)
    setCurrentZoneId(newZoneId)
    setCurrentZoneName(name)
    setLoading(true)
    setStatusType("info")
    setStatus(`正在切换域名: ${name}…`)
    try {
      await persistZoneSelection(newZoneId, name)
      const list = await listRoutes(newZoneId).catch(() => [])
      setRoutes(list ?? [])
      setStatusType("success")
      setStatus(`已成功切换至: ${name}`)
    } catch (e) {
      setStatusType("error")
      setStatus(`切换域名失败: ${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setLoading(false)
    }
  }

  async function handleCreate() {
    const pattern = newPattern.trim()
    const script = newScript.trim()
    if (!pattern || !script) {
      setStatusType("error")
      setStatus("请输入域名/Pattern 和 Worker 脚本名")
      return
    }

    setLoading(true)
    try {
      if (bindType === "custom_domain") {
        await putCustomDomain(pattern, script, currentZoneId || undefined)
        setStatusType("success")
        setStatus(`已绑定自定义域名: ${pattern} → ${script}`)
      } else {
        if (!currentZoneId) {
          setStatusType("error")
          setStatus("绑定路由需先选择可用域名")
          return
        }
        await createRoute(pattern, script, currentZoneId)
        setStatusType("success")
        setStatus(`已添加路由: ${pattern} → ${script}`)
      }
      setNewPattern("")
      setNewScript("")
      setShowCreate(false)
      await loadData()
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  function requestRemoval(target: PendingRemoval) {
    setPendingRemoval(target)
    setShowRemoveConfirm(true)
  }

  async function performRemoval() {
    const target = pendingRemoval
    setShowRemoveConfirm(false)
    setPendingRemoval(null)
    if (!target) return
    try {
      if (target.kind === "custom_domain") {
        await deleteCustomDomain(target.id)
        setStatusType("success")
        setStatus(`已解绑自定义域名: ${target.label}`)
      } else {
        if (!currentZoneId) return
        await deleteRoute(target.id, currentZoneId)
        setStatusType("success")
        setStatus(`已删除路由规则: ${target.label}`)
      }
      await loadData(true)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    }
  }

  const currentZoneDomains = currentZoneName
    ? customDomains.filter(cd => cd.zone_name === currentZoneName || cd.hostname.endsWith(currentZoneName))
    : customDomains

  return (
    <List
      navigationTitle="路由映射"
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      refreshable={() => loadData(true)}
      safeAreaInset={{
        bottom: { spacing: 0, content: statusBar({ text: status, type: statusType }) },
      }}
      toolbar={{
        topBarTrailing: (
          <HStack spacing={10} buttonStyle="borderless">
            <Button
              action={() => {
                setShowCreate(!showCreate)
                setStatus("")
              }}
              buttonStyle="borderless"
            >
              <Image
                systemName={showCreate ? "xmark.circle" : "plus.circle"}
                font={17}
                foregroundStyle={SUCCESS}
              />
            </Button>
            <Button action={() => void loadData(true)} buttonStyle="borderless">
              {refreshing ? (
                <LoadingIcon />
              ) : (
                <Image systemName="arrow.clockwise" font={17} foregroundStyle={LINK} />
              )}
            </Button>
          </HStack>
        ),
      }}
      confirmationDialog={{
        title: pendingRemoval?.kind === "route" ? "确认删除路由规则" : "确认解绑自定义域名",
        titleVisibility: "visible",
        isPresented: showRemoveConfirm,
        onChanged: (v: boolean) => {
          setShowRemoveConfirm(v)
          if (!v) setPendingRemoval(null)
        },
        message: (
          <Text>
            {pendingRemoval
              ? pendingRemoval.kind === "route"
                ? `将删除路由规则：\n${pendingRemoval.label}\n→ ${pendingRemoval.service}\n\n该 Pattern 的请求将不再进入 Worker。`
                : `将解绑自定义域名：\n${pendingRemoval.label}\n→ ${pendingRemoval.service}\n\n域名将停止指向该 Worker。`
              : "确认执行此操作？"}
          </Text>
        ),
        actions: (
          <>
            <Button
              title={pendingRemoval?.kind === "route" ? "删除" : "解绑"}
              role="destructive"
              action={performRemoval}
            />
            <Button
              title="取消"
              role="cancel"
              action={() => {
                setShowRemoveConfirm(false)
                setPendingRemoval(null)
              }}
            />
          </>
        ),
      }}
    >

      <Section>
        <HStack spacing={10} padding={BENTO_CARD_INSET} frame={{ maxWidth: "infinity" }} {...BENTO_ROW_PROPS}>
          {kpiTile({
            label: "自定义域名",
            value: String(currentZoneDomains.length),
            sublabel: currentZoneName || "Worker 独立绑定",
            systemName: "globe",
            color: SUCCESS,
          })}
          {kpiTile({
            label: "匹配路由",
            value: String(routes.length),
            sublabel: "URL Pattern 规则",
            systemName: "arrow.triangle.branch",
            color: INFO,
          })}
        </HStack>
      </Section>

      {zones.length > 0 ? (
        <Section title="当前域名">
          <Picker
            title="选择绑定域名"
            value={currentZoneId}
            onChanged={(val: string) => handleZoneChange(val)}
            pickerStyle="menu"
          >
            {zones.map(z => (
              <Text key={z.id} tag={z.id}>{z.name}</Text>
            ))}
          </Picker>
        </Section>
      ) : null}

      {showCreate ? (
        <Section header={<FormGroupHeader title="新增域名绑定 / 路由规则" />}>
          <Picker
            title="绑定模式"
            value={bindType}
            onChanged={(v: string) => setBindType(v as any)}
          >
            <Text tag="custom_domain">自定义域名</Text>
            <Text tag="zone_route">URL 匹配规则 (Pattern)</Text>
          </Picker>
          <FormField
            label={bindType === "custom_domain" ? "完整域名" : "URL 匹配规则 (Pattern)"}
            value={newPattern}
            onChanged={setNewPattern}
            prompt={bindType === "custom_domain" ? "如 sub.example.com" : "如 example.com/* 或 sub.domain/*"}
            mono
          />
          <FormField
            label="目标 Worker 函数名称"
            value={newScript}
            onChanged={setNewScript}
            prompt="输入部署的 Worker 脚本名"
            mono
          />
          <FormActions
            submitTitle="确认添加/绑定"
            onSubmit={handleCreate}
            onCancel={() => setShowCreate(false)}
            systemName="link.badge.plus"
          />
        </Section>
      ) : null}

      <Section title={`自定义域名 (${currentZoneDomains.length})`}>
        {currentZoneDomains.length === 0 ? (
          <VStack {...BENTO_ROW_PROPS}>
            {bentoEmptyCard({
              systemName: "globe",
              title: "暂无自定义域名绑定",
              subtitle: "左滑已绑定卡片可解绑，点击右上角 + 添加绑定",
            })}
          </VStack>
        ) : (
          currentZoneDomains.map(cd => (
            <VStack
              key={cd.id}
              {...BENTO_ROW_PROPS}
              trailingSwipeActions={{
                allowsFullSwipe: false,
                actions: [
                  <Button
                    title="解绑"
                    role="destructive"
                    systemImage="trash"
                    action={() =>
                      requestRemoval({
                        kind: "custom_domain",
                        id: cd.id,
                        label: cd.hostname,
                        service: cd.service,
                      })
                    }
                  />,
                ],
              }}
            >
              {bentoListCard({
                systemName: "globe",
                color: SUCCESS,
                title: cd.hostname,
                badges: statusBadge(cd.service, BRAND),
                subtitle: "Worker 自定义域名绑定",
              })}
            </VStack>
          ))
        )}
      </Section>

      <Section title={`匹配路由 (${routes.length})`}>
        {routes.length === 0 ? (
          <VStack {...BENTO_ROW_PROPS}>
            {bentoEmptyCard({
              systemName: "arrow.triangle.branch",
              title: "暂无路由规则",
              subtitle: "通过 URL Pattern 将特定路径分发至目标 Worker",
            })}
          </VStack>
        ) : (
          routes.map(r => (
            <VStack
              key={r.id}
              {...BENTO_ROW_PROPS}
              trailingSwipeActions={{
                allowsFullSwipe: false,
                actions: [
                  <Button
                    title="删除"
                    role="destructive"
                    systemImage="trash"
                    action={() =>
                      requestRemoval({
                        kind: "route",
                        id: r.id,
                        label: r.pattern,
                        service: r.script ?? "(未绑定)",
                      })
                    }
                  />,
                ],
              }}
            >
              {bentoListCard({
                systemName: "arrow.triangle.branch",
                color: INFO,
                title: r.pattern,
                badges: r.script
                  ? statusBadge(r.script, BRAND)
                  : statusBadge("未绑定", INFO),
                subtitle: "Zone URL 匹配路由",
              })}
            </VStack>
          ))
        )}
      </Section>
    </List>
  )
}
