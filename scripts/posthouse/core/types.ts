export type ProxyMode = "auto" | "proxy" | "direct"

export type AuthType = "password" | "oauth2"

export type EmailProviderId =
  | "gmail"
  | "outlook"
  | "icloud"
  | "qq"
  | "exmail"
  | "163"
  | "qiye163"
  | "sina"
  | "aliyun"
  | "139"
  | "custom"

export type EmailAccount = {
  id: string
  name: string
  email: string
  providerId: EmailProviderId
  imapHost: string
  imapPort: number
  imapSecure: boolean
  smtpHost: string
  smtpPort: number
  smtpSecure: boolean
  smtpStartTLS: boolean
  username: string
  useProxy: boolean | null

  signature?: string
  createdAt: number
  updatedAt: number
}

export type ProxySettings = {
  workerUrl: string
  authToken: string
  mode: ProxyMode
  timeoutSeconds: number
  localUrl?: string
  localToken?: string
  aiApiUrl?: string
  aiApiKey?: string
  aiModel?: string
  aiTargetLang?: string
  aiTimeoutSeconds?: number
  aiRequiresApiKey?: boolean

  translationEngine?: string

  translationTargetLang?: string
}

export type MailAddress = {
  name?: string
  address: string
}

export type MailMessageSummary = {
  uid: number
  seq: number
  subject: string
  from: MailAddress[]
  to: MailAddress[]
  date: string
  seen: boolean
  flagged: boolean
  hasAttachment: boolean
  snippet: string
  size: number
}

export type MailAttachment = {
  filename: string
  content: string
  mimeType?: string
  size?: number
  contentId?: string
  isInline?: boolean
  localPath?: string
}

export type MailMessageDetail = MailMessageSummary & {
  cc: MailAddress[]
  bcc: MailAddress[]
  replyTo: MailAddress[]
  text: string
  html: string
  messageId: string
  inReplyTo: string
  references: string
  attachments?: MailAttachment[]
}

export type MailFolder = {
  name: string
  delimiter: string
  flags: string[]
}

export type SendMailInput = {
  to: string[]
  cc?: string[]
  bcc?: string[]
  subject: string
  text?: string
  html?: string
  replyTo?: string
  inReplyTo?: string
  references?: string
  attachments?: {
    filename: string
    content: string
    mimeType?: string
  }[]
}

export type MailAction =
  | { type: "markSeen"; uids: number[]; seen: boolean }
  | { type: "flag"; uids: number[]; flagged: boolean }
  | { type: "delete"; uids: number[] }
  | { type: "move"; uids: number[]; folder: string }

export type ListMessagesInput = {
  folder?: string
  page?: number
  pageSize?: number
  unseenOnly?: boolean
  keyword?: string
}

export type ListMessagesResult = {
  folder: string
  total: number
  page: number
  pageSize: number
  messages: MailMessageSummary[]
}

export type ConnectionProfile = {
  email: string
  username: string
  password: string
  imapHost: string
  imapPort: number
  imapSecure: boolean
  smtpHost: string
  smtpPort: number
  smtpSecure: boolean
  smtpStartTLS: boolean
}

export type ApiOk<T> = { ok: true; data: T }
export type ApiErr = { ok: false; error: string; code?: string }
export type ApiResult<T> = ApiOk<T> | ApiErr

export type ProviderPreset = {
  id: EmailProviderId
  name: string
  domainHints: string[]
  imapHost: string
  imapPort: number
  imapSecure: boolean
  smtpHost: string
  smtpPort: number
  smtpSecure: boolean
  smtpStartTLS: boolean
  preferProxy: boolean
  hint: string
}
