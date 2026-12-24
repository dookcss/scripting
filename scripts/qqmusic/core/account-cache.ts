import { CookieJar } from "./cookie"
import { getDisplaySessionKey, isDisplaySessionCurrent, isSessionCurrent } from "./session-store"

export interface CacheTicket {
  generation: number
  revision: number
  account: string
  sessionToken: string
}

export class AccountCacheClock {
  private account = ""
  private generation = 0
  private revision = 0

  align(jar: CookieJar): boolean {
    const account = `${jar.sessionToken}:${jar.uin()}`
    if (this.account === account) return false
    this.account = account
    this.invalidate()
    return true
  }

  invalidate(): void {
    this.generation += 1
    this.revision += 1
  }

  mutate(): void {
    this.revision += 1
  }

  alignDisplay(): boolean {
    const account = getDisplaySessionKey()
    if (this.account === account) return false
    this.account = account
    this.invalidate()
    return true
  }

  ticket(jar: CookieJar): CacheTicket {
    return { generation: this.generation, revision: this.revision, account: this.account, sessionToken: jar.sessionToken }
  }

  isSessionValid(ticket: CacheTicket): boolean {
    return ticket.generation === this.generation && ticket.account === this.account
      && isSessionCurrent(ticket.sessionToken)
  }

  canDisplay(ticket: CacheTicket): boolean {
    return ticket.generation === this.generation && ticket.account === this.account
      && isDisplaySessionCurrent(ticket.sessionToken)
  }

  canReadCommit(ticket: CacheTicket): boolean {
    return this.isSessionValid(ticket) && ticket.revision === this.revision
  }
}
