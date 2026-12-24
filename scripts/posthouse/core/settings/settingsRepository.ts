import type { ProxySettings } from "../types"
import { migrateLegacyScriptStorage } from "../migration/legacyStorage"
import {
  AI_DEFAULTS,
  AI_TIMEOUT_RANGE,
  RELAY_DEFAULTS,
  RELAY_TIMEOUT_RANGE,
  TRANSLATION_DEFAULTS,
  clampTimeout,
  normalizeBaseUrl,
} from "./settingsTypes"
import type {
  AiProviderSettings,
  RelaySettings,
  TranslationSettings,
} from "./settingsTypes"

const SETTINGS_KEY = "email_proxy_settings_v1"

function readRaw(): Partial<ProxySettings> {
  migrateLegacyScriptStorage()
  return Storage.get<ProxySettings>(SETTINGS_KEY) ?? {}
}

function writeRaw(next: Partial<ProxySettings>): void {
  const merged = { ...readRaw(), ...next }
  Storage.set(SETTINGS_KEY, merged)
}

export function getRelaySettings(): RelaySettings {
  const stored = readRaw()
  return {
    workerUrl: normalizeBaseUrl(stored.workerUrl) || RELAY_DEFAULTS.workerUrl,
    authToken: (stored.authToken || RELAY_DEFAULTS.authToken).trim(),
    mode: stored.mode ?? RELAY_DEFAULTS.mode,
    timeoutSeconds: clampTimeout(
      stored.timeoutSeconds,
      RELAY_TIMEOUT_RANGE,
      RELAY_DEFAULTS.timeoutSeconds,
    ),
    localUrl: normalizeBaseUrl(stored.localUrl) || RELAY_DEFAULTS.localUrl,
    localToken: (stored.localToken ?? RELAY_DEFAULTS.localToken).trim(),
  }
}

export function saveRelaySettings(settings: RelaySettings): void {
  writeRaw({
    workerUrl: normalizeBaseUrl(settings.workerUrl),
    authToken: settings.authToken.trim(),
    mode: settings.mode,
    timeoutSeconds: clampTimeout(
      settings.timeoutSeconds,
      RELAY_TIMEOUT_RANGE,
      RELAY_DEFAULTS.timeoutSeconds,
    ),
    localUrl: normalizeBaseUrl(settings.localUrl),
    localToken: settings.localToken.trim(),
  })
}

export function getAiProviderSettings(): AiProviderSettings {
  const stored = readRaw()
  const requiresApiKey = stored.aiRequiresApiKey !== false
  const apiKey = (stored.aiApiKey || "").trim()

  return {
    baseUrl: normalizeBaseUrl(stored.aiApiUrl) || AI_DEFAULTS.baseUrl,

    apiKey: requiresApiKey ? apiKey : "",
    model: (stored.aiModel || AI_DEFAULTS.model).trim(),
    timeoutSeconds: clampTimeout(
      stored.aiTimeoutSeconds,
      AI_TIMEOUT_RANGE,
      AI_DEFAULTS.timeoutSeconds,
    ),
    requiresApiKey,
  }
}
export function saveAiProviderSettings(settings: AiProviderSettings): void {
  writeRaw({
    aiApiUrl: normalizeBaseUrl(settings.baseUrl),
    aiApiKey: settings.apiKey.trim(),
    aiModel: settings.model.trim(),
    aiTimeoutSeconds: clampTimeout(
      settings.timeoutSeconds,
      AI_TIMEOUT_RANGE,
      AI_DEFAULTS.timeoutSeconds,
    ),
    aiRequiresApiKey: settings.requiresApiKey,
  })
}

export function getTranslationSettings(): TranslationSettings {
  const stored = readRaw()
  const legacyTarget = (stored.aiTargetLang || "").trim()
  const engineId = stored.translationEngine === "system" ? "system" : "ai"

  return {
    engineId,
    targetLanguage: (
      stored.translationTargetLang ?? legacyTarget ?? TRANSLATION_DEFAULTS.targetLanguage
    ).trim() || TRANSLATION_DEFAULTS.targetLanguage,
  }
}

export function saveTranslationSettings(settings: TranslationSettings): void {
  writeRaw({
    translationEngine: settings.engineId,
    translationTargetLang: settings.targetLanguage.trim(),
  })
}

export function isAiProviderConfigured(
  settings: AiProviderSettings = getAiProviderSettings(),
): boolean {
  return Boolean(
    settings.baseUrl &&
      settings.model &&
      (!settings.requiresApiKey || settings.apiKey),
  )
}
