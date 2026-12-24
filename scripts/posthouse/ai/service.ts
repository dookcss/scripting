import type { MailMessageDetail } from "../core/types"
import { createAiClient } from "./client"
import {
  cleanTextResult,
  prepareReplyContent,
  prepareRewriteContent,
  prepareSummaryContent,
} from "./content"
import { AiClientError } from "./errors"
import {
  DRAFT_REWRITE_PROMPTS,
  MAIL_SUMMARY_PROMPT,
  createReplySuggestionPrompt,
  createTaskExtractionPrompt,
} from "./prompts"
import {
  getAiSettings,
  getConfiguredAiSettings,
  isAiConfigured as isStoredAiConfigured,
  toAiClientSettings,
} from "./settings"
import type {
  AiTextResult,
  DraftRewriteMode,
  ExtractedTask,
  ListAvailableModelsInput,
  ReplySuggestion,
} from "./types"

function operationTimeout(configured: number, minimum: number): number {
  return Math.max(configured, minimum)
}

export function isAiConfigured(): boolean {
  return isStoredAiConfigured(getAiSettings())
}

export async function summarizeMail(mail: MailMessageDetail): Promise<AiTextResult> {
  const settings = getConfiguredAiSettings()
  const prepared = prepareSummaryContent(mail)
  if (!prepared.content) {
    throw new AiClientError("invalid_input", "邮件没有可供总结的正文内容")
  }

  const client = createAiClient(toAiClientSettings(settings))
  const text = await client.completeText({
    messages: [
      { role: "system", content: MAIL_SUMMARY_PROMPT },
      { role: "user", content: prepared.content },
    ],
    temperature: 0.25,
    timeoutSeconds: operationTimeout(settings.timeoutSeconds, 60),
    debugLabel: "ai-mail-summary",
  })

  return {
    text: cleanTextResult(text),
    truncated: prepared.truncated,
  }
}

export async function rewriteDraft(
  content: string,
  mode: DraftRewriteMode,
): Promise<AiTextResult> {
  const settings = getConfiguredAiSettings()
  const prepared = prepareRewriteContent(content)
  if (!prepared.content && mode !== "continue") {
    throw new AiClientError("invalid_input", "请先输入需要处理的邮件正文")
  }

  const client = createAiClient(toAiClientSettings(settings))
  const source = prepared.content || "当前正文为空，请从合适的邮件开头开始撰写。"
  const result = await client.completeText({
    messages: [
      { role: "system", content: DRAFT_REWRITE_PROMPTS[mode] },
      { role: "user", content: source },
    ],
    temperature: 0.35,
    timeoutSeconds: operationTimeout(settings.timeoutSeconds, 45),
    debugLabel: `ai-draft-${mode}`,
  })

  return {
    text: cleanTextResult(result),
    truncated: prepared.truncated,
  }
}

export async function listAvailableModels(
  input: ListAvailableModelsInput,
): Promise<string[]> {
  const baseUrl = input.baseUrl.trim()
  const apiKey = (input.apiKey || "").trim()
  const requiresApiKey = input.requiresApiKey !== false
  if (!baseUrl) {
    throw new AiClientError("not_configured", "请先填写 AI 接口地址")
  }
  if (requiresApiKey && !apiKey) {
    throw new AiClientError("not_configured", "请先填写 API Key，或关闭“接口需要 API Key”")
  }

  const client = createAiClient({
    baseUrl,
    apiKey: requiresApiKey ? apiKey : "",
    model: (input.model || "model-list").trim(),
    timeoutSeconds: Math.max(10, Math.min(60, input.timeoutSeconds || 30)),
  })
  return client.listModels()
}

function extractJsonArray(text: string): unknown {
  const cleaned = text.trim()
  const start = cleaned.indexOf("[")
  const end = cleaned.lastIndexOf("]")
  if (start < 0 || end <= start) {
    throw new AiClientError("invalid_response", "AI 返回的内容不是有效的列表格式，请重试")
  }
  try {
    return JSON.parse(cleaned.slice(start, end + 1))
  } catch {
    throw new AiClientError("invalid_response", "AI 返回的列表内容无法解析，请重试")
  }
}

export async function suggestReplies(mail: MailMessageDetail): Promise<ReplySuggestion[]> {
  const settings = getConfiguredAiSettings()
  const prepared = prepareReplyContent(mail)
  if (!prepared.content) {
    throw new AiClientError("invalid_input", "邮件没有可供生成回复的内容")
  }

  const client = createAiClient(toAiClientSettings(settings))
  const text = await client.completeText({
    messages: [
      { role: "system", content: createReplySuggestionPrompt() },
      { role: "user", content: prepared.content },
    ],
    temperature: 0.6,
    timeoutSeconds: operationTimeout(settings.timeoutSeconds, 60),
    debugLabel: "ai-reply-suggestions",
  })

  const parsed = extractJsonArray(text)
  if (!Array.isArray(parsed)) {
    throw new AiClientError("invalid_response", "AI 返回的回复建议格式不正确，请重试")
  }

  const suggestions: ReplySuggestion[] = []
  for (const item of parsed) {
    if (typeof item !== "object" || item === null) continue
    const record = item as Record<string, unknown>
    const tone = typeof record.tone === "string" ? record.tone.trim() : ""
    const replyText = typeof record.text === "string" ? record.text.trim() : ""
    if (replyText) {
      suggestions.push({ tone: tone || "回复", text: replyText })
    }
  }
  if (suggestions.length === 0) {
    throw new AiClientError("invalid_response", "AI 未返回有效的回复建议，请重试")
  }
  return suggestions.slice(0, 3)
}

export async function extractTasks(mail: MailMessageDetail): Promise<ExtractedTask[]> {
  const settings = getConfiguredAiSettings()
  const prepared = prepareSummaryContent(mail)
  if (!prepared.content) {
    throw new AiClientError("invalid_input", "邮件没有可供提取待办的内容")
  }

  const client = createAiClient(toAiClientSettings(settings))
  const now = new Date()
  const todayISO = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`
  const text = await client.completeText({
    messages: [
      { role: "system", content: createTaskExtractionPrompt(todayISO) },
      { role: "user", content: prepared.content },
    ],
    temperature: 0.1,
    timeoutSeconds: operationTimeout(settings.timeoutSeconds, 60),
    debugLabel: "ai-task-extraction",
  })

  const parsed = extractJsonArray(text)
  if (!Array.isArray(parsed)) {
    throw new AiClientError("invalid_response", "AI 返回的待办列表格式不正确，请重试")
  }

  const tasks: ExtractedTask[] = []
  for (const item of parsed) {
    if (typeof item !== "object" || item === null) continue
    const record = item as Record<string, unknown>
    const task = typeof record.task === "string" ? record.task.trim() : ""
    if (!task) continue

    let due: string | null = null
    if (typeof record.due === "string" && record.due.trim()) {
      const dueText = record.due.trim()
      const parsedDate = new Date(dueText)
      if (!isNaN(parsedDate.getTime()) && /^\d{4}-\d{2}-\d{2}/.test(dueText)) {
        due = dueText.includes("T") ? parsedDate.toISOString() : dueText
      }
    }
    tasks.push({ task, due })
  }
  if (tasks.length === 0) {
    throw new AiClientError("invalid_input", "这封邮件中没有提取到明确的待办事项")
  }
  return tasks
}
