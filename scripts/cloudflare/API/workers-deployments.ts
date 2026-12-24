import { cfRequest, getConfig, mapAuthError, pickList } from "./client"
import type { Binding } from "./workers"

function mapWorkerAuthError(e: unknown): never {
  mapAuthError(
    e,
    "当前 Token 缺少 Cloudflare Workers 权限。" +
      "请在 API Token 中添加 Account → Workers Scripts：读取 / 编辑。",
  )
}

export interface WorkerVersionMetadata {
  author_email?: string
  author_id?: string
  created_on?: string
  modified_on?: string
  hasPreview?: boolean
  source?: string
}

export interface WorkerVersionSummary {
  id: string
  number?: number
  metadata?: WorkerVersionMetadata
  annotations?: {
    "workers/message"?: string
    "workers/tag"?: string
    "workers/triggered_by"?: string
    [key: string]: any
  }
}

export interface WorkerVersionDetail extends WorkerVersionSummary {
  resources?: {
    bindings?: Binding[]
    script?: any
    script_runtime?: any
  }
}

export interface WorkerDeploymentVersionRef {
  percentage: number
  version_id: string
}

export interface WorkerDeployment {
  id: string
  created_on: string
  source: string
  strategy: "percentage" | string
  versions: WorkerDeploymentVersionRef[]
  annotations?: {
    "workers/message"?: string
    "workers/triggered_by"?: string
    [key: string]: any
  }
  author_email?: string
}

export async function listWorkerDeployments(
  scriptName: string
): Promise<WorkerDeployment[]> {
  const cfg = await getConfig()
  try {
    const res = await cfRequest<any>(
      "GET",
      `/accounts/${cfg.accountId}/workers/scripts/${encodeURIComponent(scriptName)}/deployments`
    )
    return pickList<WorkerDeployment>(res, "deployments")
  } catch (e) {
    mapWorkerAuthError(e)
  }
}

 async function createWorkerDeployment(
  scriptName: string,
  options: {
    versionId: string
    percentage?: number
    message?: string
    force?: boolean
  }
): Promise<WorkerDeployment> {
  const cfg = await getConfig()
  const percentage = options.percentage != null ? Number(options.percentage) : 100
  const body: Record<string, any> = {
    strategy: "percentage",
    versions: [
      {
        percentage: Number.isFinite(percentage) ? percentage : 100,
        version_id: options.versionId,
      },
    ],
  }
  if (options.message?.trim()) {
    body.annotations = { "workers/message": options.message.trim() }
  }
  const qs = options.force ? "?force=true" : ""
  return await cfRequest<WorkerDeployment>(
    "POST",
    `/accounts/${cfg.accountId}/workers/scripts/${encodeURIComponent(scriptName)}/deployments${qs}`,
    body
  )
}

export async function rollbackWorkerToVersion(
  scriptName: string,
  versionId: string,
  options: { message?: string; force?: boolean } = {}
): Promise<WorkerDeployment> {
  return createWorkerDeployment(scriptName, {
    versionId,
    percentage: 100,
    message: options.message ?? "Rollback via Cloudflare Script",
    force: options.force,
  })
}

export async function listWorkerVersions(
  scriptName: string,
  options: { page?: number; per_page?: number; deployable?: boolean } = {}
): Promise<WorkerVersionSummary[]> {
  const cfg = await getConfig()
  const params: string[] = []
  if (options.deployable) params.push("deployable=true")
  const page = options.page != null ? Math.floor(Number(options.page)) : 1
  if (Number.isFinite(page) && page >= 1) params.push(`page=${page}`)
  let perPage = options.per_page != null ? Math.floor(Number(options.per_page)) : 25
  if (!Number.isFinite(perPage) || perPage < 1) perPage = 25
  if (perPage > 50) perPage = 50
  params.push(`per_page=${perPage}`)
  const qs = params.length ? `?${params.join("&")}` : ""
  try {
    const res = await cfRequest<any>(
      "GET",
      `/accounts/${cfg.accountId}/workers/scripts/${encodeURIComponent(scriptName)}/versions${qs}`
    )
    return pickList<WorkerVersionSummary>(res, "items")
  } catch (e) {
    mapWorkerAuthError(e)
  }
}

export async function getWorkerVersion(
  scriptName: string,
  versionId: string
): Promise<WorkerVersionDetail> {
  const cfg = await getConfig()
  try {
    return await cfRequest<WorkerVersionDetail>(
      "GET",
      `/accounts/${cfg.accountId}/workers/scripts/${encodeURIComponent(scriptName)}/versions/${encodeURIComponent(versionId)}`
    )
  } catch (e) {
    mapWorkerAuthError(e)
  }
}
