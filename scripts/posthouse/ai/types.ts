export type AiMessageRole = "system" | "user" | "assistant"

export type AiMessage = {
  role: AiMessageRole
  content: string
}

export type AiClientSettings = {
  baseUrl: string
  apiKey: string
  model: string
  timeoutSeconds: number
}

export type AiSettings = AiClientSettings & {
  requiresApiKey: boolean
}

export type AiCompletionInput = {
  messages: AiMessage[]
  temperature?: number
  maxOutputTokens?: number
  timeoutSeconds?: number
  debugLabel?: string
}

export type AiClient = {
  completeText: (input: AiCompletionInput) => Promise<string>
  listModels: (timeoutSeconds?: number) => Promise<string[]>
}

export type DraftRewriteMode =
  | "polish"
  | "continue"
  | "format"
  | "shorten"
  | "formal"
  | "friendly"
  | "assertive"
  | "gentle"

export type ReplySuggestion = {
  tone: string
  text: string
}

export type ExtractedTask = {
  task: string
  due: string | null
}

export type AiTextResult = {
  text: string
  truncated: boolean
}

export type ListAvailableModelsInput = {
  baseUrl: string
  apiKey?: string
  model?: string
  timeoutSeconds?: number
  requiresApiKey?: boolean
}

export type PreparedAiContent = {
  content: string
  truncated: boolean
}