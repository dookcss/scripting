import {
  Button, HStack, Image, List, Section, Spacer, Text, VStack,
  useEffect, useState,
  type VirtualNode,
} from "scripting"
import {
  getPagesDeployment, retryPagesDeployment, rollbackPagesDeployment,
  type PagesDeployment, type PagesProject,
} from "../API"
import {
  INFO, INFO_SOFT, LINK, SUCCESS, TEXT_MUTED, TEXT_SECONDARY, WARNING, WARNING_SOFT,
} from "../core/theme"
import {
  BENTO_CARD_INSET, BENTO_ROW_PROPS, bentoListCard, detailBannerCard,
} from "./BentoKit"
import { formatDate, listLoading, shortId, statusBadge, statusBar } from "./DetailKit"
import { FormStatus } from "./FormKit"
import { LoadingIcon } from "./LoadingIcon"
import { glassListProps } from "./glass"
import {
  getPagesDeploymentStages, getPagesDeploymentStatus, getPagesStageDuration,
  getPagesStatusDisplay, isPagesDirectUpload, parseStageTime,
} from "./pagesDeploymentStatus"

function stageNameLabel(name?: string): string {
  switch (name) {
    case "queued":
      return "排队调度"
    case "initialize":
      return "初始化构建环境"
    case "clone_repo":
      return "克隆代码仓库"
    case "build":
      return "构建打包"
    case "deploy":
      return "边缘网络分发"
    default:
      return name || "未知阶段"
  }
}

function triggerLabel(trigger?: PagesDeployment["deployment_trigger"]): string {
  const t = trigger?.type
  switch (t) {
    case "ad_hoc":
      return "手动触发"
    case "github":
    case "github:push":
      return "GitHub 提交触发"
    case "gitlab":
    case "gitlab:push":
      return "GitLab 提交触发"
    case "deploy_hook":
      return "部署钩子触发"
    case "direct_upload":
      return "直接上传"
    default:
      return t || "常规部署"
  }
}

function renderDeploymentStage(stage: ReturnType<typeof getPagesDeploymentStages>[number], index: number): VirtualNode {
  const { label, icon, color } = getPagesStatusDisplay(stage.status)
  const duration = getPagesStageDuration(stage)
  const startedAt = parseStageTime(stage.started_on)
  const endedAt = parseStageTime(stage.ended_on)
  const endLabel = stage.status === "success" ? "完成于" : "结束于"
  const subtitle = endedAt !== null && (startedAt === null || !duration)
    ? `${endLabel} ${formatDate(stage.ended_on)}`
    : startedAt !== null ? `开始于 ${formatDate(stage.started_on)}` : undefined

  return (
    <VStack key={`${stage.name ?? "stage"}-${index}`} {...BENTO_ROW_PROPS}>
      {bentoListCard({
        leading: (
          <HStack frame={{ width: 28, height: 28, alignment: "center" }}>
            {stage.status === "active" ? <LoadingIcon /> : <Image systemName={icon} font={18} foregroundStyle={color} />}
          </HStack>
        ),
        title: stageNameLabel(stage.name),
        badges: statusBadge(label, color),
        subtitle,
        trailing: duration ? (
          <Text font={12} fontDesign="rounded" foregroundStyle={TEXT_SECONDARY}>{duration}</Text>
        ) : undefined,
        showChevron: false,
      })}
    </VStack>
  )
}

export function PagesDeploymentDetailView(props: {
  projectName: string
  deploymentId: string
  initialDeployment?: PagesDeployment
  projectSource?: PagesProject["source"]
  onUpdate?: () => void
}): VirtualNode {
  const { projectName, deploymentId } = props
  const [deployment, setDeployment] = useState<PagesDeployment | null>(
    props.initialDeployment || null
  )
  const [loading, setLoading] = useState(!props.initialDeployment)
  const [error, setError] = useState("")
  const [status, setStatus] = useState("")
  const [statusType, setStatusType] = useState<"success" | "error" | "info">("info")

  const [showRollbackConfirm, setShowRollbackConfirm] = useState(false)
  const [showRetryConfirm, setShowRetryConfirm] = useState(false)
  const [operating, setOperating] = useState(false)

  async function load() {
    setLoading(true)
    setError("")
    try {
      const res = await getPagesDeployment(projectName, deploymentId)
      setDeployment(res)
    } catch (e: any) {
      setError(e?.message || String(e))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => {
    void load()
  }, [projectName, deploymentId])

  if (loading && !deployment && !error) {
    return listLoading({
      text: "加载部署详情…",
      navigationTitle: `部署 ${shortId(deploymentId, 4)}`,
    })
  }

  async function handleCopy(text: string, label: string) {
    if (!text) return
    try {
      await Pasteboard.setString(text)
      setStatusType("success")
      setStatus(`${label}已复制`)
    } catch {
      setStatusType("error")
      setStatus("复制失败")
    }
  }

  async function handleOpenUrl(url?: string) {
    if (!url) return
    try {
      await Safari.openURL(url)
    } catch (e: any) {
      setStatusType("error")
      setStatus(`打开失败: ${e?.message || String(e)}`)
    }
  }

  async function handleRollback() {
    setShowRollbackConfirm(false)
    setOperating(true)
    setStatus("")
    try {
      await rollbackPagesDeployment(projectName, deploymentId)
      setStatusType("success")
      setStatus("已成功提交回滚请求，正切换至该部署")
      props.onUpdate?.()
      void load()
    } catch (e: any) {
      setStatusType("error")
      setStatus(`回滚失败: ${e?.message || String(e)}`)
    } finally {
      setOperating(false)
    }
  }

  async function handleRetry() {
    setShowRetryConfirm(false)
    setOperating(true)
    setStatus("")
    try {
      await retryPagesDeployment(projectName, deploymentId)
      setStatusType("success")
      setStatus("已触发重新部署")
      props.onUpdate?.()
      void load()
    } catch (e: any) {
      setStatusType("error")
      setStatus(`重试部署失败: ${e?.message || String(e)}`)
    } finally {
      setOperating(false)
    }
  }

  const deploymentStatus = getPagesDeploymentStatus(deployment)
  const deploymentDisplay = getPagesStatusDisplay(deploymentStatus)
  const isDirectUpload = deployment ? isPagesDirectUpload(deployment, props.projectSource) : false
  const stages = deployment ? getPagesDeploymentStages(deployment, isDirectUpload) : []
  const isProd = deployment?.environment === "production"
  const commitMeta = deployment?.deployment_trigger?.metadata
  const filesMap = deployment?.files || {}
  const fileKeys = Object.keys(filesMap)

  return (
    <List
      navigationTitle={`部署 ${deployment?.short_id || shortId(deploymentId, 4)}`}
      navigationBarTitleDisplayMode="inline"
      listStyle="insetGroup"
      {...glassListProps()}
      refreshable={load}
      safeAreaInset={{
        bottom: { spacing: 0, content: statusBar({ text: status, type: statusType }) },
      }}
      toolbar={{
        topBarTrailing: (
          <Button action={() => void load()} buttonStyle="borderless">
            {loading || operating ? (
              <LoadingIcon />
            ) : (
              <Image systemName="arrow.clockwise" font={17} foregroundStyle={LINK} />
            )}
          </Button>
        ),
      }}
      confirmationDialog={{
        title: showRollbackConfirm ? "确认回滚部署" : "确认重新部署",
        titleVisibility: "visible",
        isPresented: showRollbackConfirm || showRetryConfirm,
        onChanged: (v: boolean) => {
          if (!v) {
            setShowRollbackConfirm(false)
            setShowRetryConfirm(false)
          }
        },
        message: (
          <Text>
            {showRollbackConfirm
              ? `确定要将项目 ${projectName} 的生产流量立即回滚至此部署 (${deployment?.short_id || deploymentId.slice(0, 8)}) 吗？`
              : `确定要重试执行项目 ${projectName} 的此次部署吗？`}
          </Text>
        ),
        actions: (
          <>
            {showRollbackConfirm ? (
              <Button
                title="立即回滚至此部署"
                role="destructive"
                action={() => void handleRollback()}
              />
            ) : (
              <Button
                title="重新部署"
                action={() => void handleRetry()}
              />
            )}
            <Button
              title="取消"
              role="cancel"
              action={() => {
                setShowRollbackConfirm(false)
                setShowRetryConfirm(false)
              }}
            />
          </>
        ),
      }}
    >

      <Section>
        <VStack {...BENTO_ROW_PROPS}>
          {detailBannerCard({
            systemName: deploymentDisplay.icon,
            color: deploymentDisplay.color,
            subtitle: `${projectName} · ${deployment?.short_id || shortId(deploymentId, 4)}`,
            chips: [
              { text: isProd ? "生产环境" : "预览环境", color: isProd ? SUCCESS : INFO },
              { text: deploymentDisplay.label, color: deploymentDisplay.color },
            ],
            idLabel: "部署 ID",
            idValue: shortId(deploymentId, 8),
            onCopyId: () => handleCopy(deploymentId, "部署 ID"),
            ...(deployment?.url
              ? {
                  openUrlLabel: "访问预览",
                  onOpenUrl: () => handleOpenUrl(deployment.url),
                }
              : {}),
          })}
        </VStack>
      </Section>

      <Section>
        <HStack spacing={10} padding={BENTO_CARD_INSET} frame={{ maxWidth: "infinity" }} {...BENTO_ROW_PROPS}>
          <Button action={() => setShowRetryConfirm(true)} buttonStyle="plain" frame={{ maxWidth: "infinity" }}>
            <HStack
              spacing={6}
              padding={{ top: 12, bottom: 12, leading: 14, trailing: 14 }}
              background={{
                style: WARNING_SOFT as any,
                shape: { type: "rect", cornerRadius: 14 },
              }}
              frame={{ maxWidth: "infinity", alignment: "center" }}
            >
              <Image systemName="arrow.clockwise" font={14} foregroundStyle={WARNING} />
              <Text font={14} fontWeight="semibold" foregroundStyle={WARNING}>重新部署</Text>
            </HStack>
          </Button>

          {isProd || deploymentStatus === "success" ? (
            <Button action={() => setShowRollbackConfirm(true)} buttonStyle="plain" frame={{ maxWidth: "infinity" }}>
              <HStack
                spacing={6}
                padding={{ top: 12, bottom: 12, leading: 14, trailing: 14 }}
                background={{
                  style: INFO_SOFT as any,
                  shape: { type: "rect", cornerRadius: 14 },
                }}
                frame={{ maxWidth: "infinity", alignment: "center" }}
              >
                <Image systemName="arrow.uturn.backward.circle" font={14} foregroundStyle={LINK} />
                <Text font={14} fontWeight="semibold" foregroundStyle={LINK}>回滚至此部署</Text>
              </HStack>
            </Button>
          ) : null}
        </HStack>
      </Section>

      {error ? (
        <Section title="错误">
          <FormStatus text={error} type="error" />
        </Section>
      ) : null}

      {stages.length > 0 ? (
        <Section title={isDirectUpload ? "部署流程 · 直接上传" : "构建流水线"}>
          {stages.map(renderDeploymentStage)}
        </Section>
      ) : null}

      <Section title="触发与提交">
        <HStack>
          <Text font={13} foregroundStyle={TEXT_MUTED}>触发方式</Text>
          <Spacer />
          <Text font={13}>{isDirectUpload ? "直接上传" : triggerLabel(deployment?.deployment_trigger)}</Text>
        </HStack>

        {commitMeta?.branch ? (
          <HStack>
            <Text font={13} foregroundStyle={TEXT_MUTED}>构建分支</Text>
            <Spacer />
            <HStack spacing={4}>
              <Image systemName="arrow.triangle.branch" font={12} foregroundStyle={INFO} />
              <Text font={13} fontWeight="medium">{commitMeta.branch}</Text>
            </HStack>
          </HStack>
        ) : null}

        {commitMeta?.commit_hash ? (
          <HStack>
            <Text font={13} foregroundStyle={TEXT_MUTED}>Commit Hash</Text>
            <Spacer />
            <Text font={12} fontDesign="monospaced" foregroundStyle={LINK}>
              {commitMeta.commit_hash.slice(0, 10)}
            </Text>
          </HStack>
        ) : null}

        {commitMeta?.commit_message ? (
          <VStack alignment="leading" spacing={4}>
            <Text font={13} foregroundStyle={TEXT_MUTED}>提交信息</Text>
            <Text font={13}>{commitMeta.commit_message}</Text>
          </VStack>
        ) : null}

        <HStack>
          <Text font={13} foregroundStyle={TEXT_MUTED}>部署时间</Text>
          <Spacer />
          <Text font={13}>{formatDate(deployment?.created_on)}</Text>
        </HStack>
      </Section>

      {fileKeys.length > 0 ? (
        <Section title={`静态产物文件 (${fileKeys.length})`}>
          {fileKeys.slice(0, 50).map((path, idx) => (
            <HStack key={idx} spacing={10} alignment="center">
              <Image systemName="doc" font={13} foregroundStyle={TEXT_SECONDARY} />
              <Text font={13} lineLimit={1}>{path}</Text>
              <Spacer />
              <Text font={11} fontDesign="monospaced" foregroundStyle={TEXT_SECONDARY}>
                {shortId(filesMap[path], 4)}
              </Text>
            </HStack>
          ))}
          {fileKeys.length > 50 ? (
            <Text font={12} foregroundStyle={TEXT_SECONDARY}>
              仅展示前 50 个文件，共 {fileKeys.length} 个
            </Text>
          ) : null}
        </Section>
      ) : null}
    </List>
  )
}
