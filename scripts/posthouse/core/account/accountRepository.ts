import type { EmailAccount } from "../types"
import { migrateLegacyScriptStorage } from "../migration/legacyStorage"

const ACCOUNTS_KEY = "email_accounts_v1"
const ACTIVE_ACCOUNT_KEY = "email_active_account_v1"

export type AccountDraft = Omit<
  EmailAccount,
  "id" | "createdAt" | "updatedAt"
> & {
  id?: string
}

function createAccountId(): string {
  return `acc_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
}

function readAccounts(): EmailAccount[] {
  migrateLegacyScriptStorage()
  return Storage.get<EmailAccount[]>(ACCOUNTS_KEY) ?? []
}

function writeAccounts(accounts: readonly EmailAccount[]): void {
  Storage.set(ACCOUNTS_KEY, accounts.slice())
}

export function listAccounts(): EmailAccount[] {
  return readAccounts()
    .slice()
    .sort((left, right) => right.updatedAt - left.updatedAt)
}

export function findAccount(accountId: string): EmailAccount | null {
  if (!accountId) return null
  return readAccounts().find(item => item.id === accountId) ?? null
}

export function getActiveAccountId(): string | null {
  migrateLegacyScriptStorage()
  return Storage.get<string>(ACTIVE_ACCOUNT_KEY)
}

export function setActiveAccountId(accountId: string | null): void {
  if (accountId == null) {
    Storage.remove(ACTIVE_ACCOUNT_KEY)
    return
  }
  Storage.set(ACTIVE_ACCOUNT_KEY, accountId)
}

export function getActiveAccount(): EmailAccount | null {
  const accounts = listAccounts()
  if (accounts.length === 0) return null

  const activeId = getActiveAccountId()
  if (activeId) {
    const matched = accounts.find(item => item.id === activeId)
    if (matched) return matched
  }
  return accounts[0]
}

function normalizeDraft(draft: AccountDraft): AccountDraft {
  const email = draft.email.trim()
  return {
    ...draft,
    email,
    name: draft.name.trim() || email,
    imapHost: draft.imapHost.trim(),
    smtpHost: draft.smtpHost.trim(),
    username: (draft.username || email).trim(),
    signature: draft.signature?.trim() ?? "",
  }
}

export function upsertAccount(draft: AccountDraft): EmailAccount {
  const accounts = readAccounts()
  const normalized = normalizeDraft(draft)
  const now = Date.now()

  const existingIndex = normalized.id
    ? accounts.findIndex(item => item.id === normalized.id)
    : -1

  let account: EmailAccount
  if (existingIndex >= 0) {
    const previous = accounts[existingIndex]
    account = {
      ...previous,
      ...normalized,
      id: previous.id,
      createdAt: previous.createdAt,
      updatedAt: now,
    }
    accounts[existingIndex] = account
  } else {
    account = {
      ...normalized,
      id: normalized.id || createAccountId(),
      createdAt: now,
      updatedAt: now,
    }
    accounts.push(account)
  }

  writeAccounts(accounts)

  if (!getActiveAccountId()) {
    setActiveAccountId(account.id)
  }
  return account
}

export function removeAccount(accountId: string): void {
  const remaining = readAccounts().filter(item => item.id !== accountId)
  writeAccounts(remaining)

  if (getActiveAccountId() === accountId) {
    const next = remaining
      .slice()
      .sort((left, right) => right.updatedAt - left.updatedAt)[0]
    setActiveAccountId(next?.id ?? null)
  }
}
