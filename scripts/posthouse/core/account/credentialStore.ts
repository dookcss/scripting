const passwordKey = (accountId: string) => `email_pwd_${accountId}`

export function getAccountPassword(accountId: string): string {
  if (!accountId) return ""
  return Keychain.get(passwordKey(accountId)) ?? ""
}

export function saveAccountPassword(accountId: string, password: string): void {
  if (!accountId) return

  if (!password) {
    Keychain.remove(passwordKey(accountId))
    return
  }
  Keychain.set(passwordKey(accountId), password, {
    accessibility: "first_unlock_this_device",
  })
}

export function removeAccountPassword(accountId: string): void {
  if (!accountId) return
  Keychain.remove(passwordKey(accountId))
}

export function hasAccountPassword(accountId: string): boolean {
  return getAccountPassword(accountId).length > 0
}
