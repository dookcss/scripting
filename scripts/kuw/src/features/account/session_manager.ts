import {
  sendMobileCode,
  loginByVerifyCode,
  getVipEntrance,
  getUnionVip,
  getUserProfile,
  CandidateAccount,
  YouthErrorCode,
} from "../../infrastructure/kugou/api"
import { DeviceContext, getSharedDeviceContext } from "../../infrastructure/kugou/sign"
import {
  loadSession,
  saveSession,
  clearSession,
  loadAccounts,
  saveAccount,
  removeAccount,
} from "../../infrastructure/persistence/session_database"
import { sessionSet, sessionRemove } from "../../infrastructure/persistence/session_bus"
import { Session } from "../../domain/account/session"
import { log } from "../../core/logging/logger"

export type { CandidateAccount } from "../../infrastructure/kugou/api"

const TAG = "session"

export function getErrorMsg(errCode: number, defaultMsg: string): string {
  switch (errCode) {
    case 20010:
      return "请求受限(20010)：触发服务端风控校验或请求过快"
    case 20006:
      return "请求参数或签名错误(20006)"
    case 20011:
    case 20012:
    case 20015:
      return "验证码错误或已失效"
    case 20002:
      return "手机号格式不正确"
    case 34175:
      return "检测到该手机号绑定了多个账号，请选择要登录的账号"
    default:
      return errCode ? `${defaultMsg} (${errCode})` : defaultMsg
  }
}

type SessionValidity = "valid" | "invalid" | "unknown"

export class SessionManager {
  private ctx: DeviceContext = getSharedDeviceContext()
  private session: Session | null = null
  private accounts: Session[] = []
  private candidateAccounts: CandidateAccount[] = []
  private countdownTimer: (() => void) | null = null

  private countdownEndAt = 0

  onSessionChange?: (s: Session | null) => void
  onVipTextChange?: (text: string) => void
  onMessage?: (msg: string) => void
  onCountdown?: (sec: number) => void
  onCandidateAccountsChange?: (accounts: CandidateAccount[]) => void

  getCandidateAccounts(): CandidateAccount[] {
    return this.candidateAccounts
  }

  clearCandidateAccounts(): void {
    if (this.candidateAccounts.length > 0) {
      this.candidateAccounts = []
      this.onCandidateAccountsChange?.([])
    }
  }

  async init() {
    this.accounts = await loadAccounts()
    this.session = await loadSession()
    log.info(TAG, "init: 会话=", this.session ? `userid=${this.session.userid} token=${this.session.token.slice(0, 8)}…` : "null", "已存账号数=", this.accounts.length)

    if (this.session) {
      sessionSet("kuw_session", {
        userid: this.session.userid,
        token: this.session.token,
      })
    } else {
      sessionRemove("kuw_session")
    }
    this.onSessionChange?.(this.session)
    if (!this.session) return

    const restored = this.session
    this.refreshVipText(restored)

    void this.refreshVipOrInvalidate(restored).then((isValid) => {
      if (!isValid || this.session !== restored) return
      void this.refreshUserProfile(restored)
    })
  }

  get current(): Session | null {
    return this.session
  }

  listAccounts(): Session[] {
    return this.accounts.map((a) => ({ ...a }))
  }

  async switchTo(userid: string): Promise<boolean> {
    const target = this.accounts.find((a) => a.userid === userid)
    if (!target) {
      this.onMessage?.("未找到该账号")
      return false
    }

    const activated: Session = { ...target }

    this.session = activated
    this.onVipTextChange?.("")
    log.info(TAG, "切换账号: userid=", activated.userid, "username=", activated.username)

    if (!(await this.refreshVipOrInvalidate(activated))) return false

    await saveSession(activated)
    sessionSet("kuw_session", {
      userid: activated.userid,
      token: activated.token,
    })
    this.onSessionChange?.(activated)
    this.onMessage?.(`已切换到 ${activated.username || activated.userid}`)
    if (!activated.avatarUrl) {
      void this.refreshUserProfile(activated)
    }
    return true
  }

  async removeAccount(userid: string): Promise<void> {
    this.accounts = this.accounts.filter((a) => a.userid !== userid)
    await removeAccount(userid)
    log.info(TAG, "移除账号: userid=", userid)
  }

  async refreshAccounts(): Promise<void> {
    this.accounts = await loadAccounts()
  }

  private refreshVipText(s: Session) {
    const text = s.isVip === 1
      ? s.vipEndTime
        ? `VIP · ${s.vipEndTime} 到期`
        : "VIP"
      : "普通用户"
    this.onVipTextChange?.(text)
  }

  async refreshVipEntrance(s: Session): Promise<SessionValidity> {
    log.info(TAG, "刷新 VIP 状态…")
    const vip = await getVipEntrance(this.ctx, s.userid, s.token)
    if (vip && vip.status === 1 && vip.data) {
      s.isVip = vip.data.busi_vip?.[0]?.is_vip ?? 0
      s.vipEndTime = vip.data.vip_end_date_with_unclaimed ?? ""
      log.info(TAG, "VIP 状态: isVip=", s.isVip, "到期=", s.vipEndTime)
      await this.persistVip(s)
      return "valid"
    }

    if (vip?.error_code === YouthErrorCode.InvalidToken) {
      log.warn(TAG, "VIP 状态查询被拒: error_code=", vip.error_code)
      return "invalid"
    }

    log.warn(TAG, "VIP 状态刷新失败: status=", vip?.status, "error_code=", vip?.error_code, "，回退 get_union_vip")
    const union = await getUnionVip(this.ctx, s.userid, s.token)
    if (union && union.status === 1 && union.data) {
      const active = (union.data.busi_vip ?? []).filter((v) => v.is_vip === 1)
      s.isVip = active.length > 0 ? 1 : 0

      s.vipEndTime = active
        .map((v) => v.vip_end_time)
        .filter(Boolean)
        .sort()
        .pop() ?? ""
      log.info(TAG, "VIP 状态（union_vip 兜底）: isVip=", s.isVip, "到期=", s.vipEndTime)
      await this.persistVip(s)
      return "valid"
    }
    if (union?.error_code === YouthErrorCode.InvalidToken) {
      log.warn(TAG, "VIP 状态兜底查询同样被拒: error_code=", union.error_code)
      return "invalid"
    }

    log.warn(TAG, "VIP 状态兜底也失败: status=", union?.status, "error_code=", union?.error_code)
    return "unknown"
  }

  private async persistVip(s: Session): Promise<void> {
    this.onSessionChange?.({ ...s })
    this.refreshVipText(s)
    await saveSession(s)
    await saveAccount(s)
  }

  private async refreshVipOrInvalidate(s: Session): Promise<boolean> {
    const validity = await this.refreshVipEntrance(s)
    if (validity !== "invalid") return true

    if (this.session?.userid === s.userid && this.session?.token === s.token) {
      await this.invalidateSession("登录状态已失效，请重新登录")
    }
    return false
  }

  async refreshUserProfile(s: Session, force = false) {
    if (s.avatarUrl && !force) return
    log.info(TAG, "刷新用户资料（头像）…")
    const profile = await getUserProfile(this.ctx, s.userid, s.token)
    if (profile) {
      s.avatarUrl = profile.avatarUrl
      if (profile.nickname && (!s.username || force || /^kgopen\d+$/.test(s.username))) {
        s.username = profile.nickname
      }
      this.onSessionChange?.({ ...s })
      await saveSession(s)
      await saveAccount(s)
      log.info(TAG, "头像刷新成功: ", profile.avatarUrl.slice(0, 60))
    } else {
      log.warn(TAG, "头像刷新失败")
    }
  }

  async refreshSession(): Promise<void> {
    log.info(TAG, "refreshSession 触发")
    if (this.session) {

      const isValid = await this.refreshVipOrInvalidate(this.session)
      if (!isValid) return
      await this.refreshUserProfile(this.session, true)
    }
    this.accounts = await loadAccounts()
    if (this.session) {
      this.onSessionChange?.({ ...this.session })
    }
  }

  async sendCode(phone: string): Promise<boolean> {
    this.clearCandidateAccounts()
    if (phone.length !== 11) {
      this.onMessage?.("请输入 11 位手机号")
      return false
    }
    if (this.getCountdown() > 0) {
      this.onMessage?.("验证码已发送，请稍后再试")
      return false
    }

    this.onMessage?.("发送中…")
    log.info(TAG, "sendCode: phone=", phone)
    const result = await sendMobileCode(this.ctx, phone)
    if (result && result.status === 1) {
      const restSec = result.data?.rest_sec ?? 0
      const count = result.data?.count
      const countTip = count !== undefined ? `，今日剩余 ${count} 次` : ""
      log.info(TAG, "sendCode 成功: rest_sec=", restSec, "count=", count)
      this.onMessage?.(`验证码已发送${countTip}`)
      this.startCountdown(restSec > 0 ? restSec : 60)
      return true
    } else {
      const code = result?.error_code ?? 0
      const msg =
        result?.error_msg || getErrorMsg(code, "发送失败，请稍后重试")
      log.warn(TAG, "sendCode 失败: error_code=", code, "error_msg=", result?.error_msg)
      this.onMessage?.(msg)
      return false
    }
  }

  private getCountdown(): number {
    if (this.countdownEndAt <= 0) return 0
    const remain = Math.ceil((this.countdownEndAt - Date.now()) / 1000)
    if (remain <= 0) {
      this.countdownEndAt = 0
      return 0
    }
    return remain
  }

  private startCountdown(sec: number) {
    if (sec <= 0) {
      this.countdownEndAt = 0
      this.onCountdown?.(0)
      return
    }
    this.countdownEndAt = Date.now() + sec * 1000
    this.onCountdown?.(sec)

    if (this.countdownTimer) return
    let stopped = false
    this.countdownTimer = () => {
      stopped = true
      this.countdownTimer = null
    }
    const tick = () => {
      if (stopped) return
      const remain = this.getCountdown()
      if (remain <= 0) {
        this.onCountdown?.(0)
        this.countdownTimer = null
        return
      }
      this.onCountdown?.(remain)
      setTimeout(tick, 1000)
    }
    setTimeout(tick, 1000)
  }

  async login(phone: string, code: string, selectedUserId?: string | number): Promise<boolean> {
    if (phone.length !== 11 || code.length < 4) {
      this.onMessage?.("请检查手机号和验证码")
      return false
    }
    this.onMessage?.(selectedUserId ? "正在登录所选账号…" : "登录中…")
    log.info(TAG, "login: phone=", phone, "code=", code, "selectedUserId=", selectedUserId)
    const result = await loginByVerifyCode(this.ctx, phone, code, selectedUserId)
    if (
      result &&
      result.status === 1 &&
      result.data &&
      result.data.token
    ) {
      this.clearCandidateAccounts()
      const s: Session = {
        userid: String(result.data.userid),
        token: result.data.token,
        username: result.data.username || "",
        isVip: result.data.is_vip ?? 0,
        vipEndTime: "",
      }
      this.session = s
      log.info(TAG, "登录成功: userid=", s.userid, "username=", s.username, "token=", s.token.slice(0, 8), "…")
      this.onSessionChange?.(s)
      await saveSession(s)
      await saveAccount(s)
      this.accounts = await loadAccounts()

      sessionSet("kuw_session", {
        userid: s.userid,
        token: s.token,
      })
      this.onMessage?.("登录成功")

      void this.refreshVipEntrance(s)
      void this.refreshUserProfile(s)
      return true
    } else if (result?.error_code === 34175 && result.data?.info_list && result.data.info_list.length > 0) {
      this.candidateAccounts = result.data.info_list
      this.onCandidateAccountsChange?.(this.candidateAccounts)
      const msg = "该手机号绑定了多个账号，请选择要登录的账号"
      log.info(TAG, msg, "候选账号数=", this.candidateAccounts.length)
      this.onMessage?.(msg)
      return false
    } else {
      const errCode = result?.error_code ?? 0
      const msg =
        result?.error_msg ||
        getErrorMsg(errCode, "登录失败，验证码错误或已过期")
      log.warn(TAG, "登录失败: error_code=", errCode, "error_msg=", result?.error_msg, "status=", result?.status)
      this.onMessage?.(msg)
      return false
    }
  }

  async logout(): Promise<void> {
    log.info(TAG, "退出登录")
    await this.resetSession()
    this.onMessage?.("已退出登录")
  }

  async handleAuthExpired(userid: string): Promise<void> {
    if (this.session?.userid !== userid) return
    await this.invalidateSession("登录状态已失效，请重新登录")
  }

  private async invalidateSession(reason: string): Promise<void> {
    log.warn(TAG, "会话凭证失效，自动登出: userid=", this.session?.userid ?? "")
    await this.resetSession()
    this.onMessage?.(reason)
  }

  private async resetSession(): Promise<void> {
    this.session = null
    this.onSessionChange?.(null)
    this.onVipTextChange?.("")
    await clearSession()
    sessionRemove("kuw_session")
  }
}
