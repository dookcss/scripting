import type { ProxyMode } from "../types"

export type { ProxyMode }

export type RelaySettings = {

  workerUrl: string

  authToken: string

  mode: ProxyMode

  timeoutSeconds: number

  localUrl: string

  localToken: string
}

export type TranslationEngineId = "ai" | "system"

export type TranslationSettings = {

  engineId: TranslationEngineId

  targetLanguage: string
}

export type AiProviderSettings = {
  baseUrl: string
  apiKey: string
  model: string
  timeoutSeconds: number

  requiresApiKey: boolean
}

export const RELAY_DEFAULTS: RelaySettings = {
  workerUrl: "",
  authToken: "",
  mode: "auto",
  timeoutSeconds: 45,
  localUrl: "",
  localToken: "local_dev_token",
}

export const TRANSLATION_DEFAULTS: TranslationSettings = {
  engineId: "ai",
  targetLanguage: "简体中文",
}

export const AI_DEFAULTS: AiProviderSettings = {
  baseUrl: "https://api.openai.com/v1",
  apiKey: "",
  model: "gpt-4o-mini",
  timeoutSeconds: 60,
  requiresApiKey: true,
}

export const RELAY_TIMEOUT_RANGE = { min: 10, max: 120 } as const
export const AI_TIMEOUT_RANGE = { min: 10, max: 180 } as const

export function clampTimeout(
  value: number | undefined,
  range: { min: number; max: number },
  fallback: number,
): number {
  const timeout = Number(value)
  if (!Number.isFinite(timeout) || timeout <= 0) return fallback
  return Math.max(range.min, Math.min(range.max, Math.round(timeout)))
}

export function normalizeBaseUrl(value: string | undefined): string {
  return (value || "").trim().replace(/\/+$/, "")
}
