import { fail, ok } from "../../common/result/appResult"
import type { AppErrorKind, AppResult } from "../../common/result/appResult"
import { getAccountPassword } from "../account/credentialStore"
import { checkRelayReady, resolveRelayTarget } from "../relay/relayPolicy"
import { getRelaySettings } from "../settings/settingsRepository"
import {
  directApplyMailAction,
  directFetchFolders,
  directFetchMessageDetail,
  directFetchMessages,
  directTestConnection,
} from "./directImap"
import { DirectMailError } from "./directSocket"
import { directSendMail } from "./directSmtp"
import type {
  ConnectionProfile,
  EmailAccount,
  ListMessagesInput,
  ListMessagesResult,
  MailAction,
  MailFolder,
  MailMessageDetail,
  SendMailInput,
} from "../types"

type RelayFetchInit = {
  method: string
  headers: Record<string, string>
  body: string
  timeout: number
  debugLabel: string
  allowInsecureRequest?: boolean
}

type RelayFetchResponse = {
  ok: boolean
  status: number
  text: () => Promise<string>
}

const ENDPOINTS = {
  test: "/v1/test",
  folders: "/v1/folders",
  messages: "/v1/messages",
  message: "/v1/message",
  send: "/v1/send",
  action: "/v1/action",
} as const

const DEFAULT_PAGE_SIZE = 30

function buildConnectionProfile(
  account: EmailAccount,
  password?: string,
): ConnectionProfile {
  return {
    email: account.email,
    username: account.username || account.email,
    password: password ?? getAccountPassword(account.id),
    imapHost: account.imapHost,
    imapPort: account.imapPort,
    imapSecure: account.imapSecure,
    smtpHost: account.smtpHost,
    smtpPort: account.smtpPort,
    smtpSecure: account.smtpSecure,
    smtpStartTLS: account.smtpStartTLS,
  }
}

function mapHttpStatus(status: number): AppErrorKind {
  if (status === 401 || status === 403) return "auth"
  if (status === 404) return "notFound"
  if (status === 408 || status === 504) return "timeout"
  if (status >= 500) return "server"
  if (status >= 400) return "validation"
  return "unknown"
}

function mapTransportError(message: string): AppErrorKind {
  const normalized = message.toLowerCase()
  if (normalized.includes("timed out") || normalized.includes("timeout")) {
    return "timeout"
  }
  return "network"
}

function parseJson(text: string): Record<string, unknown> | null {
  if (!text.trim()) return null
  try {
    const parsed = JSON.parse(text)
    return typeof parsed === "object" && parsed !== null
      ? (parsed as Record<string, unknown>)
      : null
  } catch {
    return null
  }
}

function readString(source: Record<string, unknown>, key: string): string {
  const value = source[key]
  return typeof value === "string" ? value : ""
}

async function executeMailOperation<T>(
  account: EmailAccount,
  password: string | undefined,
  relayPath: string,
  relayBody: (profile: ConnectionProfile) => Record<string, unknown>,
  directHandler: (profile: ConnectionProfile, timeoutSeconds: number) => Promise<T>,
): Promise<AppResult<T>> {
  const settings = getRelaySettings()
  const readyError = checkRelayReady(account, settings)
  if (readyError) {
    return fail("notConfigured", readyError, "relay_not_ready")
  }

  const profile = buildConnectionProfile(account, password)
  if (!profile.password) {
    return fail("notConfigured", "请先填写或从旧版钥匙串恢复邮箱密码", "no_password")
  }

  const target = resolveRelayTarget(account, settings)
  if (target.channel === "direct") {
    try {
      const data = await directHandler(profile, target.timeoutSeconds)
      return ok(data)
    } catch (error: unknown) {
      if (error instanceof DirectMailError) {
        return fail(error.kind, error.message, error.stage)
      }
      const message = error instanceof Error ? error.message : String(error)
      return fail(mapTransportError(message), `直连邮箱失败：${message}`, "direct_error")
    }
  }

  const url = `${target.baseUrl}${relayPath}`

  try {

    const init = {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${target.token}`,
      },
      body: JSON.stringify(relayBody(profile)),
      timeout: target.timeoutSeconds,
      debugLabel: `${target.debugLabel} ${relayPath}`,

      allowInsecureRequest: target.baseUrl.startsWith("http://"),
    } satisfies RelayFetchInit

    const response = (await fetch(
      url,
      init as unknown as Parameters<typeof fetch>[1],
    )) as unknown as RelayFetchResponse

    const text = await response.text()
    const payload = parseJson(text)

    if (payload == null) {
      return fail(
        response.ok ? "server" : mapHttpStatus(response.status),
        `中转服务返回了无法解析的响应（HTTP ${response.status}）`,
        "bad_response",
      )
    }

    if (!response.ok) {
      return fail(
        mapHttpStatus(response.status),
        readString(payload, "error") ||
          `中转服务请求失败（HTTP ${response.status}）`,
        readString(payload, "code") || `http_${response.status}`,
      )
    }

    if (payload.ok === false) {
      return fail(
        "server",
        readString(payload, "error") || "中转服务返回业务错误",
        readString(payload, "code") || "relay_business_error",
      )
    }

    return ok((payload.data ?? payload) as T)
  } catch (error: unknown) {
    const message = error instanceof Error ? error.message : String(error)
    const kind = mapTransportError(message)
    return fail(
      kind,
      kind === "timeout"
        ? "请求超时，请确认中转服务可访问且网络正常"
        : `网络异常：${message}`,
      kind,
    )
  }
}

export async function testConnection(
  account: EmailAccount,
  password?: string,
): Promise<AppResult<{ folder: string; exists: number }>> {
  return executeMailOperation(
    account,
    password,
    ENDPOINTS.test,
    profile => ({ connection: profile }),
    (profile, timeoutSeconds) => directTestConnection(profile, timeoutSeconds),
  )
}

export async function fetchFolders(
  account: EmailAccount,
): Promise<AppResult<MailFolder[]>> {
  return executeMailOperation(
    account,
    undefined,
    ENDPOINTS.folders,
    profile => ({ connection: profile }),
    (profile, timeoutSeconds) => directFetchFolders(profile, timeoutSeconds),
  )
}

export async function fetchMessages(
  account: EmailAccount,
  input: ListMessagesInput = {},
): Promise<AppResult<ListMessagesResult>> {
  return executeMailOperation(
    account,
    undefined,
    ENDPOINTS.messages,
    profile => ({
      connection: profile,
      folder: input.folder || "INBOX",
      page: input.page && input.page > 0 ? input.page : 1,
      pageSize: input.pageSize || DEFAULT_PAGE_SIZE,
      unseenOnly: Boolean(input.unseenOnly),
      keyword: input.keyword?.trim() || undefined,
    }),
    (profile, timeoutSeconds) => directFetchMessages(profile, timeoutSeconds, input),
  )
}

export async function fetchMessageDetail(
  account: EmailAccount,
  uid: number,
  folder = "INBOX",
): Promise<AppResult<MailMessageDetail>> {
  if (!Number.isInteger(uid) || uid <= 0) {
    return fail("validation", "邮件标识无效", "invalid_uid")
  }
  return executeMailOperation(
    account,
    undefined,
    ENDPOINTS.message,
    profile => ({
      connection: profile,
      folder,
      uid,
    }),
    (profile, timeoutSeconds) => directFetchMessageDetail(profile, timeoutSeconds, uid, folder),
  )
}

export async function sendMail(
  account: EmailAccount,
  mail: SendMailInput,
): Promise<AppResult<{ messageId: string }>> {
  if (!mail.to?.length) {
    return fail("validation", "请至少填写一个收件人", "no_recipient")
  }
  if (!mail.subject?.trim()) {
    return fail("validation", "请填写邮件主题", "no_subject")
  }
  if (!mail.text?.trim() && !mail.html?.trim()) {
    return fail("validation", "请填写邮件正文", "no_body")
  }

  return executeMailOperation(
    account,
    undefined,
    ENDPOINTS.send,
    profile => ({
      connection: profile,
      mail,
    }),
    (profile, timeoutSeconds) => directSendMail(profile, timeoutSeconds, mail),
  )
}

export async function applyMailAction(
  account: EmailAccount,
  action: MailAction,
  folder = "INBOX",
): Promise<AppResult<{ updated: number }>> {
  if (!action.uids.length) {
    return fail("validation", "请先选择要操作的邮件", "no_selection")
  }
  return executeMailOperation(
    account,
    undefined,
    ENDPOINTS.action,
    profile => ({
      connection: profile,
      folder,
      action,
    }),
    (profile, timeoutSeconds) => directApplyMailAction(profile, timeoutSeconds, action, folder),
  )
}
