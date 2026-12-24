import {
  Button, HStack, Image, List, Picker, Section, Text, VStack,
  useEffect, useState,
  type VirtualNode,
} from "scripting"
import {
  listWorkerDeployments, listWorkerVersions, rollbackWorkerToVersion,
  type WorkerDeployment, type WorkerVersionSummary,
} from "../API"
import {
  BRAND, DANGER, INFO, LINK, SUCCESS, TEXT_SECONDARY,
} from "../core/theme"
import {
  BENTO_ROW_PROPS, bentoEmptyCard, bentoInfoCard, bentoListCard, detailBannerCard,
} from "./BentoKit"
import { formatDateCompact, listLoading, statusBadge, statusBar } from "./DetailKit"
import { FormActions, FormGroupHeader } from "./FormKit"
import { LoadingIcon } from "./LoadingIcon"
import { WorkerVersionDetailView } from "./WorkerVersionDetailView"
import { glassListProps } from "./glass"

function shortId(id?: string | null, keep = 6): string {
  if (!id) return "-"
  const s = String(id)
  if (s.length <= keep * 2 + 1) return s
  return s.slice(0, keep) + "..." + s.slice(-keep)
}

function sourceLabel(source?: string | null): string {
  const s = String(source || "").toLowerCase()
  if (s === "api") return "API"
  if (s === "wrangler") return "Wrangler"
  if (s === "dash" || s === "dashboard") return "Dashboard"
  if (s === "terraform") return "Terraform"
  if (s === "cf_cli") return "CF CLI"
  if (s === "workersci") return "Workers CI"
  if (!s || s === "unknown") return "-"
  return String(source)
}

function getAnno(annotations: any, key: string): string {
  if (!annotations || typeof annotations !== "object") return ""
  const v = annotations[key]
  return v == null ? "" : String(v)
}

function versionLabel(v?: WorkerVersionSummary | null): string {
  if (!v) return "-"
  if (v.number != null) return "v" + String(v.number)
  return shortId(v.id, 4)
}

function findVersion(
  versions: WorkerVersionSummary[],
  versionId?: string
): WorkerVersionSummary | null {
  if (!versionId) return null
  for (let i = 0; i < versions.length; i++) {
    const item = versions[i]
    if (item && item.id === versionId) return item
  }
  return null
}

function trafficText(
  d: WorkerDeployment | null | undefined,
  versions: WorkerVersionSummary[]
): string {
  if (!d || !d.versions || !Array.isArray(d.versions) || d.versions.length === 0) {
    return "-"
  }
  const parts: string[] = []
  for (let i = 0; i < d.versions.length; i++) {
    const item = d.versions[i]
    if (!item) continue
    const ver = findVersion(versions, item.version_id)
    const name = ver ? versionLabel(ver) : shortId(item.version_id, 4)
    const pct = item.percentage != null ? String(item.percentage) + "%" : "?"
    parts.push(name + " " + pct)
  }
  return parts.length > 0 ? parts.join(" / ") : "-"
}

function isVersionActive(
  versionId: string | undefined,
  active: WorkerDeployment | null
): boolean {
  if (!versionId || !active || !active.versions || !Array.isArray(active.versions)) {
    return false
  }
  for (let i = 0; i < active.versions.length; i++) {
    const item = active.versions[i]
    if (item && item.version_id === versionId) return true
  }
  return false
}

export function WorkerDeploymentsView(props: {
  workerName: string
}): VirtualNode {
  const workerName = props.workerName || ""

  const [tab, setTab] = useState("deployments")
  const [deployments, setDeployments] = useState<WorkerDeployment[]>([])
  const [versions, setVersions] = useState<WorkerVersionSummary[]>([])
  const [loading, setLoading] = useState(true)
  const [refreshing, setRefreshing] = useState(false)
  const [status, setStatus] = useState("")
  const [statusOk, setStatusOk] = useState(true)

  const [pendingVersionId, setPendingVersionId] = useState("")
  const [pendingLabel, setPendingLabel] = useState("")
  const [forceMode, setForceMode] = useState(false)

  const [selectedVersion, setSelectedVersion] = useState<{
    id: string
    number?: number
    isActive: boolean
  } | null>(null)
  const [routeKey, setRouteKey] = useState(0)

  function openVersion(v: WorkerVersionSummary, activeFlag: boolean) {
    setRouteKey(k => k + 1)
    setSelectedVersion({
      id: v.id || "",
      number: v.number,
      isActive: activeFlag,
    })
  }

  async function loadData(silent = false) {
    if (silent) setRefreshing(true)
    else if (deployments.length === 0 && versions.length === 0) setLoading(true)
    setStatus("")
    const errs: string[] = []
    const depsTask = listWorkerDeployments(workerName)
      .then(raw => {
        setDeployments(Array.isArray(raw) ? raw : [])
      })
      .catch(e => {
        errs.push("部署: " + (e instanceof Error ? e.message : String(e)))
      })

    const versTask = listWorkerVersions(workerName, { per_page: 25 })
      .then(raw => {
        setVersions(Array.isArray(raw) ? raw : [])
      })
      .catch(e => {
        errs.push("版本: " + (e instanceof Error ? e.message : String(e)))
      })

    await Promise.all([depsTask, versTask])
    if (errs.length > 0) {
      setStatusOk(false)
      setStatus(errs.join("; "))
    }
    setLoading(false)
    setRefreshing(false)
  }

  useEffect(() => {
    void loadData()
  }, [])

  if (loading && deployments.length === 0 && versions.length === 0 && !status) {
    return listLoading({
      text: "加载部署与版本历史…",
      navigationTitle: `${workerName} 部署历史`,
    })
  }

  const active = deployments.length > 0 ? deployments[0] : null

  function askRollback(versionId: string, label: string) {
    if (!versionId) return
    setPendingVersionId(versionId)
    setPendingLabel(label)
    setForceMode(false)
    setStatus("")
  }

  function cancelRollback() {
    setPendingVersionId("")
    setPendingLabel("")
    setForceMode(false)
  }

  async function doRollback(force: boolean) {
    const versionId = pendingVersionId
    if (!versionId) return
    setLoading(true)
    setStatus("")
    try {
      await rollbackWorkerToVersion(workerName, versionId, {
        message: "Rollback via Cloudflare Script",
        force: force,
      })
      setStatusOk(true)
      setStatus(force ? "已强制回滚到该版本" : "已回滚到该版本")
      cancelRollback()

      await Promise.all([
        listWorkerDeployments(workerName)
          .then(raw => setDeployments(Array.isArray(raw) ? raw : []))
          .catch(() => {}),
        listWorkerVersions(workerName, { per_page: 25 })
          .then(raw => setVersions(Array.isArray(raw) ? raw : []))
          .catch(() => {}),
      ])
    } catch (e) {
      const msg = e instanceof Error ? e.message : String(e)
      const lower = msg.toLowerCase()
      const maybeForce =
        !force &&
        (lower.indexOf("secret") >= 0 ||
          lower.indexOf("force") >= 0 ||
          lower.indexOf("blocked") >= 0 ||
          lower.indexOf("cannot") >= 0)

      setStatusOk(false)
      if (maybeForce) {
        setForceMode(true)
        setStatus(msg + " (可点「强制回滚」)")
      } else {
        setStatus(msg)
      }
    } finally {
      setLoading(false)
    }
  }

  async function handleCopy(text: string) {
    if (!text) return
    try {
      await Pasteboard.setString(text)
      setStatusOk(true)
      setStatus("已复制")
    } catch (e) {
      setStatusOk(false)
      setStatus(e instanceof Error ? e.message : String(e))
    }
  }

  return (
    <List
      navigationTitle="部署与版本"
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      refreshable={() => loadData(true)}
      navigationDestination={{
        content: selectedVersion ? (
          <WorkerVersionDetailView
            key={routeKey}
            workerName={workerName}
            versionId={selectedVersion.id}
            versionNumber={selectedVersion.number}
            isActive={selectedVersion.isActive}
            onRollbackSuccess={() => void loadData(true)}
          />
        ) : (
          <VStack />
        ),
        isPresented: selectedVersion !== null,
        onChanged: (presented: boolean) => {
          if (!presented) setSelectedVersion(null)
        },
      }}
      safeAreaInset={{
        bottom: {
          spacing: 0,
          content: statusBar({ text: status, type: statusOk ? "success" : "error" }),
        },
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
        <VStack {...BENTO_ROW_PROPS}>
          {detailBannerCard({
            systemName: "bolt.horizontal.circle.fill",
            color: BRAND,
            subtitle: workerName || "Cloudflare Worker",
            chips: [
              { text: `${deployments.length} 次部署`, color: SUCCESS },
              { text: `${versions.length} 个版本`, color: INFO },
            ],
            ...(active
              ? {
                  idLabel: "当前活跃",
                  idValue: shortId(active.id, 6),
                  onCopyId: () => handleCopy(active.id || ""),
                  extraLines: [
                    { label: "流量分配", value: trafficText(active, versions) },
                    {
                      label: "发布时间",
                      value: `${formatDateCompact(active.created_on) || "-"} · ${sourceLabel(active.source)}`,
                    },
                  ],
                }
              : {}),
          })}
        </VStack>
      </Section>

      <Section>
        <Picker
          title="视图"
          value={tab}
          onChanged={(v: string) => setTab(v)}
          pickerStyle="segmented"
          {...BENTO_ROW_PROPS}
        >
          <Text tag="deployments">部署历史</Text>
          <Text tag="versions">版本列表</Text>
        </Picker>
      </Section>

      {pendingVersionId ? (
        <Section header={<FormGroupHeader title={forceMode ? "强制回滚确认" : "回滚确认"} />}>
          <Text font={13} foregroundStyle={forceMode ? DANGER : TEXT_SECONDARY}>
            {forceMode
              ? "正常回滚被拦截。确认强制部署: " + (pendingLabel || shortId(pendingVersionId))
              : "将流量切换到: " +
                (pendingLabel || shortId(pendingVersionId)) +
                "。会创建一次新部署。"}
          </Text>
          <FormActions
            submitTitle={forceMode ? "强制回滚" : "确认回滚"}
            onSubmit={() => void doRollback(forceMode)}
            onCancel={cancelRollback}
            systemName="arrow.uturn.backward.circle.fill"
          />
        </Section>
      ) : null}

      {tab === "versions" ? (
        <Section title={`版本列表 (${versions.length})`}>
          {versions.length === 0 ? (
            <VStack {...BENTO_ROW_PROPS}>
              {bentoEmptyCard({
                systemName: "doc.text",
                title: "暂无版本记录",
                subtitle: "每次上传或构建都会生成不可变版本快照",
              })}
            </VStack>
          ) : (
            versions.map((v, idx) => {
              const id = v && v.id ? v.id : "ver-" + String(idx)
              const activeFlag = isVersionActive(v && v.id, active)
              const msg =
                getAnno(v && v.annotations, "workers/message") ||
                getAnno(v && v.annotations, "workers/tag")
              const created =
                v && v.metadata && v.metadata.created_on ? v.metadata.created_on : ""
              const src = v && v.metadata && v.metadata.source ? v.metadata.source : ""

              return (
                <VStack key={id} {...BENTO_ROW_PROPS}>
                  {bentoListCard({
                    systemName: activeFlag ? "checkmark.circle.fill" : "doc.text",
                    color: activeFlag ? SUCCESS : INFO,
                    title: versionLabel(v),
                    badges: activeFlag ? statusBadge("线上", SUCCESS) : undefined,
                    subtitle: `${shortId(v && v.id, 8)} · ${formatDateCompact(created) || "-"} · ${sourceLabel(src)}`,
                    meta: msg || undefined,
                    trailing: (
                      <HStack spacing={12} buttonStyle="borderless">
                        <Button action={() => handleCopy((v && v.id) || "")} buttonStyle="borderless">
                          <Image systemName="doc.on.doc" font={15} foregroundStyle={TEXT_SECONDARY} />
                        </Button>
                        {!activeFlag && v && v.id ? (
                          <Button
                            action={() => askRollback(v.id, versionLabel(v))}
                            buttonStyle="borderless"
                          >
                            <Image
                              systemName="arrow.uturn.backward.circle"
                              font={16}
                              foregroundStyle={LINK}
                            />
                          </Button>
                        ) : null}
                      </HStack>
                    ),
                    showChevron: true,
                    onPress: () => openVersion(v, activeFlag),
                  })}
                </VStack>
              )
            })
          )}
        </Section>
      ) : (
        <Section title={`部署历史 (${deployments.length})`}>
          {deployments.length === 0 ? (
            <VStack {...BENTO_ROW_PROPS}>
              {bentoEmptyCard({
                systemName: "clock",
                title: "暂无部署记录",
                subtitle: "发布 Worker 后此处会记录每次流量变更",
              })}
            </VStack>
          ) : (
            deployments.map((d, idx) => {
              const isActive = idx === 0
              const rowKey = d && d.id ? d.id : "dep-" + String(idx)
              const primary =
                d && d.versions && Array.isArray(d.versions) && d.versions.length > 0
                  ? d.versions[0]
                  : null
              const canRollback =
                !!primary &&
                !!primary.version_id &&
                !isActive &&
                Array.isArray(d.versions) &&
                d.versions.length === 1 &&
                (primary.percentage == null || Number(primary.percentage) >= 100)
              const msg = getAnno(d && d.annotations, "workers/message")

              return (
                <VStack key={rowKey} {...BENTO_ROW_PROPS}>
                  {bentoListCard({
                    systemName: isActive ? "checkmark.circle.fill" : "clock",
                    color: isActive ? SUCCESS : TEXT_SECONDARY,
                    title: shortId(d && d.id, 6),
                    badges: isActive ? statusBadge("当前线上", SUCCESS) : undefined,
                    subtitle: trafficText(d, versions),
                    meta: [
                      formatDateCompact(d && d.created_on) || "-",
                      sourceLabel(d && d.source),
                      msg || null,
                    ]
                      .filter(Boolean)
                      .join(" · "),
                    trailing: (
                      <HStack spacing={12} buttonStyle="borderless">
                        <Button action={() => handleCopy((d && d.id) || "")} buttonStyle="borderless">
                          <Image systemName="doc.on.doc" font={15} foregroundStyle={TEXT_SECONDARY} />
                        </Button>
                        {canRollback ? (
                          <Button
                            action={() =>
                              askRollback(
                                primary.version_id,
                                shortId(primary.version_id, 4)
                              )
                            }
                            buttonStyle="borderless"
                          >
                            <Image
                              systemName="arrow.uturn.backward.circle"
                              font={16}
                              foregroundStyle={LINK}
                            />
                          </Button>
                        ) : null}
                      </HStack>
                    ),
                  })}
                </VStack>
              )
            })
          )}
        </Section>
      )}

      <Section>
        <VStack {...BENTO_ROW_PROPS}>
          {bentoInfoCard({
            title: "部署与版本说明",
            lines: [
              "• 回滚会新建一次部署并将指定版本设为 100% 流量。",
              "• 部署 = 线上流量分配记录；版本 = 不可变的代码与绑定快照。",
            ],
          })}
        </VStack>
      </Section>
    </List>
  )
}
