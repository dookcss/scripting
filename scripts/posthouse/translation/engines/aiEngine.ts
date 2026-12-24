import {
  UNTRUSTED_CONTENT_RULE,
  createAiClient,
  getConfiguredAiSettings,
  toAiClientSettings,
} from "../../ai"
import { AiClientError } from "../../ai"
import type { PreparedTranslation } from "../content"
import { TranslationError } from "../errors"
import { assembleTranslationResult } from "../result"
import type { MailTranslationResult, TranslationEngine } from "../types"

const MIN_TIMEOUT_SECONDS = 90

function createTranslationPrompt(
  targetLanguage: string,
  format: "subject" | "text" | "htmlSegments",
): string {
  const common = [
    "你是专业邮件翻译助手。",
    UNTRUSTED_CONTENT_RULE,
    `请将输入内容准确翻译为${targetLanguage}，不得补充、删减或改写事实。`,
  ]

  if (format === "subject") {
    return [...common, "只输出单行主题，不要添加引号、标签、解释或客套话。"].join("\n")
  }
  if (format === "htmlSegments") {
    return [
      ...common,
      "输入是 JSON 数组，每项只包含数字 id 和从 HTML 可见文本节点提取的 text。",
      "只翻译每项的 text；id、数组顺序和条目数量必须保持不变。",
      "返回严格 JSON 数组，每项格式必须是 {\"id\": 原数字, \"text\": \"译文\"}。",
      "不要输出 HTML、CSS、JavaScript、Markdown 代码围栏、解释或 JSON 以外的文字。",
    ].join("\n")
  }
  return [...common, "保留原有段落结构，直接输出翻译后的纯文本，不要解释。"].join("\n")
}

function stripJsonFence(value: string): string {
  const trimmed = value.trim()
  const fenced = trimmed.match(/^```(?:json)?\s*\n?([\s\S]*?)\n?```$/i)
  return (fenced?.[1] ?? trimmed).trim()
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null
}

function parseSegmentTranslations(
  response: string,
  expectedIds: readonly number[],
): Map<number, string> | null {
  let payload: unknown
  try {
    payload = JSON.parse(stripJsonFence(response))
  } catch {
    return null
  }

  const items = Array.isArray(payload)
    ? payload
    : isRecord(payload) && Array.isArray(payload.translations)
      ? payload.translations
      : null
  if (!items) return null

  const expected = new Set(expectedIds)
  const translations = new Map<number, string>()
  for (const item of items) {
    if (!isRecord(item) || !Number.isInteger(item.id) || typeof item.text !== "string") {
      return null
    }
    const id = item.id as number
    if (!expected.has(id) || translations.has(id)) return null
    translations.set(id, item.text)
  }

  return translations.size === expected.size ? translations : null
}

function mapAiError(error: AiClientError): TranslationError {
  if (error.code === "not_configured" || error.code === "unauthorized") {
    return new TranslationError("not_configured", error.message)
  }
  if (error.code === "network" || error.code === "timeout") {
    return new TranslationError("network", error.message)
  }
  if (error.code === "invalid_response") {
    return new TranslationError("invalid_response", error.message)
  }
  return new TranslationError("unknown", error.message)
}

async function runAiTranslation(
  prepared: PreparedTranslation,
  targetLanguage: string,
): Promise<MailTranslationResult> {
  const settings = getConfiguredAiSettings()
  const client = createAiClient(toAiClientSettings(settings))
  const timeoutSeconds = Math.max(settings.timeoutSeconds, MIN_TIMEOUT_SECONDS)
  const originalSubject = prepared.subject

  const subjectTask = prepared.subject
    ? client.completeText({
        messages: [
          { role: "system", content: createTranslationPrompt(targetLanguage, "subject") },
          { role: "user", content: prepared.subject },
        ],
        temperature: 0.2,
        timeoutSeconds,
        debugLabel: "translation-ai-subject",
      })
    : Promise.resolve("")

  const plan = prepared.plan
  const requestSegments = plan?.segments ?? []
  const htmlTask = requestSegments.length
    ? client.completeText({
        messages: [
          { role: "system", content: createTranslationPrompt(targetLanguage, "htmlSegments") },
          {
            role: "user",
            content: JSON.stringify(
              requestSegments.map(segment => ({ id: segment.id, text: segment.text })),
            ),
          },
        ],
        temperature: 0.1,
        timeoutSeconds,
        debugLabel: "translation-ai-html",
      })
    : Promise.resolve("")

  const textTask = prepared.text
    ? client.completeText({
        messages: [
          { role: "system", content: createTranslationPrompt(targetLanguage, "text") },
          { role: "user", content: prepared.text },
        ],
        temperature: 0.2,
        timeoutSeconds,
        debugLabel: "translation-ai-text",
      })
    : Promise.resolve("")

  const [subjectResult, htmlResult, textResult] = await Promise.all([
    subjectTask,
    htmlTask,
    textTask,
  ])

  const htmlSegments = requestSegments.length
    ? parseSegmentTranslations(htmlResult, requestSegments.map(segment => segment.id))
    : new Map<number, string>()

  if (requestSegments.length && !htmlSegments) {
    throw new TranslationError(
      "invalid_response",
      "AI 返回的分段翻译格式不完整，请重试",
    )
  }

  return assembleTranslationResult(
    prepared,
    {
      subject: subjectResult,
      text: textResult,
      htmlSegments: htmlSegments ?? new Map(),
    },
    originalSubject,
  )
}

export const aiTranslationEngine: TranslationEngine = {
  id: "ai",
  label: "AI 翻译",
  description: "调用你配置的 AI 接口，译文更贴合语境，需自行配置接口",

  checkAvailability: () => {
    try {
      getConfiguredAiSettings()
      return null
    } catch (error: unknown) {
      if (error instanceof AiClientError) return error.message
      return "AI 接口尚未配置完成"
    }
  },

  translate: async (prepared, targetLanguage) => {
    try {
      return await runAiTranslation(prepared, targetLanguage)
    } catch (error: unknown) {
      if (error instanceof AiClientError) throw mapAiError(error)
      throw error
    }
  },
}
