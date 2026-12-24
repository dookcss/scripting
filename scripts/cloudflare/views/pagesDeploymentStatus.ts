import type { PagesDeployment, PagesDeploymentStage, PagesProject } from "../API"
import { DANGER, INFO, SUCCESS, TEXT_SECONDARY, type ColorToken } from "../core/theme"

const DEPLOYMENT_STATUS_DISPLAY = {
  success: { label: "成功", icon: "checkmark.circle.fill", color: SUCCESS },
  failure: { label: "失败", icon: "xmark.circle.fill", color: DANGER },
  active: { label: "进行中", icon: "arrow.2.circlepath.circle.fill", color: INFO },
  idle: { label: "等待中", icon: "circle.dotted", color: TEXT_SECONDARY },
  canceled: { label: "已取消", icon: "minus.circle", color: TEXT_SECONDARY },
  skipped: { label: "已跳过", icon: "slash.circle", color: TEXT_SECONDARY },
  ended: { label: "已结束", icon: "clock", color: TEXT_SECONDARY },
  notApplicable: { label: "不适用", icon: "minus.circle", color: TEXT_SECONDARY },
  notRecorded: { label: "无执行记录", icon: "circle.dotted", color: TEXT_SECONDARY },
  unknown: { label: "未知", icon: "questionmark.circle", color: TEXT_SECONDARY },
} satisfies Record<string, { label: string; icon: string; color: ColorToken }>

type Status = "success" | "failure" | "active" | "idle" | "canceled" | "skipped" | "unknown"
type StageStatus = keyof typeof DEPLOYMENT_STATUS_DISPLAY

interface DisplayStage extends PagesDeploymentStage {
  status: StageStatus
}

const BUILD_STAGES = new Set(["initialize", "clone_repo", "build"])
const PIPELINE_ORDER = ["queued", "initialize", "clone_repo", "build", "deploy"]

function normalizeStatus(status?: string | null): Status {
  switch (status?.toLowerCase()) {
    case "success": return "success"
    case "failure":
    case "failed": return "failure"
    case "active":
    case "active_deployment":
    case "building":
    case "deploying": return "active"
    case "idle": return "idle"
    case "canceled":
    case "cancelled": return "canceled"
    case "skipped": return "skipped"
    default: return "unknown"
  }
}

export function getPagesStatusDisplay(status: StageStatus) {
  return DEPLOYMENT_STATUS_DISPLAY[status]
}

export function getPagesDeploymentStatus(deployment?: PagesDeployment | null): Status {
  const latest = deployment?.latest_stage
  if (deployment?.is_skipped) return "skipped"
  const status = normalizeStatus(latest?.status)
  return status === "success" && latest?.name && latest.name !== "deploy" ? "active" : status
}

export function isPagesDirectUpload(
  deployment: PagesDeployment,
  projectSource: PagesProject["source"],
): boolean {
  const trigger = deployment.deployment_trigger?.type
  if (trigger === "direct_upload") return true
  if (trigger === "deploy_hook" || trigger?.startsWith("github") || trigger?.startsWith("gitlab")) return false
  const source = deployment.source !== undefined ? deployment.source : projectSource
  return source === null
}

function getDisplayStageStatus(
  stage: PagesDeploymentStage,
  hasMovedPastStage: boolean,
  isDirectUpload: boolean,
): StageStatus {
  const status = normalizeStatus(stage.status)
  if (status === "active" && (hasMovedPastStage || parseStageTime(stage.ended_on) !== null)) return "ended"
  if (status !== "idle") return status

  if (parseStageTime(stage.started_on) !== null || parseStageTime(stage.ended_on) !== null) {
    return hasMovedPastStage ? "ended" : "idle"
  }
  if (isDirectUpload && BUILD_STAGES.has(stage.name ?? "")) return "notApplicable"
  return hasMovedPastStage ? "notRecorded" : "idle"
}

export function getPagesDeploymentStages(deployment: PagesDeployment, isDirectUpload: boolean): DisplayStage[] {
  const status = getPagesDeploymentStatus(deployment)
  const isTerminal = status === "success" || status === "failure" || status === "canceled" || status === "skipped"
  const latest = deployment.latest_stage
  const latestIndex = PIPELINE_ORDER.indexOf(latest?.name ?? "")
  const stages = Array.isArray(deployment.stages) ? deployment.stages : []
  const records = latest?.name && !stages.some(stage => stage.name === latest.name)
    ? [...stages, latest]
    : stages

  return records.map(stage => {
    const current = latest?.name && stage.name === latest.name
      ? {
          ...stage,
          status: latest.status ?? stage.status,
          started_on: latest.started_on ?? stage.started_on,
          ended_on: latest.ended_on ?? stage.ended_on,
        }
      : stage
    const stageIndex = PIPELINE_ORDER.indexOf(current.name ?? "")
    const hasMovedPastStage = isTerminal || (stageIndex >= 0 && stageIndex < latestIndex)
    return { ...current, status: getDisplayStageStatus(current, hasMovedPastStage, isDirectUpload) }
  })
}

export function parseStageTime(value?: string | null): number | null {
  if (!value) return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : null
}

export function getPagesStageDuration(stage: PagesDeploymentStage): string {
  const start = parseStageTime(stage.started_on)
  const end = parseStageTime(stage.ended_on)
  if (start === null || end === null || end < start) return ""

  const seconds = (end - start) / 1000
  if (seconds < 1) return "< 1 秒"
  if (seconds < 59.95) return `${seconds.toFixed(1)} 秒`
  const rounded = Math.round(seconds)
  return `${Math.floor(rounded / 60)} 分 ${rounded % 60} 秒`
}
