export {
  checkTranslationReadiness,
  translateMail,
} from "./service"
export type { TranslationReadiness } from "./service"

export { TRANSLATION_ENGINES } from "./engines"

export {
  bindSystemTranslationInstance,
  createSystemTranslationInstance,
  SYSTEM_TRANSLATION_MIN_IOS,
} from "./engines/systemEngine"

export { TranslationError } from "./errors"

export { toLanguageCode } from "./language"

export type {
  MailTranslationField,
  MailTranslationResult,
  TranslationEngine,
  TranslationEngineId,
} from "./types"
