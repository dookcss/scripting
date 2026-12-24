import { aiTranslationEngine } from "./aiEngine"
import { systemTranslationEngine } from "./systemEngine"
import type { TranslationEngine, TranslationEngineId } from "../types"

export const TRANSLATION_ENGINES: readonly TranslationEngine[] = [
  aiTranslationEngine,
  systemTranslationEngine,
]

export function findTranslationEngine(id: TranslationEngineId): TranslationEngine {
  return TRANSLATION_ENGINES.find(engine => engine.id === id) ?? aiTranslationEngine
}
