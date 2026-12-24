import { api, unwrapList } from "./client"
import type {
  CreateDependenceBody,
  Dependence,
  DependenceStatus,
  DependenceType,
} from "./types"

export const DEPENDENCE_TYPES = [
  { value: 0 as DependenceType, key: "nodejs", label: "Node.js" },
  { value: 1 as DependenceType, key: "python3", label: "Python3" },
  { value: 2 as DependenceType, key: "linux", label: "Linux" },
] as const

export const DEPENDENCE_TYPE_LABELS: Record<DependenceType, string> = {
  0: "Node.js",
  1: "Python3",
  2: "Linux",
}

export const DEPENDENCE_STATUS_LABELS: Record<DependenceStatus, string> = {
  0: "安装中",
  1: "已安装",
  2: "安装失败",
  3: "删除中",
  4: "已删除",
  5: "删除失败",
  6: "队列中",
  7: "已取消",
}

export type ListDependenciesQuery = {
  searchValue?: string
  type?: "nodejs" | "python3" | "linux"
  status?: string
}

export async function listDependencies(
  query: ListDependenciesQuery = {},
): Promise<Dependence[]> {
  const params = new URLSearchParams()
  const search = query.searchValue?.trim()
  if (search) params.set("searchValue", search)
  if (query.type) params.set("type", query.type)
  if (query.status) params.set("status", query.status)
  const q = params.toString()
  const data = await api<Dependence[] | { data?: Dependence[] }>(
    `/dependencies${q ? `?${q}` : ""}`,
  )
  return unwrapList(data)
}

export async function getDependency(id: number): Promise<Dependence> {
  return api<Dependence>(`/dependencies/${id}`)
}

export async function createDependencies(
  bodies: CreateDependenceBody[],
): Promise<Dependence[]> {
  const data = await api<Dependence[] | { data?: Dependence[] }>("/dependencies", {
    method: "POST",
    body: bodies,
  })
  return unwrapList(data)
}

export async function deleteDependencies(ids: number[]): Promise<void> {
  await api("/dependencies", { method: "DELETE", body: ids })
}

export async function forceDeleteDependencies(ids: number[]): Promise<void> {
  await api("/dependencies/force", { method: "DELETE", body: ids })
}

export async function reinstallDependencies(ids: number[]): Promise<void> {
  await api("/dependencies/reinstall", { method: "PUT", body: ids })
}

export async function cancelDependencies(ids: number[]): Promise<void> {
  await api("/dependencies/cancel", { method: "PUT", body: ids })
}

export async function getDependencyLog(id: number): Promise<string> {
  const dep = await getDependency(id)
  if (!dep.log || dep.log.length === 0) return ""
  return Array.isArray(dep.log) ? dep.log.join("") : String(dep.log)
}

export function dependenceTypeLabel(type: number): string {
  return DEPENDENCE_TYPE_LABELS[type as DependenceType] ?? `类型 ${type}`
}

export function dependenceStatusLabel(status: number): string {
  return DEPENDENCE_STATUS_LABELS[status as DependenceStatus] ?? `状态 ${status}`
}

export function isDependenceBusy(dep: Dependence): boolean {
  return dep.status === 0 || dep.status === 3 || dep.status === 6
}

export function isDependenceInstalled(dep: Dependence): boolean {
  return dep.status === 1
}

export function isDependenceFailed(dep: Dependence): boolean {
  return dep.status === 2 || dep.status === 5
}
