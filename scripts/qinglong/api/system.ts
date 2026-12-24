import { api, isRouteUnsupportedError } from "./client"

export type SystemInfo = {
  isInitialized?: boolean
  version: string
  publishTime?: number
  branch?: string
  changeLog?: string
  changeLogLink?: string
}

export type SystemConfig = {
  logRemoveFrequency?: number | null
  cronConcurrency?: number | null
  [key: string]: unknown
}

export type UpdateCheckResult = {
  hasNewVersion: boolean
  lastVersion?: string
  lastLog?: string
}

export async function getSystemInfo(): Promise<SystemInfo> {
  return api<SystemInfo>("/system")
}

export async function getSystemConfig(): Promise<SystemConfig> {
  return api<SystemConfig>("/system/config")
}

export async function getLogRemoveFrequency(): Promise<number> {
  try {
    const cfg = await getSystemConfig()
    const v = cfg?.logRemoveFrequency
    return typeof v === "number" ? v : 0
  } catch (e) {
    if (!isRouteUnsupportedError(e)) throw e
    const data = await api<{ frequency?: number; logRemoveFrequency?: number } | null>(
      "/system/log/remove",
    )
    if (data && typeof data.frequency === "number") return data.frequency
    if (data && typeof data.logRemoveFrequency === "number") return data.logRemoveFrequency
    return 0
  }
}

export async function updateLogRemoveFrequency(frequency: number): Promise<void> {
  try {
    await api("/system/config/log-remove-frequency", {
      method: "PUT",
      body: { logRemoveFrequency: frequency },
    })
  } catch (e) {
    if (!isRouteUnsupportedError(e)) throw e
    await api("/system/log/remove", { method: "PUT", body: { frequency } })
  }
}

export async function checkUpdate(): Promise<UpdateCheckResult> {
  return api<UpdateCheckResult>("/system/update-check", { method: "PUT" })
}

export async function updateSystem(): Promise<void> {
  await api("/system/update", { method: "PUT" })
}
