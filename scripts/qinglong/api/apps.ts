import { adminApi, api, hasAdminCredentials, isAuthError, isRouteUnsupportedError, unwrapList } from "./client"

export type App = {
  id: number
  name: string
  scopes: string[]
  client_id?: string
  client_secret?: string
}

export type AppPayload = {
  name: string
  scopes: string[]
}

export const APP_SCOPES = [
  "ping",
  "system",
  "envs",
  "logs",
  "crons",
  "subscriptions",
  "configs",
  "scripts",
  "dependencies",
] as const

export const SCOPE_LABELS: Record<string, string> = {
  ping: "连通性",
  system: "系统",
  envs: "环境变量",
  logs: "日志",
  crons: "定时任务",
  subscriptions: "订阅",
  configs: "配置",
  scripts: "脚本",
  dependencies: "依赖",
  apps: "应用",
  dashboard: "仪表盘",
}

async function appsRequest<T>(
  path: string,
  options: { method?: string; body?: unknown } = {},
): Promise<T> {
  if (hasAdminCredentials()) {
    try {
      return await adminApi<T>(path, options)
    } catch (e) {
      if (isRouteUnsupportedError(e)) {
        return api<T>(path, options)
      }
      throw e
    }
  }
  return api<T>(path, options)
}

export function isAppsPermissionError(err: unknown): boolean {
  return isAuthError(err) || isRouteUnsupportedError(err)
}

export async function listApps(): Promise<App[]> {
  const data = await appsRequest<App[] | { data?: App[] } | null>("/apps")
  return unwrapList(data)
}

export async function createApp(body: AppPayload): Promise<App> {
  return appsRequest<App>("/apps", { method: "POST", body })
}

export async function updateApp(id: number, body: AppPayload): Promise<App> {
  return appsRequest<App>("/apps", { method: "PUT", body: { id, ...body } })
}

export async function deleteApps(ids: number[]): Promise<void> {
  await appsRequest("/apps", { method: "DELETE", body: ids })
}

export async function resetAppSecret(id: number): Promise<App> {
  return appsRequest<App>(`/apps/${id}/reset-secret`, { method: "PUT" })
}
