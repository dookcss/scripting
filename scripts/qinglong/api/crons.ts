import { api, unwrapList } from "./client"
import type { CreateCronBody, Cron, UpdateCronBody } from "./types"

export async function listCrons(): Promise<Cron[]> {
  const data = await api<Cron[] | { data?: Cron[] }>("/crons")
  return unwrapList(data)
}

export async function createCron(body: CreateCronBody): Promise<Cron> {
  return api<Cron>("/crons", { method: "POST", body })
}

export async function updateCron(body: UpdateCronBody): Promise<Cron> {
  return api<Cron>("/crons", { method: "PUT", body })
}

export async function deleteCrons(ids: number[]): Promise<void> {
  await api("/crons", { method: "DELETE", body: ids })
}

export async function runCron(id: number): Promise<void> {
  await api("/crons/run", { method: "PUT", body: [id] })
}

export async function stopCron(id: number): Promise<void> {
  await api("/crons/stop", { method: "PUT", body: [id] })
}

export async function enableCron(id: number): Promise<void> {
  await api("/crons/enable", { method: "PUT", body: [id] })
}

export async function disableCron(id: number): Promise<void> {
  await api("/crons/disable", { method: "PUT", body: [id] })
}

export async function getCron(id: number): Promise<Cron> {
  return api<Cron>(`/crons/${id}`)
}

export async function pinCron(id: number): Promise<void> {
  await api("/crons/pin", { method: "PUT", body: [id] })
}

export async function unpinCron(id: number): Promise<void> {
  await api("/crons/unpin", { method: "PUT", body: [id] })
}

export async function getCronLog(id: number): Promise<string> {
  const data = await api<string | { content?: string; data?: string } | null>(`/crons/${id}/log`)
  if (typeof data === "string") return data
  if (data && typeof data === "object") {
    if (typeof data.content === "string") return data.content
    if (typeof data.data === "string") return data.data
  }
  return data == null ? "" : String(data)
}

export function cronStatusText(item: { status: number; isDisabled?: number }): string {
  if (item.isDisabled === 1 || item.status === 2) return "已禁用"
  switch (item.status) {
    case 0:
      return "运行中"
    case 1:
      return "空闲"
    case 3:
      return "队列中"
    default:
      return `状态${item.status}`
  }
}

export function isCronRunning(item: { status: number }): boolean {
  return item.status === 0
}

export function isCronDisabled(item: { status: number; isDisabled?: number }): boolean {
  return item.isDisabled === 1 || item.status === 2
}

export type CronCategory = "running" | "idle" | "disabled" | "queued"

export function cronCategory(item: { status: number; isDisabled?: number }): CronCategory {
  if (isCronDisabled(item)) return "disabled"
  if (item.status === 0) return "running"
  if (item.status === 3) return "queued"
  return "idle"
}

export function isCronPinned(item: { isPinned?: number; labels?: string[] }): boolean {
  if (item.isPinned === 1) return true
  return !!item.labels?.some(l => l === "TOP" || l === "置顶")
}
