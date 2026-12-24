import { useEffect, useMemo, useState } from "scripting"
import { toAppError } from "../../common"
import type { AppError, AppResult } from "../../common"
import {
  getAccountPassword,
  getActiveAccountId,
  getPreset,
  getRelaySettings,
  guessProviderByEmail,
  listAccounts,
  removeAccount,
  removeAccountPassword,
  saveAccountPassword,
  setActiveAccountId,
  testConnection,
  upsertAccount,
} from "../../core"
import type {
  AccountDraft,
  EmailAccount,
  EmailProviderId,
} from "../../core"

export type AccountChannel = "auto" | "proxy" | "direct"

export type AccountFormValues = {
  name: string
  email: string
  password: string
  providerId: EmailProviderId
  imapHost: string
  imapPort: string
  imapSecure: boolean
  smtpHost: string
  smtpPort: string
  smtpSecure: boolean
  smtpStartTLS: boolean
  username: string
  channel: AccountChannel
  signature: string
}

function channelFromAccount(account: EmailAccount | null): AccountChannel {
  if (!account || account.useProxy === null) return "auto"
  return account.useProxy ? "proxy" : "direct"
}

function channelToUseProxy(channel: AccountChannel): boolean | null {
  if (channel === "auto") return null
  return channel === "proxy"
}

export function createFormValues(
  account: EmailAccount | null,
): AccountFormValues {
  const preset = getPreset(account?.providerId ?? "qq")

  return {
    name: account?.name ?? "",
    email: account?.email ?? "",
    password: account ? getAccountPassword(account.id) : "",
    providerId: account?.providerId ?? "qq",
    imapHost: account?.imapHost ?? preset.imapHost,
    imapPort: String(account?.imapPort ?? preset.imapPort),
    imapSecure: account?.imapSecure ?? preset.imapSecure,
    smtpHost: account?.smtpHost ?? preset.smtpHost,
    smtpPort: String(account?.smtpPort ?? preset.smtpPort),
    smtpSecure: account?.smtpSecure ?? preset.smtpSecure,
    smtpStartTLS: account?.smtpStartTLS ?? preset.smtpStartTLS,
    username: account?.username ?? "",
    channel: channelFromAccount(account),
    signature: account?.signature ?? "",
  }
}

export function applyProviderPreset(
  values: AccountFormValues,
  providerId: EmailProviderId,
): AccountFormValues {
  if (providerId === "custom") {
    return { ...values, providerId }
  }

  const preset = getPreset(providerId)
  return {
    ...values,
    providerId,
    imapHost: preset.imapHost,
    imapPort: String(preset.imapPort),
    imapSecure: preset.imapSecure,
    smtpHost: preset.smtpHost,
    smtpPort: String(preset.smtpPort),
    smtpSecure: preset.smtpSecure,
    smtpStartTLS: preset.smtpStartTLS,
  }
}

export function inferProviderFromEmail(
  values: AccountFormValues,
  email: string,
): AccountFormValues {
  const next = { ...values, email }
  const preset = guessProviderByEmail(email)
  if (preset.id === "custom") return next
  return {
    ...next,
    providerId: preset.id,
    imapHost: preset.imapHost,
    imapPort: String(preset.imapPort),
    imapSecure: preset.imapSecure,
    smtpHost: preset.smtpHost,
    smtpPort: String(preset.smtpPort),
    smtpSecure: preset.smtpSecure,
    smtpStartTLS: preset.smtpStartTLS,
  }
}

type ValidatedForm = {
  draft: AccountDraft
  password: string
}

function validateForm(
  values: AccountFormValues,
  accountId?: string,
): AppResult<ValidatedForm> {
  const email = values.email.trim()
  if (!email.includes("@") || email.startsWith("@") || email.endsWith("@")) {
    return {
      ok: false,
      error: { kind: "validation", message: "请输入有效的邮箱地址" },
    }
  }

  const imapHost = values.imapHost.trim()
  const smtpHost = values.smtpHost.trim()
  if (!imapHost || !smtpHost) {
    return {
      ok: false,
      error: { kind: "validation", message: "请补全 IMAP 与 SMTP 主机地址" },
    }
  }

  const imapPort = Number.parseInt(values.imapPort, 10)
  const smtpPort = Number.parseInt(values.smtpPort, 10)
  const isValidPort = (port: number) =>
    Number.isInteger(port) && port > 0 && port <= 65535
  if (!isValidPort(imapPort) || !isValidPort(smtpPort)) {
    return {
      ok: false,
      error: { kind: "validation", message: "请填写有效的 IMAP / SMTP 端口" },
    }
  }

  const password = values.password
  if (!password) {
    return {
      ok: false,
      error: { kind: "validation", message: "请填写密码或应用专用密码" },
    }
  }

  return {
    ok: true,
    data: {
      draft: {
        id: accountId,
        name: values.name.trim() || email,
        email,
        providerId: values.providerId,
        imapHost,
        imapPort,
        imapSecure: values.imapSecure,
        smtpHost,
        smtpPort,
        smtpSecure: values.smtpSecure,
        smtpStartTLS: values.smtpStartTLS,
        username: values.username.trim() || email,
        useProxy: channelToUseProxy(values.channel),
        signature: values.signature.trim(),
      },
      password,
    },
  }
}

export function saveAccount(
  values: AccountFormValues,
  accountId?: string,
): AppResult<EmailAccount> {
  const validated = validateForm(values, accountId)
  if (!validated.ok) return validated

  const account = upsertAccount(validated.data.draft)
  saveAccountPassword(account.id, validated.data.password)
  return { ok: true, data: account }
}

export async function testAccountForm(
  values: AccountFormValues,
  accountId?: string,
): Promise<AppResult<{ folder: string; exists: number }>> {
  const validated = validateForm(values, accountId)
  if (!validated.ok) return validated

  const now = Date.now()
  const probe: EmailAccount = {
    ...validated.data.draft,
    id: accountId || "probe",
    createdAt: now,
    updatedAt: now,
  }

  try {
    return await testConnection(probe, validated.data.password)
  } catch (error: unknown) {
    return { ok: false, error: toAppError(error, "连接测试失败") }
  }
}

export type AccountListController = {
  accounts: EmailAccount[]
  activeId: string | null

  relaySummary: string
  reload: () => void
  activate: (accountId: string) => void
  remove: (accountId: string) => void
}

export function useAccountListController(): AccountListController {
  const [accounts, setAccounts] = useState<EmailAccount[]>([])
  const [activeId, setActiveId] = useState<string | null>(null)
  const [relaySummary, setRelaySummary] = useState("")

  const reload = () => {
    setAccounts(listAccounts())
    setActiveId(getActiveAccountId())

    const relay = getRelaySettings()
    if (relay.mode === "proxy") {
      setRelaySummary(
        relay.workerUrl ? `全局中转：${relay.workerUrl}` : "已设为全局 Worker 中转（未填写地址）",
      )
      return
    }
    if (relay.mode === "direct") {
      setRelaySummary("全局本机直连（直接连接邮箱服务器，不经中转）")
      return
    }
    setRelaySummary(
      relay.workerUrl
        ? `智能分流：国内邮箱本机直连，外网走 ${relay.workerUrl}`
        : "国内邮箱默认本机直连（外网邮箱需在设置中配置 Worker）",
    )
  }

  useEffect(() => {
    reload()
  }, [])

  const activate = (accountId: string) => {
    setActiveAccountId(accountId)
    setActiveId(accountId)
  }

  const remove = (accountId: string) => {
    removeAccount(accountId)
    removeAccountPassword(accountId)
    reload()
  }

  return { accounts, activeId, relaySummary, reload, activate, remove }
}

export type AccountFormController = {
  values: AccountFormValues
  testing: boolean
  isEdit: boolean
  update: <K extends keyof AccountFormValues>(
    field: K,
    value: AccountFormValues[K],
  ) => void
  changeEmail: (email: string) => void
  changeProvider: (providerId: EmailProviderId) => void
  submit: () => AppResult<EmailAccount>
  test: () => Promise<AppResult<{ folder: string; exists: number }>>
  providerHint: string
}

export function useAccountFormController(
  account: EmailAccount | null,
): AccountFormController {
  const [values, setValues] = useState<AccountFormValues>(() =>
    createFormValues(account),
  )
  const [testing, setTesting] = useState(false)

  const isEdit = account != null

  useEffect(() => {
    setValues(createFormValues(account))
  }, [account?.id])

  function update<K extends keyof AccountFormValues>(
    field: K,
    value: AccountFormValues[K],
  ) {
    setValues(prev => ({ ...prev, [field]: value }))
  }

  const changeEmail = (email: string) => {
    setValues(prev =>
      isEdit ? { ...prev, email } : inferProviderFromEmail(prev, email),
    )
  }

  const changeProvider = (providerId: EmailProviderId) => {
    setValues(prev => applyProviderPreset(prev, providerId))
  }

  const submit = () => saveAccount(values, account?.id)

  const test = async () => {
    setTesting(true)
    try {
      return await testAccountForm(values, account?.id)
    } finally {
      setTesting(false)
    }
  }

  const providerHint = useMemo(
    () => getPreset(values.providerId).hint,
    [values.providerId],
  )

  return {
    values,
    testing,
    isEdit,
    update,
    changeEmail,
    changeProvider,
    submit,
    test,
    providerHint,
  }
}

export type { AppError }
