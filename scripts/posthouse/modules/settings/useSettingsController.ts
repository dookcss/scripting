import { useMemo, useRef, useState } from "scripting"
import { toAppError } from "../../common"
import type { AppError, AppResult } from "../../common"
import {
  AI_DEFAULTS,
  AI_TIMEOUT_RANGE,
  RELAY_DEFAULTS,
  RELAY_TIMEOUT_RANGE,
  TRANSLATION_DEFAULTS,
  clampTimeout,
  getAiProviderSettings,
  getRelaySettings,
  getTranslationSettings,
  saveAiProviderSettings,
  saveRelaySettings,
  saveTranslationSettings,
} from "../../core"
import type { ProxyMode, TranslationEngineId } from "../../core"
import { listAvailableModels } from "../../ai"

export type RelayFormValues = {
  workerUrl: string
  authToken: string
  mode: ProxyMode
  timeoutSeconds: string
  localUrl: string
  localToken: string
}

export type AiFormValues = {
  baseUrl: string
  apiKey: string
  model: string
  timeoutSeconds: string
  requiresApiKey: boolean
}

export type TranslationFormValues = {
  engineId: TranslationEngineId
  targetLanguage: string
}

const HTTP_PREFIX = /^https?:\/\//i

function isValidHttpUrl(value: string): boolean {
  return HTTP_PREFIX.test(value.trim())
}

function createRelayValues(): RelayFormValues {
  const settings = getRelaySettings()
  return {
    workerUrl: settings.workerUrl,
    authToken: settings.authToken,
    mode: settings.mode,
    timeoutSeconds: String(settings.timeoutSeconds),
    localUrl: settings.localUrl,
    localToken: settings.localToken,
  }
}

function createAiValues(): AiFormValues {
  const settings = getAiProviderSettings()
  return {
    baseUrl: settings.baseUrl,
    apiKey: settings.apiKey,
    model: settings.model,
    timeoutSeconds: String(settings.timeoutSeconds),
    requiresApiKey: settings.requiresApiKey,
  }
}

function createTranslationValues(): TranslationFormValues {
  const settings = getTranslationSettings()
  return {
    engineId: settings.engineId,
    targetLanguage: settings.targetLanguage,
  }
}

function validateRelay(values: RelayFormValues): AppError | null {
  if (values.workerUrl.trim() && !isValidHttpUrl(values.workerUrl)) {
    return {
      kind: "validation",
      message: "Worker 地址必须以 http:// 或 https:// 开头",
    }
  }
  if (values.localUrl.trim() && !isValidHttpUrl(values.localUrl)) {
    return {
      kind: "validation",
      message: "本地服务地址必须以 http:// 或 https:// 开头",
    }
  }

  if (values.mode !== "direct" && values.workerUrl.trim() && !values.authToken.trim()) {
    return {
      kind: "validation",
      message: "已填写 Worker 地址，请同时填写与服务端一致的访问令牌",
    }
  }
  return null
}

function validateAi(values: AiFormValues): AppError | null {
  if (!isValidHttpUrl(values.baseUrl)) {
    return {
      kind: "validation",
      message: "AI 接口地址必须以 http:// 或 https:// 开头",
    }
  }

  if (/\/(chat\/completions|models)\/?$/i.test(values.baseUrl.trim())) {
    return {
      kind: "validation",
      message: "请填写 AI 基础地址，不要包含 /chat/completions 或 /models",
    }
  }
  if (!values.model.trim()) {
    return { kind: "validation", message: "请填写 AI 模型名称" }
  }
  if (values.requiresApiKey && !values.apiKey.trim()) {
    return {
      kind: "validation",
      message: "当前接口需要 API Key，请填写或关闭该开关",
    }
  }
  return null
}

export type SettingsController = {
  relay: RelayFormValues
  ai: AiFormValues
  translation: TranslationFormValues
  fetchingModels: boolean
  updateRelay: <K extends keyof RelayFormValues>(
    field: K,
    value: RelayFormValues[K],
  ) => void
  updateAi: <K extends keyof AiFormValues>(
    field: K,
    value: AiFormValues[K],
  ) => void
  updateTranslation: <K extends keyof TranslationFormValues>(
    field: K,
    value: TranslationFormValues[K],
  ) => void

  save: () => AppError | null
  fetchModels: () => Promise<AppResult<string[]>>
}

export function useSettingsController(): SettingsController {
  const [relay, setRelay] = useState<RelayFormValues>(createRelayValues)
  const [ai, setAi] = useState<AiFormValues>(createAiValues)
  const [translation, setTranslation] = useState<TranslationFormValues>(
    createTranslationValues,
  )
  const [fetchingModels, setFetchingModels] = useState(false)

  const aiRef = useRef(ai)
  aiRef.current = ai

  const fetchingRef = useRef(false)

  function updateRelay<K extends keyof RelayFormValues>(
    field: K,
    value: RelayFormValues[K],
  ) {
    setRelay(prev => ({ ...prev, [field]: value }))
  }

  function updateAi<K extends keyof AiFormValues>(
    field: K,
    value: AiFormValues[K],
  ) {
    setAi(prev => ({ ...prev, [field]: value }))
  }

  function updateTranslation<K extends keyof TranslationFormValues>(
    field: K,
    value: TranslationFormValues[K],
  ) {
    setTranslation(prev => ({ ...prev, [field]: value }))
  }

  const save = (): AppError | null => {
    const relayError = validateRelay(relay)
    if (relayError) return relayError

    const aiError = validateAi(ai)
    if (aiError) return aiError

    saveRelaySettings({
      workerUrl: relay.workerUrl,
      authToken: relay.authToken,
      mode: relay.mode,
      timeoutSeconds: clampTimeout(
        Number.parseInt(relay.timeoutSeconds, 10),
        RELAY_TIMEOUT_RANGE,
        RELAY_DEFAULTS.timeoutSeconds,
      ),
      localUrl: relay.localUrl,
      localToken: relay.localToken,
    })

    saveAiProviderSettings({
      baseUrl: ai.baseUrl,
      apiKey: ai.apiKey,
      model: ai.model,
      timeoutSeconds: clampTimeout(
        Number.parseInt(ai.timeoutSeconds, 10),
        AI_TIMEOUT_RANGE,
        AI_DEFAULTS.timeoutSeconds,
      ),
      requiresApiKey: ai.requiresApiKey,
    })

    saveTranslationSettings({
      engineId: translation.engineId,
      targetLanguage:
        translation.targetLanguage.trim() || TRANSLATION_DEFAULTS.targetLanguage,
    })
    return null
  }

  const fetchModels = async (): Promise<AppResult<string[]>> => {
    if (fetchingRef.current) {
      return {
        ok: false,
        error: { kind: "validation", message: "正在拉取，请稍候" },
      }
    }

    const current = aiRef.current
    const aiError = validateAi(current)
    if (aiError) return { ok: false, error: aiError }

    fetchingRef.current = true
    setFetchingModels(true)

    try {
      const parsed = Number.parseInt(current.timeoutSeconds, 10)
      const models = await listAvailableModels({
        baseUrl: current.baseUrl,
        apiKey: current.apiKey,
        model: current.model,

        timeoutSeconds: Number.isNaN(parsed) ? 30 : Math.min(parsed, 30),
        requiresApiKey: current.requiresApiKey,
      })
      return { ok: true, data: models }
    } catch (error: unknown) {
      return { ok: false, error: toAppError(error, "拉取模型列表失败") }
    } finally {
      fetchingRef.current = false
      setFetchingModels(false)
    }
  }

  const controller = useMemo(
    () => ({ updateRelay, updateAi, updateTranslation, save, fetchModels }),
    [relay, ai, translation],
  )

  return {
    relay,
    ai,
    translation,
    fetchingModels,
    updateRelay: controller.updateRelay,
    updateAi: controller.updateAi,
    updateTranslation: controller.updateTranslation,
    save: controller.save,
    fetchModels: controller.fetchModels,
  }
}
