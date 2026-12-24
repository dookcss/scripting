import {
  List, Text, Button, Section, HStack, VStack, Image, Spacer, Picker, Toggle, ProgressView, Navigation,
  useState, useEffect, useRef,
  type VirtualNode,
} from "scripting"
import {
  getWorker, deleteWorker, listRoutes, getWorkersDevDomain, setWorkersDevEnabled, listCustomDomains,
  putCustomDomain, createRoute, deleteCustomDomain, deleteRoute, getWorkerCodeDeploymentRestriction, updateWorkerCode,
  type WorkerDetail, type WorkersDevDomain, type Route, type CustomDomain, type CFZone,
} from "../API"
import { resolveZoneSelection, zoneNameOf, persistZoneSelection } from "./zoneSelection"
import { EditorView } from "./EditorView"
import { SecretsView } from "./SecretsView"
import { WorkerSourcePreview } from "./WorkerSourcePreview"
import { WorkerSourceView } from "./WorkerSourceView"
import { WorkerDeploymentsView } from "./WorkerDeploymentsView"
import { WorkerTailView } from "./WorkerTailView"
import { FormActions, FormField, FormStatus } from "./FormKit"
import {
  BENTO_CARD_INSET, BENTO_ROW_PROPS, bentoEntryCard, detailBannerCard, featuredEntryCard, kpiTile,
} from "./BentoKit"
import {
  formatDate, iconBadge, listLoading, shortId, statusBar, statusBadge,
} from "./DetailKit"
import { formatBytes } from "../core/usageLimits"
import {
  BRAND, HUE_PURPLE, HUE_SKY, INFO, SUCCESS, TEXT_SECONDARY, WARNING,
} from "../core/theme"
import { glassListProps } from "./glass"

type BoundRoute = Route & { zone_id?: string; zone_name?: string }
type WorkerSubRoute = "deployments" | "secrets" | "source" | "tail"

type ConfirmAction =
  | { kind: "unbind_domain"; id: string; label: string }
  | { kind: "unbind_route"; id: string; label: string; zoneId: string }
  | { kind: "delete_worker" }

function truncateValue(s: string, max = 28): string {
  if (!s) return ""
  if (s.length <= max) return s
  return s.slice(0, max - 1) + "…"
}

function bindingIcon(type: string): string {
  switch (type) {
    case "plain_text":
      return "textformat"
    case "secret_text":
      return "key.fill"
    case "kv_namespace":
      return "server.rack"
    case "r2_bucket":
      return "externaldrive.fill"
    case "d1":
      return "cylinder.split.1x2"
    case "assets":
      return "folder.fill"
    case "service":
      return "arrow.left.arrow.right"
    default:
      return "link"
  }
}

function bindingIconColor(type: string): any {
  switch (type) {
    case "secret_text":
      return WARNING
    case "plain_text":
      return INFO
    case "kv_namespace":
      return HUE_PURPLE
    case "d1":
      return SUCCESS
    case "r2_bucket":
      return HUE_SKY
    case "assets":
      return BRAND
    default:
      return TEXT_SECONDARY
  }
}

function renderBindingValue(b: any): string {
  if (b.type === "plain_text") {
    return b.text ? truncateValue(String(b.text)) : "—"
  }
  if (b.type === "secret_text") {
    return "••••••••"
  }
  if (b.type === "kv_namespace") {
    return shortId(b.namespace_id || b.namespace)
  }
  if (b.type === "r2_bucket") {
    return truncateValue(String(b.bucket_name || b.name || ""))
  }
  if (b.type === "d1") {
    return truncateValue(String(b.dataset_name || b.id || b.name || ""))
  }
  if (b.type === "service") {
    return truncateValue(String(b.service || ""))
  }
  if (b.type === "assets") {
    return "Assets"
  }
  const raw = b.namespace_id ?? b.namespace ?? b.class_name ?? b.text ?? ""
  return raw ? truncateValue(String(raw)) : ""
}

function canChangeWorkersDev(domain: WorkersDevDomain | null): domain is WorkersDevDomain & { isEnabled: boolean } {
  return domain?.isEnabled === true || (domain?.isEnabled === false && Boolean(domain.hostname))
}

function confirmDisableWorkersDev(hostname: string | null): Promise<boolean> {
  return Dialog.confirm({
    title: "停用默认域名？",
    message: `停用后，${hostname ?? "此 Worker 的 workers.dev 默认地址"} 将无法访问。自定义域名和已绑定路由不受影响。`,
    confirmLabel: "停用",
    cancelLabel: "取消",
  })
}

function workersDevDomainRow({ domain, isUpdating, onChanged }: {
  domain: WorkersDevDomain | null
  isUpdating: boolean
  onChanged: (isEnabled: boolean) => void
}): VirtualNode {
  const hostname = domain?.hostname
  const state = domain?.isEnabled === true ? "已启用" : domain?.isEnabled === false ? "未启用" : "状态未知"
  const label = isUpdating ? "默认域名 · 处理中…" : domain ? `默认域名 · ${state}` : "默认域名"
  const title = domain ? hostname ?? "无法读取 workers.dev 地址" : "正在读取 workers.dev 地址…"

  return (
    <HStack spacing={12} alignment="center">
      {iconBadge({ systemName: "bolt.horizontal.circle", color: BRAND })}
      <VStack alignment="leading" spacing={3} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        <Text
          font={14}
          fontWeight="semibold"
          textSelection={Boolean(hostname)}
          fixedSize={{ horizontal: false, vertical: true }}
        >
          {title}
        </Text>
        <Text font={11} foregroundStyle={TEXT_SECONDARY}>{label}</Text>
      </VStack>
      {isUpdating ? (
        <ProgressView frame={{ width: 52 }} accessibilityLabel="正在处理默认域名设置" />
      ) : canChangeWorkersDev(domain) ? (
        <Toggle title="启用默认域名" labelsHidden value={domain.isEnabled} onChanged={onChanged} />
      ) : null}
    </HStack>
  )
}

export function WorkerDetailView(props: {
  workerName: string
  createdOn?: string
  modifiedOn?: string
}): VirtualNode {
  const { workerName } = props
  const [detail, setDetail] = useState<WorkerDetail | null>(null)
  const [routes, setRoutes] = useState<BoundRoute[]>([])
  const [customDomains, setCustomDomains] = useState<CustomDomain[]>([])
  const [workersDevDomain, setWorkersDevDomain] = useState<WorkersDevDomain | null>(null)
  const [isUpdatingWorkersDev, setIsUpdatingWorkersDev] = useState(false)
  const domainRequestId = useRef(0)
  const isWorkersDevMutationInFlight = useRef(false)
  const [zones, setZones] = useState<CFZone[]>([])
  const [currentZoneId, setCurrentZoneId] = useState("")
  const [currentZoneName, setCurrentZoneName] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState("")
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")

  const [showBind, setShowBind] = useState(false)
  const [bindType, setBindType] = useState<"custom_domain" | "zone_route">("custom_domain")
  const [bindPattern, setBindPattern] = useState("")
  const [binding, setBinding] = useState(false)

  const [confirmAction, setConfirmAction] = useState<ConfirmAction | null>(null)
  const [showConfirm, setShowConfirm] = useState(false)
  const [deleted, setDeleted] = useState(false)
  const [subRoute, setSubRoute] = useState<WorkerSubRoute | null>(null)
  const [routeKey, setRouteKey] = useState(0)
  const isEditorPresented = useRef(false)

  async function openEditor(snapshot: WorkerDetail) {
    if (isEditorPresented.current) return
    isEditorPresented.current = true
    let baseline = snapshot
    try {
      await Navigation.present({
        modalPresentationStyle: "fullScreen",
        swipeBackBehavior: "disabled",
        element: <EditorView
          workerName={workerName}
          currentScript={snapshot.script}
          mainModule={snapshot.mainModule ?? snapshot.codeEntry?.name}
          deploymentRestriction={getWorkerCodeDeploymentRestriction(snapshot)}
          onDeploy={async source => {
            await updateWorkerCode(workerName, source, baseline)
            baseline = { ...baseline, script: source, etag: "", size: source.length }
            setDetail(current => current ? { ...current, script: source, etag: "", size: source.length } : current)
          }}
        />,
      })
    } catch {
      setStatusType("error")
      setStatus("未能打开 Worker 编辑器")
    } finally {
      isEditorPresented.current = false
    }
  }

  function openSub(target: WorkerSubRoute) {
    setRouteKey(k => k + 1)
    setSubRoute(target)
  }

  async function loadBoundRoutesForZones(zoneList: CFZone[], preferredZoneId?: string) {
    const ordered = preferredZoneId
      ? [
          ...zoneList.filter(z => z.id === preferredZoneId),
          ...zoneList.filter(z => z.id !== preferredZoneId),
        ]
      : zoneList
    const CONCURRENCY = 4
    const collected: BoundRoute[] = []
    let cursor = 0

    async function worker() {
      while (cursor < ordered.length) {
        const z = ordered[cursor++]!
        try {
          const list = await listRoutes(z.id)
          const matched = (list || [])
            .filter(r => r.script === workerName)
            .map(r => ({
              ...r,
              zone_id: z.id,
              zone_name: z.name,
            }))
          if (matched.length > 0) {
            collected.push(...matched)
            setRoutes([...collected])
          }
        } catch {

        }
      }
    }

    await Promise.all(
      Array.from({ length: Math.min(CONCURRENCY, ordered.length) }, () => worker()),
    )
    setRoutes(collected)
  }

  async function loadDefaultDomain(requestId: number, fallbackHostname: string | null = null) {
    const domain = await getWorkersDevDomain(workerName).catch(() => ({ hostname: null, isEnabled: null }))
    if (requestId === domainRequestId.current) {
      setWorkersDevDomain({ ...domain, hostname: domain.hostname ?? fallbackHostname })
    }
  }

  async function changeWorkersDev(isEnabled: boolean) {
    if (isWorkersDevMutationInFlight.current || !canChangeWorkersDev(workersDevDomain)) return
    if (workersDevDomain.isEnabled === isEnabled || (isEnabled && !workersDevDomain.hostname)) return

    isWorkersDevMutationInFlight.current = true
    const requestId = ++domainRequestId.current
    setIsUpdatingWorkersDev(true)

    try {
      if (!isEnabled && !(await confirmDisableWorkersDev(workersDevDomain.hostname))) return
      if (requestId !== domainRequestId.current) return

      setStatusType("info")
      setStatus("正在更新默认域名…")
      await setWorkersDevEnabled(workerName, { isEnabled })
      if (requestId !== domainRequestId.current) return

      setWorkersDevDomain({ ...workersDevDomain, isEnabled })
      setStatusType("success")
      setStatus(isEnabled ? "已启用默认域名" : "已停用默认域名")
    } catch (error) {
      if (requestId !== domainRequestId.current) return

      const message = error instanceof Error ? error.message : String(error)
      setStatusType("error")
      setStatus(`未能更新默认域名：${message}`)
      await loadDefaultDomain(requestId, workersDevDomain.hostname)
    } finally {
      isWorkersDevMutationInFlight.current = false
      if (requestId === domainRequestId.current) setIsUpdatingWorkersDev(false)
    }
  }

  async function loadWorkerDetails() {
    setLoading(true)
    setError("")

    const workerTask = getWorker(workerName)
      .then(d => {
        setDetail(d)
      })
      .catch(e => {
        setError(e instanceof Error ? e.message : String(e))
      })
      .finally(() => {
        setLoading(false)
      })

    const customDomainsTask = listCustomDomains()
      .then(list => {
        setCustomDomains((list || []).filter(cd => cd.service === workerName))
      })
      .catch(() => {})

    const zonesAndRoutesTask = resolveZoneSelection()
      .then(async selection => {
        setZones(selection.zones)
        setCurrentZoneId(selection.zoneId)
        setCurrentZoneName(selection.zoneName)
        await loadBoundRoutesForZones(selection.zones, selection.zoneId)
      })
      .catch(() => {})

    await Promise.all([workerTask, customDomainsTask, zonesAndRoutesTask])
  }

  async function loadDetail() {
    const domainLoad = isWorkersDevMutationInFlight.current
      ? Promise.resolve()
      : loadDefaultDomain(++domainRequestId.current)
    await Promise.all([loadWorkerDetails(), domainLoad])
  }

  useEffect(() => {
    void loadDetail()
    return () => {
      domainRequestId.current += 1
    }
  }, [])

  if (loading && !detail && !error && !deleted) {
    return listLoading({ text: "加载 Worker 详情…", navigationTitle: workerName })
  }

  async function handleZoneChange(zoneId: string) {
    const name = zoneNameOf(zones, zoneId)
    setCurrentZoneId(zoneId)
    setCurrentZoneName(name)
    try {
      await persistZoneSelection(zoneId, name)
    } catch {

    }
  }

  async function handleBind() {
    const pattern = bindPattern.trim()
    if (!pattern) {
      setStatusType("error")
      setStatus(bindType === "custom_domain" ? "请输入完整域名" : "请输入 URL Pattern")
      return
    }
    if (bindType === "zone_route" && !currentZoneId) {
      setStatusType("error")
      setStatus("绑定路由需先选择域名")
      return
    }

    setBinding(true)
    setStatusType("info")
    setStatus("正在绑定…")
    try {
      if (bindType === "custom_domain") {
        await putCustomDomain(pattern, workerName, currentZoneId || undefined)
        setStatusType("success")
        setStatus(`已绑定自定义域名: ${pattern} → ${workerName}`)
      } else {
        await createRoute(pattern, workerName, currentZoneId)
        setStatusType("success")
        setStatus(`已添加路由: ${pattern} → ${workerName}`)
      }
      setBindPattern("")
      setShowBind(false)
      await loadDetail()
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setBinding(false)
    }
  }

  function openConfirm(action: ConfirmAction) {
    setConfirmAction(action)
    setShowConfirm(true)
  }

  async function performConfirm() {
    const action = confirmAction
    setShowConfirm(false)
    setConfirmAction(null)
    if (!action) return

    try {
      if (action.kind === "unbind_domain") {
        await deleteCustomDomain(action.id)
        setStatusType("success")
        setStatus(`已解绑自定义域名: ${action.label}`)
        await loadDetail()
      } else if (action.kind === "unbind_route") {
        await deleteRoute(action.id, action.zoneId)
        setStatusType("success")
        setStatus(`已删除路由: ${action.label}`)
        await loadDetail()
      } else if (action.kind === "delete_worker") {
        await deleteWorker(workerName)
        setDeleted(true)
        setDetail(null)
        setRoutes([])
        setCustomDomains([])
        domainRequestId.current += 1
        setWorkersDevDomain(null)
        setError("")
        setLoading(false)
        setStatusType("success")
        setStatus(`已删除 Worker: ${workerName}。请返回列表刷新。`)
      }
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    }
  }

  function confirmTitle(): string {
    if (!confirmAction) return "确认"
    if (confirmAction.kind === "delete_worker") return "确认删除 Worker"
    if (confirmAction.kind === "unbind_domain") return "确认解绑域名"
    return "确认删除路由"
  }

  function confirmMessage(): string {
    if (!confirmAction) return ""
    if (confirmAction.kind === "delete_worker") {
      return `将永久删除 Worker「${workerName}」。\n脚本与绑定配置会被移除，此操作不可撤销。`
    }
    if (confirmAction.kind === "unbind_domain") {
      return `将解绑自定义域名：\n${confirmAction.label}\n\nWorker：${workerName}`
    }
    return `将删除路由规则：\n${confirmAction.label}\n\nWorker：${workerName}`
  }

  function confirmButtonTitle(): string {
    if (!confirmAction) return "确认"
    if (confirmAction.kind === "delete_worker") return "删除"
    if (confirmAction.kind === "unbind_domain") return "解绑"
    return "删除"
  }

  const boundEndpointCount = routes.length + customDomains.length + (workersDevDomain?.isEnabled === true ? 1 : 0)
  const patternPrompt =
    bindType === "custom_domain"
      ? currentZoneName
        ? `如 app.${currentZoneName}`
        : "如 app.example.com"
      : currentZoneName
      ? `如 ${currentZoneName}/* 或 sub.${currentZoneName}/*`
      : "如 example.com/*"

  return (
    <List
      navigationTitle={workerName}
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      refreshable={loadDetail}
      navigationDestination={{
        content: subRoute === "source" && detail
          ? <WorkerSourceView key={routeKey} code={detail.script} fileName={detail.mainModule} />
          : subRoute === "deployments"
          ? <WorkerDeploymentsView key={routeKey} workerName={workerName} />
          : subRoute === "secrets"
          ? <SecretsView key={routeKey} workerName={workerName} />
          : subRoute === "tail"
          ? <WorkerTailView key={routeKey} workerName={workerName} />
          : <VStack />,
        isPresented: subRoute !== null,
        onChanged: (presented: boolean) => {
          if (!presented) setSubRoute(null)
        },
      }}
      safeAreaInset={{
        bottom: { spacing: 0, content: statusBar({ text: status, type: statusType }) },
      }}
      toolbar={{
        topBarTrailing: (
          <HStack spacing={10} buttonStyle="borderless">
            <Button
              action={() => {
                setShowBind(!showBind)
                setStatus("")
              }}
              buttonStyle="borderless"
            >
              <Image
                systemName={showBind ? "xmark.circle" : "plus.circle"}
                font={17}
                foregroundStyle={SUCCESS}
              />
            </Button>
            <Button title="刷新" action={loadDetail} />
          </HStack>
        ),
      }}
      confirmationDialog={{
        title: confirmTitle(),
        titleVisibility: "visible",
        isPresented: showConfirm,
        onChanged: (v: boolean) => {
          setShowConfirm(v)
          if (!v) setConfirmAction(null)
        },
        message: <Text>{confirmMessage()}</Text>,
        actions: (
          <>
            <Button
              title={confirmButtonTitle()}
              role="destructive"
              action={performConfirm}
            />
            <Button
              title="取消"
              role="cancel"
              action={() => {
                setShowConfirm(false)
                setConfirmAction(null)
              }}
            />
          </>
        ),
      }}
    >
      {deleted ? (
        <Section title="提示">
          <HStack spacing={10}>
            <Image systemName="checkmark.circle.fill" foregroundStyle={SUCCESS} />
            <Text font={13}>{status || `已删除 Worker: ${workerName}`}</Text>
          </HStack>
        </Section>
      ) : error ? (
        <Section>
          <FormStatus text={error} type="error" />
        </Section>
      ) : detail ? (
        <>
          <Section>
            <VStack {...BENTO_ROW_PROPS}>
              {detailBannerCard({
                systemName: "cpu.fill",
                color: BRAND,
                subtitle: props.modifiedOn ? `最近修改 · ${formatDate(props.modifiedOn)}` : "Cloudflare Worker",
                chips: [
                  { text: detail.usage_model === "bundled" ? "Bundled" : "Standard", color: INFO },
                  { text: `${boundEndpointCount} 个路由入口`, color: SUCCESS },
                ],
                idLabel: "入口",
                idValue: detail.mainModule ?? "index.js",
              })}
            </VStack>
          </Section>

          <Section title="运行指标">
            <HStack spacing={10} padding={BENTO_CARD_INSET} frame={{ maxWidth: "infinity" }} {...BENTO_ROW_PROPS}>
              {kpiTile({
                label: "代码大小",
                value: formatBytes(detail.size),
                sublabel: "压缩打包",
                systemName: "doc.zipper",
                color: INFO,
              })}
              {kpiTile({
                label: "入口模块",
                value: detail.mainModule ?? "index.js",
                sublabel: "Handler",
                systemName: "shippingbox",
                color: SUCCESS,
              })}
              {kpiTile({
                label: "计费模式",
                value: detail.usage_model === "bundled" ? "Bundled" : "Standard",
                sublabel: "按调用计费",
                systemName: "cpu",
                color: BRAND,
              })}
            </HStack>
          </Section>

          {showBind ? (
            <Section title="添加 / 绑定路由">
              <HStack spacing={10}>
                <Image systemName="link.badge.plus" font={18} foregroundStyle={SUCCESS} />
                <VStack alignment="leading" spacing={2}>
                  <Text font={13} fontWeight="semibold" foregroundStyle={SUCCESS}>
                    绑定到 {workerName}
                  </Text>
                  <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                    自定义域名或 URL 路由
                  </Text>
                </VStack>
              </HStack>

              {zones.length > 0 ? (
                <Picker
                  title="目标域名"
                  value={currentZoneId}
                  onChanged={(v: string) => handleZoneChange(v)}
                  pickerStyle="menu"
                >
                  {zones.map(z => (
                    <Text key={z.id} tag={z.id}>
                      {z.name}
                    </Text>
                  ))}
                </Picker>
              ) : (
                <HStack spacing={8}>
                  <Image systemName="exclamationmark.circle" foregroundStyle={WARNING} />
                  <Text font={13} foregroundStyle={TEXT_SECONDARY}>
                    未找到可用域名，请检查 API 令牌的读取权限
                  </Text>
                </HStack>
              )}

              <Picker
                title="绑定类型"
                value={bindType}
                onChanged={(v: string) => setBindType(v as any)}
                pickerStyle="menu"
              >
                <Text tag="custom_domain">自定义域名</Text>
                <Text tag="zone_route">URL 路由</Text>
              </Picker>

              <FormField
                label={bindType === "custom_domain" ? "完整自定义域名" : "URL 匹配规则 (Pattern)"}
                value={bindPattern}
                onChanged={setBindPattern}
                prompt={patternPrompt}
                mono
              />

              <HStack spacing={8} padding={{ top: 2, bottom: 2 }}>
                <Image systemName="cpu.fill" font={13} foregroundStyle={BRAND} />
                <Text font={12} foregroundStyle={TEXT_SECONDARY}>
                  目标函数：{workerName}
                </Text>
              </HStack>

              <FormActions
                submitTitle={binding ? "绑定中…" : "确认绑定"}
                onSubmit={handleBind}
                onCancel={() => setShowBind(false)}
                systemName="link.badge.plus"
              />
            </Section>
          ) : null}

          <Section title={`已绑定的路由与域名 (${boundEndpointCount})`}>
            {workersDevDomainRow({
              domain: workersDevDomain,
              isUpdating: isUpdatingWorkersDev,
              onChanged: value => { void changeWorkersDev(value) },
            })}
            {boundEndpointCount === 0 ? (
              <HStack spacing={10}>
                <Image systemName="arrow.triangle.branch" foregroundStyle={TEXT_SECONDARY} />
                <Text foregroundStyle={TEXT_SECONDARY} font={13}>
                  未绑定自定义域名或路由，点右上角 + 添加
                </Text>
              </HStack>
            ) : (
              <>
                {customDomains.map(cd => (
                  <HStack
                    key={cd.id}
                    spacing={12}
                    alignment="center"
                    trailingSwipeActions={{
                      allowsFullSwipe: true,
                      actions: [
                        <Button
                          title="解绑"
                          role="destructive"
                          systemImage="trash"
                          action={() =>
                            openConfirm({
                              kind: "unbind_domain",
                              id: cd.id,
                              label: cd.hostname,
                            })
                          }
                        />,
                      ],
                    }}
                  >
                    {iconBadge({ systemName: "globe", color: SUCCESS })}
                    <VStack alignment="leading" spacing={3}>
                      <HStack spacing={6} alignment="center">
                        <Text fontWeight="semibold" font={14}>{cd.hostname}</Text>
                        {statusBadge("自定义域名", SUCCESS)}
                      </HStack>
                      <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                        {cd.zone_name ? `所属区域 · ${cd.zone_name}` : "边缘就绪"}
                      </Text>
                    </VStack>
                    <Spacer />
                  </HStack>
                ))}

                {routes.map(r => (
                  <HStack
                    key={r.id}
                    spacing={12}
                    alignment="center"
                    trailingSwipeActions={{
                      allowsFullSwipe: true,
                      actions: [
                        <Button
                          title="删除"
                          role="destructive"
                          systemImage="trash"
                          action={() => {
                            const zid = r.zone_id || currentZoneId
                            if (!zid) {
                              setStatusType("error")
                              setStatus("无法确定该路由所属 Zone")
                              return
                            }
                            openConfirm({
                              kind: "unbind_route",
                              id: r.id,
                              label: r.pattern,
                              zoneId: zid,
                            })
                          }}
                        />,
                      ],
                    }}
                  >
                    {iconBadge({ systemName: "arrow.triangle.branch", color: INFO })}
                    <VStack alignment="leading" spacing={3}>
                      <HStack spacing={6} alignment="center">
                        <Text fontWeight="semibold" font={14}>{r.pattern}</Text>
                        {statusBadge("URL 路由", INFO)}
                      </HStack>
                      <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                        {r.zone_name ? `所属区域 · ${r.zone_name}` : "通配规则"}
                      </Text>
                    </VStack>
                    <Spacer />
                  </HStack>
                ))}
              </>
            )}

            {!showBind ? (
              <Button
                title="添加 / 绑定路由"
                action={() => {
                  setShowBind(true)
                  setStatus("")
                }}
              />
            ) : null}
          </Section>

          <Section title="管理与编辑">
            <VStack spacing={10} padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
              {featuredEntryCard({
                systemName: "square.and.pencil",
                color: INFO,
                title: "编辑 Worker 代码",
                subtitle: detail.mainModule ? `全屏编辑 · ${detail.mainModule}` : "全屏编辑入口源码",
                action: () => { void openEditor(detail) },
              })}
              {featuredEntryCard({
                systemName: "waveform.path.ecg",
                color: BRAND,
                title: "实时日志",
                subtitle: "实时查看控制台输出、请求与异常堆栈",
                tag: "实时",
                action: () => openSub("tail"),
              })}
              <HStack spacing={10} frame={{ maxWidth: "infinity" }}>
                {bentoEntryCard({
                  systemName: "arrow.triangle.branch",
                  color: SUCCESS,
                  title: "部署与版本",
                  subtitle: "历史版本与回滚",
                  action: () => openSub("deployments"),
                })}
                {bentoEntryCard({
                  systemName: "key.fill",
                  color: WARNING,
                  title: "环境变量",
                  subtitle: "明文与加密密钥",
                  action: () => openSub("secrets"),
                })}
              </HStack>
            </VStack>
          </Section>

          <Section title="源码预览">
            <VStack padding={BENTO_CARD_INSET} {...BENTO_ROW_PROPS}>
              <WorkerSourcePreview
                code={detail.script}
                fileName={detail.mainModule}
                onOpen={() => openSub("source")}
              />
            </VStack>
          </Section>

          {detail.bindings && detail.bindings.length > 0 ? (
            <Section title={`资源绑定 (${detail.bindings.length})`}>
              {detail.bindings.map((b, i) => {
                const value = renderBindingValue(b)
                return (
                  <HStack key={i} spacing={12}>
                    <HStack frame={{ width: 22, alignment: "center" }}>
                      <Image
                        systemName={bindingIcon(b.type)}
                        font={15}
                        foregroundStyle={bindingIconColor(b.type)}
                      />
                    </HStack>
                    <Text fontWeight="semibold" font={14}>{b.name}</Text>
                    <Spacer />
                    {value ? (
                      <Text font={12} foregroundStyle={TEXT_SECONDARY}>
                        {value}
                      </Text>
                    ) : null}
                  </HStack>
                )
              })}
            </Section>
          ) : null}

          <Section>
            <Button
              title="删除此 Worker"
              role="destructive"
              action={() => openConfirm({ kind: "delete_worker" })}
            />
          </Section>
        </>
      ) : null}
    </List>
  )
}
