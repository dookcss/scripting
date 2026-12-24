import { api, unwrapList } from "./client"
import type { CreateSubscriptionBody, Subscription, UpdateSubscriptionBody } from "./types"

export async function listSubscriptions(searchValue?: string): Promise<Subscription[]> {
  const q = searchValue?.trim()
    ? `?searchValue=${encodeURIComponent(searchValue.trim())}`
    : ""
  const data = await api<Subscription[] | { data?: Subscription[] }>(`/subscriptions${q}`)
  return unwrapList(data)
}

export async function createSubscription(body: CreateSubscriptionBody): Promise<Subscription> {
  return api<Subscription>("/subscriptions", { method: "POST", body })
}

export async function updateSubscription(body: UpdateSubscriptionBody): Promise<Subscription> {
  return api<Subscription>("/subscriptions", { method: "PUT", body })
}

export async function deleteSubscriptions(ids: number[]): Promise<void> {
  await api("/subscriptions", { method: "DELETE", body: ids })
}

export async function runSubscription(id: number): Promise<void> {
  await api("/subscriptions/run", { method: "PUT", body: [id] })
}

export async function stopSubscription(id: number): Promise<void> {
  await api("/subscriptions/stop", { method: "PUT", body: [id] })
}

export async function enableSubscription(id: number): Promise<void> {
  await api("/subscriptions/enable", { method: "PUT", body: [id] })
}

export async function disableSubscription(id: number): Promise<void> {
  await api("/subscriptions/disable", { method: "PUT", body: [id] })
}

export async function getSubscriptionLog(id: number): Promise<string> {
  const data = await api<string | { content?: string; data?: string } | null>(
    `/subscriptions/${id}/log`,
  )
  if (typeof data === "string") return data
  if (data && typeof data === "object") {
    if (typeof data.content === "string") return data.content
    if (typeof data.data === "string") return data.data
  }
  return data == null ? "" : String(data)
}

export function subscriptionStatusText(item: { status: number; is_disabled?: number }): string {
  if (item.is_disabled === 1 || item.status === 2) return "已禁用"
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

export function isSubscriptionDisabled(item: Subscription): boolean {
  return item.status === 2 || item.is_disabled === 1
}

export function isSubscriptionRunning(item: Subscription): boolean {
  return item.status === 0
}
