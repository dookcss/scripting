import { getAiProviderSettings, isAiProviderConfigured } from "../core/settings/settingsRepository"
import { AiClientError } from "./errors"
import type { AiClientSettings, AiSettings } from "./types"

export function getAiSettings(): AiSettings {
  const settings = getAiProviderSettings()
  return {
    baseUrl: settings.baseUrl,
    apiKey: settings.apiKey,
    model: settings.model,
    timeoutSeconds: settings.timeoutSeconds,
    requiresApiKey: settings.requiresApiKey,
  }
}

export function isAiConfigured(settings: AiSettings = getAiSettings()): boolean {
  return isAiProviderConfigured({
    baseUrl: settings.baseUrl,
    apiKey: settings.apiKey,
    model: settings.model,
    timeoutSeconds: settings.timeoutSeconds,
    requiresApiKey: settings.requiresApiKey,
  })
}

export function getConfiguredAiSettings(): AiSettings {
  const settings = getAiSettings()

  if (!settings.baseUrl) {
    throw new AiClientError("not_configured", "请先配置 AI 接口地址")
  }
  if (!settings.model) {
    throw new AiClientError("not_configured", "请先配置 AI 模型名称")
  }
  if (settings.requiresApiKey && !settings.apiKey) {
    throw new AiClientError(
      "not_configured",
      "请先配置 AI API Key，或关闭「接口需要 API Key」",
    )
  }
  return settings
}

export function toAiClientSettings(settings: AiSettings): AiClientSettings {
  return {
    baseUrl: settings.baseUrl,
    apiKey: settings.apiKey,
    model: settings.model,
    timeoutSeconds: settings.timeoutSeconds,
  }
}
