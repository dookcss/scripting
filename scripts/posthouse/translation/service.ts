import { getTranslationSettings } from "../core"
import type { MailMessageDetail } from "../core"
import { hasTranslatableContent, prepareTranslationInput } from "./content"
import { TranslationError } from "./errors"
import { findTranslationEngine, TRANSLATION_ENGINES } from "./engines"
import type { MailTranslationResult, TranslationEngine, TranslationEngineId } from "./types"

export type TranslationReadiness = {
  ready: boolean

  fallbackEngineId: TranslationEngineId | null

  reason: string | null
}

export function getPreferredEngine(): TranslationEngine {
  return findTranslationEngine(getTranslationSettings().engineId)
}

export function checkTranslationReadiness(): TranslationReadiness {
  const preferred = getPreferredEngine()
  const reason = preferred.checkAvailability()
  if (!reason) {
    return { ready: true, fallbackEngineId: null, reason: null }
  }

  const fallback = TRANSLATION_ENGINES.find(
    engine => engine.id !== preferred.id && engine.checkAvailability() === null,
  )
  return {
    ready: false,
    fallbackEngineId: fallback?.id ?? null,
    reason,
  }
}

export function getTargetLanguage(): string {
  return getTranslationSettings().targetLanguage
}

export async function translateMail(
  mail: MailMessageDetail,
  options?: { engineId?: TranslationEngineId; targetLanguage?: string },
): Promise<MailTranslationResult> {
  const settings = getTranslationSettings()
  const target = (options?.targetLanguage || settings.targetLanguage).trim()
  const prepared = prepareTranslationInput(mail)

  if (!hasTranslatableContent(prepared)) {
    throw new TranslationError("invalid_input", "邮件没有可供翻译的内容")
  }
  if (!target) {
    throw new TranslationError("unsupported_language", "请先设置翻译目标语言")
  }

  const preferred = findTranslationEngine(options?.engineId ?? settings.engineId)
  const blocked = preferred.checkAvailability()
  const engine = blocked
    ? TRANSLATION_ENGINES.find(
        candidate => candidate.id !== preferred.id && candidate.checkAvailability() === null,
      )
    : preferred

  if (!engine) throw new TranslationError("not_configured", blocked as string)
  if (blocked) {
    console.log(`[translation] ${preferred.id} 不可用（${blocked}），改用 ${engine.id}`)
  }

  return engine.translate(prepared, target)
}
