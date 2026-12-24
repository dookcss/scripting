import {
  List, Text, TextField, Button, Section, HStack, VStack, Image, Spacer, Picker, Toggle,
  useCallback, useEffect, useMemo, useRef, useState,
  type VirtualNode,
} from "scripting"
import { LoadingIcon } from "./LoadingIcon"
import {
  getPagesProject,
  updatePagesProject,
  updatePagesBuildConfig,
  listPagesEnvVars,
  setPagesEnvVar,
  deletePagesEnvVar,
  listPagesDeployments,
  retryPagesDeployment,
  rollbackPagesDeployment,
  deletePagesDeployment,
  listPagesDomains,
  addPagesDomain,
  deletePagesDomain,
  uploadPagesDirectory,
  planPagesDomainDNS,
  applyPagesDomainDNS,
  ensurePagesDomainDNS,
  listZones,
  type CFZone,
  type DNSPlanResult,
  type PagesUploadProgress,
  type PagesProject,
  type PagesDeployment,
  type PagesDomain,
  type PagesDeployEnv,
  type PagesEnvVarType,
  type PagesEnvVarEntry,
} from "../API"
import { loadConfig, saveConfig } from "../core/config"
import { PagesDeploymentDetailView } from "./PagesDeploymentDetailView"

import { FormActions, FormField } from "./FormKit"
import { BENTO_CARD_INSET, BENTO_ROW_PROPS, detailBannerCard, kpiTile } from "./BentoKit"
import {
  emptyRow, formatDate, formatDateCompact, listLoading, statusBar, statusBadge, tagBadge, iconBadge,
} from "./DetailKit"
import {
  BRAND, DANGER, DANGER_STRONG, HUE_PURPLE, HUE_SKY, INFO, LINK, SUCCESS, TEXT_SECONDARY, WARNING,
} from "../core/theme"
import { glassListProps } from "./glass"
import { getPagesDeploymentStatus, getPagesStatusDisplay } from "./pagesDeploymentStatus"

function envLabel(env?: string): string {
  if (env === "production") return "生产"
  if (env === "preview") return "预览"
  return env || "—"
}

function shortId(id?: string): string {
  if (!id) return "—"
  return id.length > 10 ? id.slice(0, 8) : id
}

function isDomainActive(status?: string): boolean {
  return ["active", "verified", "success"].includes((status ?? "").toLowerCase())
}

function validationValue(data: Record<string, any> | undefined, key: string): string {
  const value = data?.[key]
  return value == null ? "" : String(value)
}

function pagesCnameTarget(project: PagesProject): string {
  const subdomain = (project.subdomain || project.name).trim().replace(/\.$/, "")
  return subdomain.endsWith(".pages.dev") ? subdomain : `${subdomain}.pages.dev`
}

function buildCustomDomain(prefix: string, zoneName: string): string {
  const zone = zoneName.trim().toLowerCase().replace(/\.$/, "")
  const host = prefix.trim().toLowerCase().replace(/\.$/, "")
  if (!zone) return host
  if (!host || host === "@") return zone
  if (host === zone || host.endsWith(`.${zone}`)) return host
  return `${host}.${zone}`
}

function isValidDomainPrefix(prefix: string): boolean {
  const p = prefix.trim().toLowerCase()
  if (!p || p === "@") return true
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/.test(p)
}

function PagesDeploymentsSection(props: {
  filterEnv: string
  onFilterEnvChange: (v: string) => void
  loading: boolean
  totalCount: number
  filtered: PagesDeployment[]
  onOpenDeployment: (d: PagesDeployment) => void
  onCopyUrl: (url: string) => void
  onRetry: (d: PagesDeployment) => void
  onRequestRollback: (d: PagesDeployment) => void
  onRequestDelete: (d: PagesDeployment) => void
}): VirtualNode {
  const { filterEnv, loading, totalCount, filtered } = props
  return (
    <Section title={`部署记录${filtered.length ? ` · ${filtered.length}` : ""}`}>
      <Picker
        title="环境"
        value={filterEnv}
        onChanged={props.onFilterEnvChange as any}
        pickerStyle="menu"
      >
        <Text tag="ALL">全部</Text>
        <Text tag="production">生产</Text>
        <Text tag="preview">预览</Text>
      </Picker>

      {loading && totalCount === 0 ? (
        <HStack spacing={10}>
          <LoadingIcon />
          <Text foregroundStyle={TEXT_SECONDARY}>加载部署…</Text>
        </HStack>
      ) : filtered.length === 0 ? (
        emptyRow({ text: "暂无部署记录", systemName: "shippingbox" })
      ) : (
        filtered.map(d => {
          const deploymentStatus = getPagesDeploymentStatus(d)
          const display = getPagesStatusDisplay(deploymentStatus)
          const branch = d.deployment_trigger?.metadata?.branch
          const commit = d.deployment_trigger?.metadata?.commit_hash
          return (
            <HStack
              key={d.id}
              spacing={12}
              alignment="center"
              contentShape="rect"
              onTapGesture={() => props.onOpenDeployment(d)}
              trailingSwipeActions={{
                allowsFullSwipe: false,
                actions: [
                  <Button
                    title="删除"
                    role="destructive"
                    systemImage="trash"
                    action={() => props.onRequestDelete(d)}
                  />,
                ],
              }}
            >
              {iconBadge({
                systemName: display.icon,
                color: display.color,
              })}

              <VStack alignment="leading" spacing={3}>
                <HStack spacing={6} alignment="center">
                  <Text fontWeight="semibold" font={14}>
                    {shortId(d.short_id || d.id)}
                  </Text>
                  {tagBadge(envLabel(d.environment), d.environment === "production" ? SUCCESS : INFO, { minWidth: 38 })}
                  {statusBadge(display.label, display.color)}
                </HStack>
                <Text font={12} foregroundStyle={TEXT_SECONDARY} lineLimit={1}>
                  {d.url || "—"}
                </Text>
                <HStack spacing={6}>
                  {branch ? (
                    <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                      {branch}
                    </Text>
                  ) : null}
                  {commit ? (
                    <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                      · {commit.slice(0, 7)}
                    </Text>
                  ) : null}
                  <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                    · {formatDateCompact(d.created_on)}
                  </Text>
                </HStack>
              </VStack>

              <Spacer />

              <HStack spacing={12} buttonStyle="borderless">
                <Button
                  action={() => props.onCopyUrl(d.url || "")}
                  buttonStyle="borderless"
                >
                  <Image systemName="doc.on.doc" font={17} foregroundStyle={TEXT_SECONDARY} />
                </Button>
                <Button action={() => props.onRetry(d)} buttonStyle="borderless">
                  <Image
                    systemName="arrow.clockwise.circle"
                    font={17}
                    foregroundStyle={WARNING}
                  />
                </Button>
                {d.environment === "production" || deploymentStatus === "success" ? (
                  <Button
                    action={() => props.onRequestRollback(d)}
                    buttonStyle="borderless"
                  >
                    <Image
                      systemName="arrow.uturn.backward.circle"
                      font={17}
                      foregroundStyle={LINK}
                    />
                  </Button>
                ) : null}
                <Button
                  role="destructive"
                  action={() => props.onRequestDelete(d)}
                  buttonStyle="borderless"
                >
                  <Image systemName="trash" font={17} foregroundStyle={DANGER_STRONG} />
                </Button>
              </HStack>
            </HStack>
          )
        })
      )}
    </Section>
  )
}

export function PagesDetailView(props: { projectName: string }): VirtualNode {
  const projectName = props.projectName

  const [project, setProject] = useState<PagesProject | null>(null)
  const [deployments, setDeployments] = useState<PagesDeployment[]>([])
  const [domains, setDomains] = useState<PagesDomain[]>([])
  const [loading, setLoading] = useState(true)
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")

  const [filterEnv, setFilterEnv] = useState("ALL")
  const [editBranch, setEditBranch] = useState("")
  const [domainPrefix, setDomainPrefix] = useState("")
  const [zones, setZones] = useState<CFZone[]>([])
  const [selectedZoneId, setSelectedZoneId] = useState("")
  const [selectedZoneName, setSelectedZoneName] = useState("")
  const [uploading, setUploading] = useState(false)
  const [uploadProgress, setUploadProgress] = useState<PagesUploadProgress | null>(null)

  const [buildCommand, setBuildCommand] = useState("")
  const [buildDestDir, setBuildDestDir] = useState("")
  const [buildRootDir, setBuildRootDir] = useState("")
  const [buildCaching, setBuildCaching] = useState(false)

  const [envScope, setEnvScope] = useState<PagesDeployEnv>("production")
  const [envName, setEnvName] = useState("")
  const [envValue, setEnvValue] = useState("")
  const [envType, setEnvType] = useState<PagesEnvVarType>("plain_text")
  const [envSaving, setEnvSaving] = useState(false)

  const [pendingDeleteDomain, setPendingDeleteDomain] = useState<string | null>(null)
  const [showDeleteDomain, setShowDeleteDomain] = useState(false)
  const [pendingDeleteDeploy, setPendingDeleteDeploy] = useState<PagesDeployment | null>(null)
  const [showDeleteDeploy, setShowDeleteDeploy] = useState(false)
  const [pendingRollback, setPendingRollback] = useState<PagesDeployment | null>(null)
  const [showRollback, setShowRollback] = useState(false)
  const [pendingDeleteEnv, setPendingDeleteEnv] = useState<PagesEnvVarEntry | null>(null)
  const [showDeleteEnv, setShowDeleteEnv] = useState(false)

  const [dnsPlan, setDnsPlan] = useState<DNSPlanResult | null>(null)
  const [dnsPlanDomain, setDnsPlanDomain] = useState("")
  const [showDnsConfirm, setShowDnsConfirm] = useState(false)
  const [dnsApplying, setDnsApplying] = useState(false)
  const [selectedDeployment, setSelectedDeployment] = useState<PagesDeployment | null>(null)
  const [deployRouteKey, setDeployRouteKey] = useState(0)

  function syncBuildForm(p: PagesProject) {
    const bc = p.build_config
    setBuildCommand(bc?.build_command ?? "")
    setBuildDestDir(bc?.destination_dir ?? "")
    setBuildRootDir(bc?.root_dir ?? "")
    setBuildCaching(!!bc?.build_caching)
  }

  async function load() {
    setLoading(true)
    setStatus("")

    const projectTask = getPagesProject(projectName)
      .then(p => {
        setProject(p)
        setEditBranch(p.production_branch || "main")
        syncBuildForm(p)
      })
      .catch(e => {
        setStatusType("error")
        setStatus(e instanceof Error ? e.message : String(e))
      })
      .finally(() => {
        setLoading(false)
      })

    const deploymentsTask = listPagesDeployments(projectName, { per_page: 25 })
      .then(deps => setDeployments(deps))
      .catch(() => {})

    const domainsTask = listPagesDomains(projectName)
      .then(doms => setDomains(doms))
      .catch(() => {})

    const zonesTask = Promise.all([listZones().catch(() => [] as CFZone[]), loadConfig()])
      .then(([zoneList, cfg]) => {
        setZones(zoneList)
        let zid = selectedZoneId
        let zname = selectedZoneName
        if (!zid || !zoneList.some(z => z.id === zid)) {
          zid = cfg?.zoneId || ""
          zname = cfg?.zoneName || ""
          if (!zid || !zoneList.some(z => z.id === zid)) {
            zid = zoneList[0]?.id || ""
            zname = zoneList[0]?.name || ""
          } else {
            const hit = zoneList.find(z => z.id === zid)
            zname = hit?.name || zname
          }
        } else {
          zname = zoneList.find(z => z.id === zid)?.name || zname
        }
        setSelectedZoneId(zid)
        setSelectedZoneName(zname)
      })
      .catch(() => {})

    await Promise.all([projectTask, deploymentsTask, domainsTask, zonesTask])
  }

  useEffect(() => {
    void load()
  }, [])

  async function handleCopy(text: string, okMsg = "已复制") {
    if (!text) {
      setStatusType("error")
      setStatus("无可复制内容")
      return
    }
    try {
      await Pasteboard.setString(text)
      setStatusType("success")
      setStatus(okMsg)
    } catch {
      setStatusType("error")
      setStatus("复制失败")
    }
  }

  async function handleSaveBranch() {
    const branch = editBranch.trim()
    if (!branch) {
      setStatusType("error")
      setStatus("生产分支不能为空")
      return
    }
    setLoading(true)
    try {
      const p = await updatePagesProject(projectName, { production_branch: branch })
      setProject(p)
      syncBuildForm(p)
      setStatusType("success")
      setStatus("生产分支已更新")
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  async function handleSaveBuildConfig() {
    setLoading(true)
    try {
      const p = await updatePagesBuildConfig(projectName, {
        build_command: buildCommand,
        destination_dir: buildDestDir,
        root_dir: buildRootDir,
        build_caching: buildCaching,
      })
      setProject(p)
      syncBuildForm(p)
      setStatusType("success")
      setStatus("构建配置已保存（下次 Git 构建生效）")
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  async function handleSaveEnvVar() {
    const name = envName.trim()
    if (!name) {
      setStatusType("error")
      setStatus("请输入变量名")
      return
    }
    if (!/^[A-Za-z_][A-Za-z0-9_]*$/.test(name)) {
      setStatusType("error")
      setStatus("变量名仅限字母、数字、下划线，且不能以数字开头")
      return
    }
    setEnvSaving(true)
    setStatusType("info")
    setStatus(`正在保存 ${envScope === "production" ? "生产" : "预览"} 变量…`)
    try {
      const p = await setPagesEnvVar(projectName, envScope, name, envType, envValue)
      setProject(p)
      syncBuildForm(p)
      setEnvName("")
      setEnvValue("")
      setStatusType("success")
      setStatus(
        `已保存 ${envScope === "production" ? "生产" : "预览"} 变量：${name}` +
          (envType === "secret_text" ? "（加密）" : "")
      )
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setEnvSaving(false)
    }
  }

  function startEditEnv(entry: PagesEnvVarEntry) {
    setEnvScope(entry.environment)
    setEnvType(entry.type === "secret_text" ? "secret_text" : "plain_text")
    setEnvName(entry.name)
    setEnvValue(entry.type === "secret_text" ? "" : entry.value ?? "")
    setStatusType("info")
    setStatus(
      entry.type === "secret_text"
        ? `编辑加密变量「${entry.name}」：请重新输入完整值后保存`
        : `正在编辑变量：${entry.name}`
    )
  }

  async function performDeleteEnv() {
    const entry = pendingDeleteEnv
    setShowDeleteEnv(false)
    setPendingDeleteEnv(null)
    if (!entry) return
    setLoading(true)
    try {
      const p = await deletePagesEnvVar(projectName, entry.environment, entry.name)
      setProject(p)
      syncBuildForm(p)
      setStatusType("success")
      setStatus(`已删除变量：${entry.name}`)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  function uploadStatusText(progress: PagesUploadProgress): string {
    switch (progress.phase) {
      case "scanning":
        return "正在扫描构建目录…"
      case "checking":
        return `正在检查资产缓存（${progress.total} 个文件）…`
      case "uploading":
        return `正在上传资产（${progress.completed}/${progress.total}）…`
      case "deploying":
        return "资产已上传，正在创建 Pages 部署…"
    }
  }

  async function handleUploadDirectory() {
    if (uploading) return

    let directory: string | null = null
    try {
      directory = await DocumentPicker.pickDirectory()
    } catch (e) {
      setStatusType("error")
      setStatus(`选择目录失败：${e instanceof Error ? e.message : String(e)}`)
      DocumentPicker.stopAcessingSecurityScopedResources()
      return
    }

    if (!directory) {

      DocumentPicker.stopAcessingSecurityScopedResources()
      return
    }

    setUploading(true)
    setUploadProgress({ phase: "scanning", completed: 0, total: 0 })
    setStatusType("info")
    setStatus("正在准备上传…")
    try {
      const deployment = await uploadPagesDirectory(projectName, directory, progress => {
        setUploadProgress(progress)
        setStatus(uploadStatusText(progress))
      })
      setStatusType("success")
      setStatus(`部署已创建：${deployment.url || shortId(deployment.id)}`)
      const [p, deps] = await Promise.all([
        getPagesProject(projectName),
        listPagesDeployments(projectName, { per_page: 25 }),
      ])
      setProject(p)
      setDeployments(deps)
    } catch (e) {
      setStatusType("error")
      setStatus(`上传失败：${e instanceof Error ? e.message : String(e)}`)
    } finally {
      setUploading(false)
      setUploadProgress(null)
      DocumentPicker.stopAcessingSecurityScopedResources()
    }
  }

  async function handleZonePick(zoneId: string) {
    const z = zones.find(item => item.id === zoneId)
    const name = z?.name || ""
    setSelectedZoneId(zoneId)
    setSelectedZoneName(name)
    try {
      const cfg = await loadConfig()
      if (cfg) {
        await saveConfig({ ...cfg, zoneId, zoneName: name })
      }
    } catch {
    }
  }

  function formatDnsApply(
    applied: { created: number; deleted: number; updated: number; skipped: number } | null
  ): string {
    if (!applied) return ""
    const parts: string[] = []
    if (applied.created > 0) parts.push(`新建 ${applied.created}`)
    if (applied.updated > 0) parts.push(`修正 ${applied.updated}`)
    if (applied.deleted > 0) parts.push(`清理冲突 ${applied.deleted}`)
    if (applied.skipped > 0 && parts.length === 0) parts.push("记录已就绪")
    return parts.length ? parts.join("，") : "无变更"
  }

  async function handleAddDomain() {
    if (!selectedZoneId || !selectedZoneName) {
      setStatusType("error")
      setStatus("请先选择要绑定的域名（Zone）")
      return
    }
    if (!isValidDomainPrefix(domainPrefix)) {
      setStatusType("error")
      setStatus("前缀仅限小写字母、数字与连字符，可用 @ 表示根域名")
      return
    }
    const name = buildCustomDomain(domainPrefix, selectedZoneName)
    if (!name) {
      setStatusType("error")
      setStatus("无法拼接域名，请检查前缀与 Zone")
      return
    }
    setLoading(true)
    try {
      await addPagesDomain(projectName, name)
      setDomainPrefix("")

      let dnsNote = ""
      if (project) {
        try {
          setStatusType("info")
          setStatus(`已添加 ${name}，正在配置 DNS…`)
          const { plan, applied } = await ensurePagesDomainDNS(project, {
            name,
            status: "pending",
            zone_tag: selectedZoneId,
          })
          if (applied) {
            dnsNote = `；DNS ${formatDnsApply(applied)}`
          } else if (plan.needsConfirm) {
            setDnsPlan(plan)
            setDnsPlanDomain(name)
            setShowDnsConfirm(true)
            dnsNote = "；DNS 存在冲突，请确认后继续"
          }
        } catch (dnsErr) {
          dnsNote =
            "；DNS 自动配置失败：" +
            (dnsErr instanceof Error ? dnsErr.message : String(dnsErr)) +
            "。可点下方「一键配置 DNS」重试"
        }
      }

      setStatusType("success")
      setStatus(`已添加域名：${name}${dnsNote}`)
      const doms = await listPagesDomains(projectName)
      setDomains(doms)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  async function performDeleteDomain() {
    const name = pendingDeleteDomain
    setShowDeleteDomain(false)
    setPendingDeleteDomain(null)
    if (!name) return
    setLoading(true)
    try {
      await deletePagesDomain(projectName, name)
      setStatusType("success")
      setStatus(`已移除域名：${name}`)
      const doms = await listPagesDomains(projectName)
      setDomains(doms)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  async function handleRetry(d: PagesDeployment) {
    setLoading(true)
    try {
      await retryPagesDeployment(projectName, d.id)
      setStatusType("success")
      setStatus("已触发重新部署")
      const deps = await listPagesDeployments(projectName, { per_page: 25 })
      setDeployments(deps)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  async function performRollback() {
    const d = pendingRollback
    setShowRollback(false)
    setPendingRollback(null)
    if (!d) return
    setLoading(true)
    try {
      await rollbackPagesDeployment(projectName, d.id)
      setStatusType("success")
      setStatus("已回滚到该部署")
      const [p, deps] = await Promise.all([
        getPagesProject(projectName),
        listPagesDeployments(projectName, { per_page: 25 }),
      ])
      setProject(p)
      setDeployments(deps)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  async function performDeleteDeploy() {
    const d = pendingDeleteDeploy
    setShowDeleteDeploy(false)
    setPendingDeleteDeploy(null)
    if (!d) return
    setLoading(true)
    try {
      await deletePagesDeployment(projectName, d.id)
      setStatusType("success")
      setStatus("已删除部署")
      const deps = await listPagesDeployments(projectName, { per_page: 25 })
      setDeployments(deps)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setLoading(false)
    }
  }

  async function handleAutoDNS(domain: PagesDomain) {
    if (!project || dnsApplying) return
    setDnsApplying(true)
    setStatusType("info")
    setStatus(`正在检测「${domain.name}」的 DNS 状态…`)
    try {
      const plan = await planPagesDomainDNS(project, domain)
      if (plan.alreadyDone) {
        setStatusType("success")
        setStatus(plan.diagnosis)
        return
      }
      if (plan.needsConfirm) {
        setDnsPlan(plan)
        setDnsPlanDomain(domain.name)
        setShowDnsConfirm(true)
        setStatusType("info")
        setStatus(plan.diagnosis)
        return
      }
      await runDNSPlan(plan, domain.name, false)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setDnsApplying(false)
    }
  }

  async function runDNSPlan(plan: DNSPlanResult, domainName: string, includeDelete: boolean) {
    setDnsApplying(true)
    setStatusType("info")
    setStatus(`正在站点 ${plan.zone.name} 写入 DNS 记录…`)
    try {
      const r = await applyPagesDomainDNS(plan, includeDelete)
      setStatusType("success")
      setStatus(
        `「${domainName}」DNS 已配置（${formatDnsApply(r)}）。` +
          "验证与证书通常几分钟内完成；若仍 522，请点右上角刷新域名状态。"
      )
      const doms = await listPagesDomains(projectName).catch(() => null)
      if (doms) setDomains(doms)
    } catch (e) {
      setStatusType("error")
      setStatus(e instanceof Error ? e.message : String(e))
    } finally {
      setDnsApplying(false)
    }
  }

  async function performDnsConfirm() {
    const plan = dnsPlan
    const name = dnsPlanDomain
    setShowDnsConfirm(false)
    setDnsPlan(null)
    setDnsPlanDomain("")
    if (!plan) return
    await runDNSPlan(plan, name, true)
  }

  const pagesDevHost = project
    ? pagesCnameTarget(project)
    : ""
  const pagesDev =
    pagesDevHost
      ? `https://${pagesDevHost}`
      : project?.domains?.[0]
      ? `https://${project.domains[0]}`
      : project?.canonical_deployment?.url || project?.latest_deployment?.url || ""

  const filtered = useMemo(() => deployments.filter(d => {
    if (filterEnv === "ALL") return true
    return (d.environment || "") === filterEnv
  }), [deployments, filterEnv])

  const envVarsList = useMemo(
    () => (project ? listPagesEnvVars(project, envScope) : []),
    [project, envScope],
  )

  const latestDeployCallbacksRef = useRef({ handleCopy, handleRetry })
  latestDeployCallbacksRef.current = { handleCopy, handleRetry }

  const handleOpenDeployment = useCallback((d: PagesDeployment) => {
    setDeployRouteKey(k => k + 1)
    setSelectedDeployment(d)
  }, [])
  const handleCopyDeploymentUrl = useCallback((url: string) => {
    void latestDeployCallbacksRef.current.handleCopy(url, "部署链接已复制")
  }, [])
  const handleRetryDeployment = useCallback((d: PagesDeployment) => {
    void latestDeployCallbacksRef.current.handleRetry(d)
  }, [])
  const handleRequestRollback = useCallback((d: PagesDeployment) => {
    setPendingRollback(d)
    setShowRollback(true)
  }, [])
  const handleRequestDeleteDeploy = useCallback((d: PagesDeployment) => {
    setPendingDeleteDeploy(d)
    setShowDeleteDeploy(true)
  }, [])

  const anyDialogOpen =
    showDeleteDomain || showRollback || showDeleteDeploy || showDnsConfirm || showDeleteEnv

  const dialogTitle = showDeleteDomain
    ? "确认移除域名"
    : showRollback
    ? "确认回滚"
    : showDeleteDeploy
    ? "确认删除部署"
    : showDeleteEnv
    ? "确认删除环境变量"
    : showDnsConfirm
    ? "确认修改 DNS 记录"
    : "确认"

  const dialogMessage = showDeleteDomain
    ? pendingDeleteDomain
      ? `将从项目移除域名「${pendingDeleteDomain}」。`
      : "确认移除该域名？"
    : showRollback
    ? pendingRollback
      ? `将生产环境回滚到部署 ${shortId(pendingRollback.id)}。
会创建一次新的 production 部署。`
      : "确认回滚到该部署？"
    : showDeleteDeploy
    ? pendingDeleteDeploy
      ? `将删除部署 ${shortId(pendingDeleteDeploy.id)}。
此操作不可撤销。`
      : "确认删除该部署？"
    : showDeleteEnv
    ? pendingDeleteEnv
      ? `将从${pendingDeleteEnv.environment === "production" ? "生产" : "预览"}环境删除变量「${pendingDeleteEnv.name}」。`
      : "确认删除该环境变量？"
    : showDnsConfirm
    ? dnsPlan
      ? `「${dnsPlanDomain}」在 ${dnsPlan.zone.name} 存在冲突，会导致 522 / pending：\n` +
        dnsPlan.items
          .filter(i => i.action === "delete-create")
          .flatMap(i => i.conflicts ?? [])
          .map(c => `· ${c.type} → ${c.content}`)
          .join("\n") +
        `\n\n将删除冲突并创建 CNAME → ` +
        (dnsPlan.items.find(i => i.type === "CNAME")?.content || "*.pages.dev") +
        `（代理开启）。`
      : "确认修改 DNS 记录？"
    : "确认执行此操作？"

  function closeAllDialogs() {
    setShowDeleteDomain(false)
    setPendingDeleteDomain(null)
    setShowRollback(false)
    setPendingRollback(null)
    setShowDeleteDeploy(false)
    setPendingDeleteDeploy(null)
    setShowDeleteEnv(false)
    setPendingDeleteEnv(null)
    setShowDnsConfirm(false)
    setDnsPlan(null)
    setDnsPlanDomain("")
  }

  function confirmPrimary() {
    if (showDeleteDomain) {
      performDeleteDomain()
      return
    }
    if (showRollback) {
      performRollback()
      return
    }
    if (showDeleteDeploy) {
      performDeleteDeploy()
      return
    }
    if (showDeleteEnv) {
      performDeleteEnv()
      return
    }
    if (showDnsConfirm) {
      performDnsConfirm()
    }
  }

  if (loading && !project && !status) {
    return listLoading({ text: "加载 Pages 项目详情…", navigationTitle: projectName })
  }

  return (
    <List
      navigationTitle={projectName}
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      refreshable={load}
      navigationDestination={{
        content: selectedDeployment ? (
          <PagesDeploymentDetailView
            key={`${selectedDeployment.id}-${deployRouteKey}`}
            projectName={projectName}
            deploymentId={selectedDeployment.id}
            initialDeployment={selectedDeployment}
            {...(project ? { projectSource: project.source ?? null } : {})}
            onUpdate={() => void load()}
          />
        ) : (
          <VStack />
        ),
        isPresented: selectedDeployment !== null,
        onChanged: (presented: boolean) => {
          if (!presented) setSelectedDeployment(null)
        },
      }}
      confirmationDialog={{
        title: dialogTitle,
        titleVisibility: "visible",
        isPresented: anyDialogOpen,
        onChanged: (v: boolean) => {
          if (!v) closeAllDialogs()
        },
        message: <Text>{dialogMessage}</Text>,
        actions: (
          <>
            <Button
              title={
                showDeleteDomain
                  ? "移除"
                  : showRollback
                  ? "回滚"
                  : showDnsConfirm
                  ? "删除并创建"
                  : showDeleteEnv
                  ? "删除变量"
                  : "删除"
              }
              role="destructive"
              action={confirmPrimary}
            />
            <Button title="取消" role="cancel" action={closeAllDialogs} />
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

      {project ? (
        <Section>
          <VStack {...BENTO_ROW_PROPS}>
            {detailBannerCard({
              systemName: "doc.richtext.fill",
              color: BRAND,
              subtitle: pagesDev || "尚未分配域名",
              chips: [
                {
                  text: project.source?.type ? String(project.source.type) : project.source ? "Git 集成" : "直接上传",
                  color: INFO,
                },
                { text: `${deployments.length} 次部署`, color: SUCCESS },
              ],
              idLabel: pagesDev ? "站点" : undefined,
              idValue: pagesDev ? pagesDevHost : undefined,
              onCopyId: pagesDev ? () => handleCopy(pagesDev, "站点链接已复制") : undefined,
            })}
          </VStack>
        </Section>
      ) : null}

      {project ? (
        <Section title="项目概览">
          <HStack spacing={10} padding={BENTO_CARD_INSET} frame={{ maxWidth: "infinity" }} {...BENTO_ROW_PROPS}>
            {kpiTile({
              label: "生产分支",
              value: project.production_branch || editBranch || "main",
              sublabel: "默认发布",
              systemName: "arrow.triangle.branch",
              color: SUCCESS,
            })}
            {kpiTile({
              label: "自定义域名",
              value: `${domains.length} 个`,
              sublabel: "边缘解析",
              systemName: "globe",
              color: HUE_SKY,
            })}
            {kpiTile({
              label: "部署总数",
              value: `${deployments.length} 次`,
              sublabel: "流水线记录",
              systemName: "shippingbox",
              color: BRAND,
            })}
          </HStack>
        </Section>
      ) : null}

      {project ? (
        <Section title="生产分支">
          <FormField
            label="生产分支名"
            value={editBranch}
            onChanged={setEditBranch}
            prompt="main"
            mono
          />
          <Button title="保存生产分支" action={handleSaveBranch} />
        </Section>
      ) : null}

      {project ? (
        <Section title="构建配置">
          <HStack spacing={10} padding={{ top: 2, bottom: 2 }}>
            <Image systemName="hammer.fill" font={14} foregroundStyle={BRAND} />
            <Text font={11} foregroundStyle={TEXT_SECONDARY}>
              用于 Git 集成自动构建。直接上传（Direct Upload）项目可留空。
            </Text>
          </HStack>
          <FormField
            label="构建命令 (Build Command)"
            value={buildCommand}
            onChanged={setBuildCommand}
            prompt="npm run build 或 pnpm build"
            mono
          />
          <FormField
            label="输出目录 (Build Output Directory)"
            value={buildDestDir}
            onChanged={setBuildDestDir}
            prompt="dist 或 build 或 out"
            mono
          />
          <FormField
            label="根目录 (Root Directory)"
            value={buildRootDir}
            onChanged={setBuildRootDir}
            prompt="/ 或 apps/web"
            mono
          />
          <Toggle title="构建缓存" value={buildCaching} onChanged={setBuildCaching} />
          <Button title="保存构建配置" action={handleSaveBuildConfig} />
        </Section>
      ) : null}

      {project ? (
        <Section title={`环境变量 · ${envScope === "production" ? "生产" : "预览"}`}>
          <Picker
            title="环境"
            value={envScope}
            onChanged={(v: string) => setEnvScope(v === "preview" ? "preview" : "production")}
            pickerStyle="menu"
          >
            <Text tag="production">生产</Text>
            <Text tag="preview">预览</Text>
          </Picker>

          <Picker
            title="类型"
            value={envType}
            onChanged={(v: string) => setEnvType(v === "secret_text" ? "secret_text" : "plain_text")}
            pickerStyle="menu"
          >
            <Text tag="plain_text">明文</Text>
            <Text tag="secret_text">加密</Text>
          </Picker>

          <TextField
            title="变量名"
            value={envName}
            onChanged={setEnvName}
            prompt="例如 API_URL"
          />
          <TextField
            title={envType === "secret_text" ? "密钥值" : "变量值"}
            value={envValue}
            onChanged={setEnvValue}
            prompt={envType === "secret_text" ? "不会回显已有加密值" : "变量内容"}
          />
          <Button
            title={envSaving ? "保存中…" : "保存变量"}
            action={handleSaveEnvVar}
          />

          {envVarsList.length === 0 ? (
            emptyRow({ text: "当前环境暂无变量", systemName: "key" })
          ) : (
            envVarsList.map(entry => (
              <HStack
                key={`${entry.environment}-${entry.name}`}
                spacing={12}
                alignment="center"
                trailingSwipeActions={{
                  allowsFullSwipe: false,
                  actions: [
                    <Button
                      title="删除"
                      role="destructive"
                      systemImage="trash"
                      action={() => {
                        setPendingDeleteEnv(entry)
                        setShowDeleteEnv(true)
                      }}
                    />,
                  ],
                }}
              >
                <HStack frame={{ width: 28, alignment: "center" }}>
                  <Image
                    systemName={entry.type === "secret_text" ? "lock.fill" : "textformat"}
                    font={16}
                    foregroundStyle={entry.type === "secret_text" ? WARNING : INFO}
                  />
                </HStack>
                <VStack alignment="leading" spacing={2}>
                  <Text fontWeight="semibold" font={14}>
                    {entry.name}
                  </Text>
                  <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                    {entry.type === "secret_text"
                      ? "加密 · 值已隐藏"
                      : entry.value != null && entry.value !== ""
                      ? entry.value.length > 48
                        ? entry.value.slice(0, 48) + "…"
                        : entry.value
                      : "（空）"}
                  </Text>
                </VStack>
                <Spacer />
                <HStack spacing={14} buttonStyle="borderless">
                  {entry.type === "plain_text" && entry.value ? (
                    <Button
                      action={() => handleCopy(entry.value || "", "变量值已复制")}
                      buttonStyle="borderless"
                    >
                      <Image systemName="doc.on.doc" font={18} foregroundStyle={TEXT_SECONDARY} />
                    </Button>
                  ) : null}
                  <Button action={() => startEditEnv(entry)} buttonStyle="borderless">
                    <Image systemName="pencil" font={18} foregroundStyle={LINK} />
                  </Button>
                  <Button
                    role="destructive"
                    action={() => {
                      setPendingDeleteEnv(entry)
                      setShowDeleteEnv(true)
                    }}
                    buttonStyle="borderless"
                  >
                    <Image systemName="trash" font={18} foregroundStyle={DANGER_STRONG} />
                  </Button>
                </HStack>
              </HStack>
            ))
          )}
        </Section>
      ) : null}

      {project ? (
        <Section title="上传资产">
          <HStack spacing={10}>
            <Image
              systemName={uploading ? "arrow.up.circle.fill" : "folder.badge.plus"}
              font={18}
              foregroundStyle={BRAND}
            />
            <VStack alignment="leading" spacing={2}>
              <Text fontWeight="semibold" font={14}>选择构建目录并部署</Text>
              <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                递归上传目录中的静态资产；单文件最大 25 MiB，最多 20,000 个文件。
              </Text>
            </VStack>
          </HStack>
          {uploadProgress ? (
            <HStack spacing={10}>
              <LoadingIcon />
              <Text font={12} foregroundStyle={TEXT_SECONDARY}>{uploadStatusText(uploadProgress)}</Text>
            </HStack>
          ) : null}
          <Button
            title={uploading ? "上传中…" : "选择目录并上传"}
            action={handleUploadDirectory}
          />
        </Section>
      ) : null}

      <Section title="自定义域名">
        {zones.length > 0 ? (
          <Picker
            title="托管站点"
            value={selectedZoneId}
            onChanged={(val: string) => handleZonePick(val)}
            pickerStyle="menu"
          >
            {zones.map(z => (
              <Text key={z.id} tag={z.id}>
                {z.name}
              </Text>
            ))}
          </Picker>
        ) : (
          <HStack spacing={10}>
            <Image systemName="exclamationmark.triangle" font={15} foregroundStyle={WARNING} />
            <Text font={12} foregroundStyle={TEXT_SECONDARY}>
              账户下暂无站点。请先在 Cloudflare 添加域名并完成 NS 接入。
            </Text>
          </HStack>
        )}

        <FormField
          label="主机名前缀"
          value={domainPrefix}
          onChanged={setDomainPrefix}
          prompt={selectedZoneName ? "留空或 @ 绑定根域名，如 www、blog" : "输入前缀"}
          mono
          note="可用 @ 绑定根域名"
        />

        <Button
          title={
            selectedZoneName
              ? `添加 ${buildCustomDomain(domainPrefix, selectedZoneName) || selectedZoneName}`
              : "添加域名"
          }
          action={handleAddDomain}
        />

        {domains.length === 0 ? (
          emptyRow({ text: "暂无自定义域名", systemName: "globe" })
        ) : (
          domains.map(d => {
            const name = d.name
            const displayName = name.trim().toLowerCase()
            const st = d.status || "active"
            return (
                <HStack
                  key={name}
                  spacing={12}
                  alignment="center"
                  trailingSwipeActions={{
                    allowsFullSwipe: true,
                    actions: [
                      <Button
                        title="移除"
                        role="destructive"
                        systemImage="trash"
                        action={() => {
                          setPendingDeleteDomain(name)
                          setShowDeleteDomain(true)
                        }}
                      />,
                    ],
                  }}
                >
                  {iconBadge({ systemName: "globe", color: HUE_SKY })}
                  <VStack alignment="leading" spacing={3}>
                    <HStack spacing={6} alignment="center">
                      <Text fontWeight="semibold" font={14}>
                        {displayName}
                      </Text>
                      {statusBadge(isDomainActive(st) ? "正常生效" : "等待生效", isDomainActive(st) ? SUCCESS : WARNING)}
                    </HStack>
                    <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                      自定义域名 · {isDomainActive(st) ? "DNS 已配置" : "等待 DNS 解析"}
                    </Text>
                  </VStack>
                  <Spacer />
                  <HStack spacing={12} buttonStyle="borderless">
                    <Button
                      action={() => handleCopy(displayName, "域名已复制")}
                      buttonStyle="borderless"
                    >
                      <Image systemName="doc.on.doc" font={16} foregroundStyle={TEXT_SECONDARY} />
                    </Button>
                  </HStack>
                </HStack>
            )
          })
        )}
      </Section>

      {project
        ? domains
            .filter(domain => !isDomainActive(domain.status))
            .map(domain => {
              const displayName = domain.name.trim().toLowerCase()
              const txtName = validationValue(domain.validation_data, "txt_name")
              const txtValue = validationValue(domain.validation_data, "txt_value")
              const validationError =
                validationValue(domain.validation_data, "error_message") ||
                validationValue(domain.verification_data, "error_message")
              const cnameTarget = pagesCnameTarget(project)

              return (
                <Section key={`validation-${domain.name}`} title={`验证 · ${displayName}`}>
                  <HStack spacing={12} alignment="center">
                    <HStack frame={{ width: 28, alignment: "center" }}>
                      <Image
                        systemName="exclamationmark.triangle.fill"
                        font={16}
                        foregroundStyle={WARNING}
                      />
                    </HStack>
                    <VStack alignment="leading" spacing={2}>
                      <Text fontWeight="semibold" font={14}>
                        等待 DNS 验证
                      </Text>
                      <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                        pages.dev 正常而本域 522，多半是 DNS 未指向 Pages。点右侧执行一键修复
                      </Text>
                    </VStack>
                  </HStack>

                  <HStack spacing={12} alignment="center">
                    <HStack frame={{ width: 28, alignment: "center" }}>
                      <Image systemName="bolt.fill" font={16} foregroundStyle={BRAND} />
                    </HStack>
                    <VStack alignment="leading" spacing={2}>
                      <Text fontWeight="semibold" font={14}>
                        一键配置 DNS
                      </Text>
                      <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                        {dnsApplying
                          ? "正在写入记录…"
                          : "修正冲突 / 创建 CNAME → pages.dev · 橙云"}
                      </Text>
                    </VStack>
                    <Spacer />
                    <HStack spacing={14} buttonStyle="borderless">
                      <Button
                        action={() => handleAutoDNS(domain)}
                        buttonStyle="borderless"
                      >
                        <Image
                          systemName={
                            dnsApplying
                              ? "arrow.triangle.2.circlepath"
                              : "play.circle.fill"
                          }
                          font={22}
                          foregroundStyle={BRAND}
                        />
                      </Button>
                    </HStack>
                  </HStack>

                  <HStack spacing={12} alignment="center">
                    <HStack frame={{ width: 28, alignment: "center" }}>
                      <Image systemName="arrow.triangle.branch" font={16} foregroundStyle={HUE_PURPLE} />
                    </HStack>
                    <VStack alignment="leading" spacing={2}>
                      <HStack spacing={6}>
                        <Text font={11} fontWeight="semibold" foregroundStyle={HUE_PURPLE}>
                          CNAME
                        </Text>
                        <Text fontWeight="semibold" font={13}>
                          {displayName}
                        </Text>
                      </HStack>
                      <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                        → {cnameTarget}
                      </Text>
                    </VStack>
                    <Spacer />
                    <HStack spacing={14} buttonStyle="borderless">
                      <Button
                        action={() => handleCopy(displayName, "名称已复制")}
                        buttonStyle="borderless"
                      >
                        <Image systemName="doc.on.doc" font={18} foregroundStyle={TEXT_SECONDARY} />
                      </Button>
                      <Button
                        action={() => handleCopy(cnameTarget, "目标已复制")}
                        buttonStyle="borderless"
                      >
                        <Image systemName="link" font={18} foregroundStyle={HUE_SKY} />
                      </Button>
                    </HStack>
                  </HStack>

                  {txtName && txtValue ? (
                    <HStack spacing={12} alignment="center">
                      <HStack frame={{ width: 28, alignment: "center" }}>
                        <Image systemName="text.alignleft" font={16} foregroundStyle={WARNING} />
                      </HStack>
                      <VStack alignment="leading" spacing={2}>
                        <HStack spacing={6}>
                          <Text font={11} fontWeight="semibold" foregroundStyle={WARNING}>
                            TXT
                          </Text>
                          <Text fontWeight="semibold" font={13}>
                            {txtName}
                          </Text>
                        </HStack>
                        <Text font={11} foregroundStyle={TEXT_SECONDARY}>
                          {txtValue}
                        </Text>
                      </VStack>
                      <Spacer />
                      <HStack spacing={14} buttonStyle="borderless">
                        <Button
                          action={() => handleCopy(txtName, "TXT 名称已复制")}
                          buttonStyle="borderless"
                        >
                          <Image systemName="doc.on.doc" font={18} foregroundStyle={TEXT_SECONDARY} />
                        </Button>
                        <Button
                          action={() => handleCopy(txtValue, "TXT 值已复制")}
                          buttonStyle="borderless"
                        >
                          <Image systemName="doc.on.doc.fill" font={18} foregroundStyle={WARNING} />
                        </Button>
                      </HStack>
                    </HStack>
                  ) : null}

                  {validationError ? (
                    <HStack spacing={10}>
                      <Image systemName="xmark.circle.fill" font={15} foregroundStyle={DANGER} />
                      <Text font={12} foregroundStyle={DANGER}>
                        {validationError}
                      </Text>
                    </HStack>
                  ) : null}
                </Section>
              )
            })
        : null}

      <PagesDeploymentsSection
        filterEnv={filterEnv}
        onFilterEnvChange={setFilterEnv}
        loading={loading}
        totalCount={deployments.length}
        filtered={filtered}
        onOpenDeployment={handleOpenDeployment}
        onCopyUrl={handleCopyDeploymentUrl}
        onRetry={handleRetryDeployment}
        onRequestRollback={handleRequestRollback}
        onRequestDelete={handleRequestDeleteDeploy}
      />

      <Section title="说明">
        <HStack spacing={10} alignment="top">
          <Image systemName="info.circle" font={16} foregroundStyle={TEXT_SECONDARY} />
          <Text font={12} foregroundStyle={TEXT_SECONDARY}>
            上传使用 Cloudflare Pages 的官方客户端兼容流程；最终部署通过公开 Create deployment API 创建。回滚会基于历史部署新建 production 部署。
          </Text>
        </HStack>
      </Section>
    </List>
  )
}
