import { CFError, cfRequest, getConfig, mapAuthError, pickList } from "./client"
import {
  fetchCachedResourceList,
  getCachedResourceList,
  invalidateResourceCache,
} from "./resourceCache"

export interface PagesBuildConfig {
  build_command?: string | null
  destination_dir?: string | null
  root_dir?: string | null
  build_caching?: boolean
  web_analytics_tag?: string | null
  web_analytics_token?: string | null
}

export type PagesEnvVarType = "plain_text" | "secret_text"

export interface PagesEnvVar {
  type: PagesEnvVarType
  value?: string | null
}

export type PagesEnvVarsMap = Record<string, PagesEnvVar | null>

export type PagesDeployEnv = "production" | "preview"

export interface PagesDeploymentEnvConfig {
  env_vars?: PagesEnvVarsMap | null
  [key: string]: any
}

export interface PagesDeploymentConfigs {
  production?: PagesDeploymentEnvConfig | null
  preview?: PagesDeploymentEnvConfig | null
}

export interface PagesEnvVarEntry {
  name: string
  type: PagesEnvVarType
  value?: string
  environment: PagesDeployEnv
}

export interface PagesDeploymentStage {
  name?: string
  status?: string
  started_on?: string | null
  ended_on?: string | null
}

export interface PagesDeployment {
  id: string
  short_id?: string
  project_id?: string
  project_name?: string
  environment?: string
  url?: string
  aliases?: string[] | null
  created_on?: string
  modified_on?: string
  latest_stage?: PagesDeploymentStage | null
  stages?: PagesDeploymentStage[]
  deployment_trigger?: {
    type?: string
    metadata?: {
      branch?: string
      commit_hash?: string
      commit_message?: string
      commit_dirty?: boolean
    }
  }
  build_config?: PagesBuildConfig
  source?: PagesProject["source"]
  is_skipped?: boolean
  production_branch?: string
  files?: Record<string, string>
  compatibility_date?: string
  usage_model?: string
}

export interface PagesProject {
  id?: string
  name: string
  subdomain?: string
  domains?: string[]
  created_on?: string
  production_branch?: string
  production_script_name?: string
  preview_script_name?: string
  build_config?: PagesBuildConfig
  deployment_configs?: PagesDeploymentConfigs | Record<string, any>
  source?: {
    type?: string
    config?: Record<string, any>
  } | null
  canonical_deployment?: PagesDeployment | null
  latest_deployment?: PagesDeployment | null
}

export interface PagesDomain {
  id?: string
  name: string
  status?: string
  verification_data?: Record<string, any>
  validation_data?: Record<string, any>
  certificate_authority?: string
  created_on?: string
  domain_id?: string
  zone_tag?: string
}

export interface CreatePagesProjectInput {
  name: string
  production_branch?: string
  build_config?: PagesBuildConfig
}

function mapPagesAuthError(e: unknown): never {
  mapAuthError(
    e,
    "当前 Token 缺少 Cloudflare Pages 权限。" +
      "请在 API Token 中添加 Account → Cloudflare Pages：读取 / 编辑。",
  )
}

export async function getCachedPagesProjects(): Promise<PagesProject[] | null> {
  return getCachedResourceList<PagesProject>("pages")
}

export async function listPagesProjects(options?: { force?: boolean }): Promise<PagesProject[]> {
  return fetchCachedResourceList<PagesProject>(
    "pages",
    async () => {
      const cfg = await getConfig()
      try {
        const res = await cfRequest<any>("GET", `/accounts/${cfg.accountId}/pages/projects`)
        return pickList<PagesProject>(res)
      } catch (e) {
        mapPagesAuthError(e)
      }
    },
    options,
  )
}

export async function getPagesProject(projectName: string): Promise<PagesProject> {
  const cfg = await getConfig()
  try {
    return await cfRequest<PagesProject>(
      "GET",
      `/accounts/${cfg.accountId}/pages/projects/${encodeURIComponent(projectName)}`
    )
  } catch (e) {
    mapPagesAuthError(e)
  }
}

export async function createPagesProject(
  input: CreatePagesProjectInput
): Promise<PagesProject> {
  const cfg = await getConfig()
  const body: Record<string, any> = {
    name: input.name.trim().toLowerCase(),
    production_branch: (input.production_branch || "main").trim() || "main",
  }
  if (input.build_config) body.build_config = input.build_config
  try {
    const created = await cfRequest<PagesProject>(
      "POST",
      `/accounts/${cfg.accountId}/pages/projects`,
      body
    )
    invalidateResourceCache("pages")
    return created
  } catch (e) {
    mapPagesAuthError(e)
  }
}

export async function updatePagesProject(
  projectName: string,
  patch: {
    production_branch?: string
    build_config?: PagesBuildConfig
    deployment_configs?: PagesDeploymentConfigs
  }
): Promise<PagesProject> {
  const cfg = await getConfig()
  const body: Record<string, any> = {}
  if (patch.production_branch != null) body.production_branch = patch.production_branch
  if (patch.build_config != null) body.build_config = patch.build_config
  if (patch.deployment_configs != null) body.deployment_configs = patch.deployment_configs
  try {
    return await cfRequest<PagesProject>(
      "PATCH",
      `/accounts/${cfg.accountId}/pages/projects/${encodeURIComponent(projectName)}`,
      body
    )
  } catch (e) {
    mapPagesAuthError(e)
  }
}

export function listPagesEnvVars(
  project: PagesProject,
  environment: PagesDeployEnv
): PagesEnvVarEntry[] {
  const raw = project.deployment_configs?.[environment]?.env_vars
  if (!raw || typeof raw !== "object") return []
  const entries: PagesEnvVarEntry[] = []
  for (const [name, val] of Object.entries(raw as Record<string, unknown>)) {
    if (!val || typeof val !== "object") continue
    const v = val as { type?: string; value?: unknown }
    const type: PagesEnvVarType =
      v.type === "secret_text" ? "secret_text" : "plain_text"
    entries.push({
      name,
      type,
      value: v.value != null ? String(v.value) : undefined,
      environment,
    })
  }
  entries.sort((a, b) => a.name.localeCompare(b.name))
  return entries
}

export async function setPagesEnvVar(
  projectName: string,
  environment: PagesDeployEnv,
  name: string,
  type: PagesEnvVarType,
  value: string
): Promise<PagesProject> {
  const key = name.trim()
  if (!key) throw new CFError("环境变量名不能为空", 0, [])
  return updatePagesProject(projectName, {
    deployment_configs: {
      [environment]: {
        env_vars: {
          [key]: { type, value },
        },
      },
    },
  })
}

export async function deletePagesEnvVar(
  projectName: string,
  environment: PagesDeployEnv,
  name: string
): Promise<PagesProject> {
  const key = name.trim()
  if (!key) throw new CFError("环境变量名不能为空", 0, [])
  return updatePagesProject(projectName, {
    deployment_configs: {
      [environment]: {
        env_vars: {
          [key]: null,
        },
      },
    },
  })
}

export async function updatePagesBuildConfig(
  projectName: string,
  build: {
    build_command?: string
    destination_dir?: string
    root_dir?: string
    build_caching?: boolean
  }
): Promise<PagesProject> {
  const build_config: PagesBuildConfig = {}
  if (build.build_command !== undefined) {
    const v = build.build_command.trim()
    build_config.build_command = v || null
  }
  if (build.destination_dir !== undefined) {
    const v = build.destination_dir.trim()
    build_config.destination_dir = v || null
  }
  if (build.root_dir !== undefined) {
    const v = build.root_dir.trim()
    build_config.root_dir = v || null
  }
  if (build.build_caching !== undefined) {
    build_config.build_caching = build.build_caching
  }
  return updatePagesProject(projectName, { build_config })
}

export async function deletePagesProject(projectName: string): Promise<void> {
  const cfg = await getConfig()
  try {
    await cfRequest(
      "DELETE",
      `/accounts/${cfg.accountId}/pages/projects/${encodeURIComponent(projectName)}`
    )
    invalidateResourceCache("pages")
  } catch (e) {
    mapPagesAuthError(e)
  }
}

export async function listPagesDeployments(
  projectName: string,
  options: { env?: string; page?: number; per_page?: number } = {}
): Promise<PagesDeployment[]> {
  const cfg = await getConfig()
  const params: string[] = []
  if (options.env === "production" || options.env === "preview") {
    params.push(`env=${options.env}`)
  }
  const page = options.page != null ? Math.floor(Number(options.page)) : 1
  if (Number.isFinite(page) && page >= 1) {
    params.push(`page=${page}`)
  }
  let perPage = options.per_page != null ? Math.floor(Number(options.per_page)) : 25
  if (!Number.isFinite(perPage) || perPage < 1) perPage = 25
  if (perPage > 25) perPage = 25
  params.push(`per_page=${perPage}`)

  const qs = params.length ? `?${params.join("&")}` : ""
  try {
    const res = await cfRequest<any>(
      "GET",
      `/accounts/${cfg.accountId}/pages/projects/${encodeURIComponent(projectName)}/deployments${qs}`
    )
    return pickList<PagesDeployment>(res)
  } catch (e) {
    mapPagesAuthError(e)
  }
}

export async function getPagesDeployment(
  projectName: string,
  deploymentId: string
): Promise<PagesDeployment> {
  const cfg = await getConfig()
  try {
    return await cfRequest<PagesDeployment>(
      "GET",
      `/accounts/${cfg.accountId}/pages/projects/${encodeURIComponent(projectName)}/deployments/${encodeURIComponent(deploymentId)}`
    )
  } catch (e) {
    mapPagesAuthError(e)
  }
}

export async function retryPagesDeployment(
  projectName: string,
  deploymentId: string
): Promise<PagesDeployment> {
  const cfg = await getConfig()
  try {
    return await cfRequest<PagesDeployment>(
      "POST",
      `/accounts/${cfg.accountId}/pages/projects/${encodeURIComponent(projectName)}/deployments/${encodeURIComponent(deploymentId)}/retry`
    )
  } catch (e) {
    mapPagesAuthError(e)
  }
}

export async function rollbackPagesDeployment(
  projectName: string,
  deploymentId: string
): Promise<PagesDeployment> {
  const cfg = await getConfig()
  try {
    return await cfRequest<PagesDeployment>(
      "POST",
      `/accounts/${cfg.accountId}/pages/projects/${encodeURIComponent(projectName)}/deployments/${encodeURIComponent(deploymentId)}/rollback`
    )
  } catch (e) {
    mapPagesAuthError(e)
  }
}

export async function deletePagesDeployment(
  projectName: string,
  deploymentId: string
): Promise<void> {
  const cfg = await getConfig()
  try {
    await cfRequest(
      "DELETE",
      `/accounts/${cfg.accountId}/pages/projects/${encodeURIComponent(projectName)}/deployments/${encodeURIComponent(deploymentId)}`
    )
  } catch (e) {
    mapPagesAuthError(e)
  }
}

export async function listPagesDomains(projectName: string): Promise<PagesDomain[]> {
  const cfg = await getConfig()

  const toDomain = (d: any): PagesDomain =>
    typeof d === "string" ? { name: d } : { name: String(d.name ?? d), ...d }

  try {
    const res = await cfRequest<any>(
      "GET",
      `/accounts/${cfg.accountId}/pages/projects/${encodeURIComponent(projectName)}/domains`
    )
    const list = pickList<any>(res)

    if (Array.isArray(res) || Array.isArray(res?.result)) {
      return list.map(toDomain)
    }
  } catch {
  }
  try {
    const project = await getPagesProject(projectName)
    return (project.domains ?? []).map(name => ({ name }))
  } catch (e) {
    mapPagesAuthError(e)
  }
}

export async function addPagesDomain(
  projectName: string,
  domainName: string
): Promise<PagesDomain> {
  const cfg = await getConfig()
  try {
    return await cfRequest<PagesDomain>(
      "POST",
      `/accounts/${cfg.accountId}/pages/projects/${encodeURIComponent(projectName)}/domains`,
      { name: domainName.trim() }
    )
  } catch (e) {
    mapPagesAuthError(e)
  }
}

export async function deletePagesDomain(
  projectName: string,
  domainName: string
): Promise<void> {
  const cfg = await getConfig()
  try {
    await cfRequest(
      "DELETE",
      `/accounts/${cfg.accountId}/pages/projects/${encodeURIComponent(projectName)}/domains/${encodeURIComponent(domainName)}`
    )
  } catch (e) {
    mapPagesAuthError(e)
  }
}
