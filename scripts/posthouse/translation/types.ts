import type { PreparedTranslation } from "./content"

export type TranslationEngineId = "ai" | "system"

export type MailTranslationField = "subject" | "text" | "html"

export type MailTranslationResult = {

  subject: string
  text?: string
  html?: string
  truncated: boolean

  truncatedFields: MailTranslationField[]
}

export type TranslationEngine = {
  id: TranslationEngineId

  label: string

  description: string

  checkAvailability: () => string | null

  translate: (
    prepared: PreparedTranslation,
    targetLanguage: string,
  ) => Promise<MailTranslationResult>
}
