export {
  isAiConfigured,
  listAvailableModels,
  rewriteDraft,
  summarizeMail,
  suggestReplies,
  extractTasks,
} from "./service"

export { AiClientError } from "./errors"

export { createAiClient } from "./client"
export { getConfiguredAiSettings, toAiClientSettings } from "./settings"
export { UNTRUSTED_CONTENT_RULE } from "./prompts"

export type {
  AiClient,
  AiClientSettings,
  AiCompletionInput,
  AiMessage,
} from "./types"

export type {
  AiTextResult,
  DraftRewriteMode,
  ExtractedTask,
  ListAvailableModelsInput,
  ReplySuggestion,
} from "./types"
