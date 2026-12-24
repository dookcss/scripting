import type { PreparedTranslation } from "./content"
import { applyTranslatedSegments, cleanTranslatedSubject } from "./content"
import { TranslationError } from "./errors"
import type { MailTranslationField, MailTranslationResult } from "./types"

export type TranslatedParts = {

  subject: string

  text: string

  htmlSegments: ReadonlyMap<number, string>
}

function collectTruncatedFields(prepared: PreparedTranslation): MailTranslationField[] {
  const fields: MailTranslationField[] = []
  if (prepared.subjectTruncated) fields.push("subject")
  if (prepared.plan?.truncated) fields.push("html")
  if (prepared.textTruncated) fields.push("text")
  return fields
}

export function assembleTranslationResult(
  prepared: PreparedTranslation,
  parts: TranslatedParts,
  originalSubject: string,
): MailTranslationResult {
  const plan = prepared.plan
  let translatedHtml: string | undefined

  if (plan) {
    if (plan.segments.length === 0) {
      translatedHtml = plan.html
    } else {
      const filled = applyTranslatedSegments(plan, parts.htmlSegments)
      if (!filled) {
        throw new TranslationError(
          "invalid_response",
          "翻译结果与原文分段不匹配，已取消回填以保护原邮件结构",
        )
      }
      translatedHtml = filled
    }
  }

  const truncatedFields = collectTruncatedFields(prepared)

  return {
    subject: parts.subject ? cleanTranslatedSubject(parts.subject) : originalSubject,
    html: translatedHtml,
    text: parts.text ? parts.text.trim() : undefined,
    truncated: truncatedFields.length > 0,
    truncatedFields,
  }
}
