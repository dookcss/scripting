import { getPreset } from "../presets"
import type { EmailAccount } from "../types"
import { getRelaySettings } from "../settings/settingsRepository"
import type { RelaySettings } from "../settings/settingsTypes"

export type RelayChannel = "direct" | "local" | "worker"

export type RelayTarget =
  | {
      channel: "direct"
      timeoutSeconds: number
      debugLabel: string
    }
  | {
      channel: "local" | "worker"
      baseUrl: string
      token: string
      timeoutSeconds: number

      debugLabel: string
    }

export function shouldUseWorker(
  account: EmailAccount,
  settings: RelaySettings = getRelaySettings(),
): boolean {
  return resolveRelayChannel(account, settings) === "worker"
}

export function resolveRelayChannel(
  account: EmailAccount,
  settings: RelaySettings = getRelaySettings(),
): RelayChannel {
  if (account.useProxy === true) return "worker"
  if (account.useProxy === false) {

    if (account.smtpStartTLS && !account.smtpSecure && settings.localUrl) {
      return "local"
    }
    return "direct"
  }

  if (settings.mode === "proxy") return "worker"
  if (settings.mode === "direct") {
    if (account.smtpStartTLS && !account.smtpSecure && settings.localUrl) {
      return "local"
    }
    return "direct"
  }

  return getPreset(account.providerId).preferProxy ? "worker" : "direct"
}

export function checkRelayReady(
  account: EmailAccount,
  settings: RelaySettings = getRelaySettings(),
): string | null {
  const channel = resolveRelayChannel(account, settings)

  if (channel === "worker") {
    if (!settings.workerUrl) {
      return "尚未配置 Worker 地址。请先在「服务器与 AI 设置」中填写 Cloudflare Worker 地址，或将通道改为本机直连。"
    }
    if (!settings.authToken) {
      return "尚未配置访问令牌。请填写与 Worker AUTH_TOKEN 一致的令牌。"
    }
    return null
  }

  if (channel === "local") {
    if (!settings.localUrl) {
      return "尚未配置本地中转服务地址。请填写电脑局域网地址，或将 SMTP 改为端口 465（SSL）后使用本机直连。"
    }
    return null
  }

  return null
}

export function resolveRelayTarget(
  account: EmailAccount,
  settings: RelaySettings = getRelaySettings(),
): RelayTarget {
  const channel = resolveRelayChannel(account, settings)

  if (channel === "worker") {
    return {
      channel: "worker",
      baseUrl: settings.workerUrl,
      token: settings.authToken,
      timeoutSeconds: settings.timeoutSeconds,
      debugLabel: "mail-proxy",
    }
  }

  if (channel === "local") {
    return {
      channel: "local",
      baseUrl: settings.localUrl,
      token: settings.localToken,
      timeoutSeconds: settings.timeoutSeconds,
      debugLabel: "mail-local-relay",
    }
  }

  return {
    channel: "direct",
    timeoutSeconds: settings.timeoutSeconds,
    debugLabel: "mail-direct",
  }
}
