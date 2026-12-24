import type { PreparedTranslation } from "../content"
import { TranslationError } from "../errors"
import { toLanguageCode } from "../language"
import { assembleTranslationResult } from "../result"
import type { MailTranslationResult, TranslationEngine } from "../types"

export const SYSTEM_TRANSLATION_MIN_IOS = 18

const TRANSLATION_TIMEOUT_MS = 60_000

let boundInstance: Translation | null = null

export function bindSystemTranslationInstance(instance: Translation | null): void {
  boundInstance = instance
}

export function createSystemTranslationInstance(): Translation | null {
  const TranslationClass = (globalThis as { Translation?: new () => Translation }).Translation
  if (!TranslationClass) return null

  try {
    return new TranslationClass()
  } catch (error: unknown) {
    console.warn("[translation] 创建系统翻译实例失败:", error)
    return null
  }
}

function getApi(): Translation {
  if (boundInstance) return boundInstance

  const shared = (globalThis as { Translation?: { shared?: Translation } }).Translation?.shared
  if (!shared) {
    throw new TranslationError("unavailable", "当前系统版本不支持系统翻译")
  }
  return shared
}

function withTimeout<T>(promise: Promise<T>, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new TranslationError("unavailable", `${label}超时，请确认系统语言包已下载`))
    }, TRANSLATION_TIMEOUT_MS)

    promise.then(
      value => {
        clearTimeout(timer)
        resolve(value)
      },
      error => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

async function translateSegments(
  api: Translation,
  texts: readonly string[],
  target: string,
): Promise<string[]> {
  if (texts.length === 0) return []

  const batch = api.translateBatch?.bind(api)
  if (batch) {
    const results = await withTimeout(
      batch({ texts: texts.slice(), target }),
      "系统翻译",
    )
    if (!Array.isArray(results) || results.length !== texts.length) {
      throw new TranslationError(
        "invalid_response",
        "系统翻译返回的分段数量与原文不一致",
      )
    }
    return results
  }

  const results: string[] = []
  for (const text of texts) {
    results.push(await withTimeout(api.translate({ text, target }), "系统翻译"))
  }
  return results
}

async function runSystemTranslation(
  prepared: PreparedTranslation,
  targetLanguage: string,
): Promise<MailTranslationResult> {
  const api = getApi()
  const target = toLanguageCode(targetLanguage)
  if (!target) {
    throw new TranslationError("unsupported_language", "请先设置翻译目标语言")
  }

  const originalSubject = prepared.subject
  const segments = prepared.plan?.segments ?? []

  const plainTexts: string[] = []
  if (prepared.subject) plainTexts.push(prepared.subject)
  if (prepared.text) plainTexts.push(prepared.text)

  const [plainResults, segmentResults] = await Promise.all([
    translateSegments(api, plainTexts, target),
    translateSegments(api, segments.map(segment => segment.text), target),
  ])

  let cursor = 0
  const subjectResult = prepared.subject ? plainResults[cursor++] ?? "" : ""
  const textResult = prepared.text ? plainResults[cursor++] ?? "" : ""

  const htmlSegments = new Map<number, string>()
  segments.forEach((segment, index) => {
    const translated = segmentResults[index]
    if (typeof translated === "string") htmlSegments.set(segment.id, translated)
  })

  return assembleTranslationResult(
    prepared,
    { subject: subjectResult, text: textResult, htmlSegments },
    originalSubject,
  )
}

export const systemTranslationEngine: TranslationEngine = {
  id: "system",
  label: "系统翻译",
  description: `使用 Apple 内置翻译，离线可用且免费，需 iOS ${SYSTEM_TRANSLATION_MIN_IOS} 及以上`,

  checkAvailability: () => {
    const TranslationClass = (globalThis as { Translation?: unknown }).Translation
    if (!TranslationClass) {
      return `系统翻译需要 iOS ${SYSTEM_TRANSLATION_MIN_IOS} 及以上版本`
    }
    return null
  },

  translate: runSystemTranslation,
}
