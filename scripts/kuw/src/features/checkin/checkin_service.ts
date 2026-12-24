import {
  reportListenSong,
  claimAdVipReward,
  getMonthVipRecord,
  YouthErrorCode,
} from "../../infrastructure/kugou/api"
import { DeviceContext, getSharedDeviceContext } from "../../infrastructure/kugou/sign"
import { Session } from "../../domain/account/session"
import { CheckinStatus, initialCheckinStatus } from "../../domain/account/checkin"
import { log } from "../../core/logging/logger"

const TAG = "checkin"

const MAX_CLAIM_PER_RUN = 8

const AD_CLAIM_INTERVAL_MS = 8_000

const RETRY_BACKOFF_BASE_MS = 6_000

const CLAIM_RETRY_MAX = 3

type ClaimOutcome =
  | { kind: "success"; awardHours: number; remain: number; total: number }
  | { kind: "no-remain" }
  | { kind: "frequent" }
  | { kind: "cancelled" }
  | { kind: "failed"; reason: string }

export type CheckinOutcome = "checked-in" | "already-done" | "cancelled" | "failed"

function describeError(errorCode: number, errorMsg?: string): string {
  if (errorMsg) return errorMsg
  switch (errorCode) {
    case YouthErrorCode.TooFrequent:
      return "操作过于频繁"
    case YouthErrorCode.NoRemain:
      return "今日次数已用尽"
    case YouthErrorCode.InvalidToken:
      return "登录已失效，请重新登录"
    default:
      return `请求失败（${errorCode}）`
  }
}

export class CheckinService {
  private ctx: DeviceContext = getSharedDeviceContext()
  private status: CheckinStatus = initialCheckinStatus()

  private token = 0

  private runningToken: number | null = null

  private timers = new Set<ReturnType<typeof setTimeout>>()

  onStatusChange?: (status: CheckinStatus) => void

  onAuthExpired?: (userid: string) => void

  getStatus(): CheckinStatus {
    return { ...this.status }
  }

  private isReady(session: Session | null): boolean {
    return Boolean(session?.userid && session?.token)
  }

  private update(patch: Partial<CheckinStatus>): void {
    this.status = { ...this.status, ...patch }
    this.onStatusChange?.(this.getStatus())
  }

  async handleSessionChange(session: Session | null): Promise<void> {
    const nextUserid = session?.userid ?? ""
    if (this.runningToken !== null && this.status.userid && this.status.userid !== nextUserid) {
      log.info(TAG, "切号中止在跑的签到任务:", this.status.userid, "→", nextUserid || "(未登录)")
      this.abortRunning()
    }
    await this.refresh(session)
  }

  private abortRunning(): void {
    this.token += 1
    this.runningToken = null
    for (const timer of this.timers) clearTimeout(timer)
    this.timers.clear()
  }

  async refresh(session: Session | null): Promise<void> {

    if (this.runningToken !== null) {
      log.info(TAG, "签到任务进行中，跳过状态刷新")
      return
    }

    const myToken = ++this.token

    if (!this.isReady(session)) {
      this.update({ ...initialCheckinStatus(), message: "" })
      return
    }

    this.update({
      ...initialCheckinStatus(),
      userid: session!.userid,
      phase: "querying",
      message: "正在查询今日状态…",
    })

    const record = await getMonthVipRecord(this.ctx, session!.userid, session!.token)

    if (myToken !== this.token) {
      log.info(TAG, "丢弃过期状态响应: token=", myToken, "latest=", this.token)
      return
    }

    if (!record || record.status !== 1 || !record.data) {

      const isAuthExpired = record?.error_code === YouthErrorCode.InvalidToken
      this.update({
        phase: "error",
        isListenDone: false,
        adRemain: null,
        adTotal: null,
        claimed: 0,
        message: record
          ? describeError(record.error_code, record.error_msg)
          : "状态查询失败，请稍后重试",
        canCheckin: false,
        canClaimAd: !isAuthExpired,
      })

      if (isAuthExpired) this.onAuthExpired?.(session!.userid)
      return
    }

    const serverDate = formatServerDate(record.data.server_time)
    const isListenDone = record.data.list.some((item) => item.day === serverDate)

    this.update({
      phase: "idle",
      isListenDone,
      adRemain: null,
      adTotal: null,
      claimed: 0,
      message: isListenDone ? "今日已签到，可继续领取会员时长" : "今日尚未签到",
      canCheckin: !isListenDone,
      canClaimAd: true,
    })
  }

  async checkin(session: Session | null): Promise<CheckinOutcome> {
    if (!this.isReady(session)) {
      this.update({ message: "请先登录后再签到" })
      return "failed"
    }
    if (this.runningToken !== null) {
      log.warn(TAG, "签到任务进行中，忽略重复触发")
      return "failed"
    }

    const myToken = ++this.token
    this.runningToken = myToken
    const isStale = () => myToken !== this.token

    const { userid, token } = session!

    this.update({ userid })

    try {
      let alreadyDone = false

      if (!this.status.isListenDone) {
        this.update({ phase: "listening", message: "正在领取今日会员…" })
        const listen = await reportListenSong(this.ctx, userid, token)
        if (isStale()) return "cancelled"

        if (!listen) {
          this.update({ message: "签到失败，请检查网络后重试" })
        } else if (listen.status === 1) {
          this.update({ isListenDone: true, canCheckin: false, message: "签到成功，正在领取会员时长…" })
        } else if (listen.error_code === YouthErrorCode.AlreadyCheckedIn) {
          alreadyDone = true
          this.update({ isListenDone: true, canCheckin: false, message: "今日已签到，正在领取会员时长…" })
        } else if (listen.error_code === YouthErrorCode.InvalidToken) {
          this.update({ message: "登录已失效，请重新登录", canCheckin: false, canClaimAd: false })
          this.onAuthExpired?.(userid)
          return "failed"
        } else {
          this.update({ message: `签到失败：${describeError(listen.error_code, listen.error_msg)}` })
        }
      } else {
        alreadyDone = true
      }

      if (isStale()) return "cancelled"

      const claimResult = await this.claimAdRewards(userid, token, isStale)
      if (isStale()) return "cancelled"

      this.update({
        phase: claimResult.failed ? "error" : "done",
        canCheckin: false,
        canClaimAd: (this.status.adRemain ?? 1) > 0,
        message: claimResult.message,
      })

      if (claimResult.failed) return "failed"
      return alreadyDone ? "already-done" : "checked-in"
    } finally {

      if (this.runningToken === myToken) {
        this.runningToken = null
        for (const timer of this.timers) clearTimeout(timer)
        this.timers.clear()
      }
    }
  }

  private async claimAdRewards(
    userid: string,
    token: string,
    isStale: () => boolean
  ): Promise<{ message: string; failed: boolean }> {
    let claimed = 0
    let awardedHours = 0
    let total = this.status.adTotal ?? MAX_CLAIM_PER_RUN
    let remain = this.status.adRemain ?? MAX_CLAIM_PER_RUN

    while (claimed < MAX_CLAIM_PER_RUN && remain > 0) {
      if (isStale()) break

      this.update({
        phase: "claiming",
        claimed,
        message: `正在领取会员时长（${claimed}/${total}）…`,
      })

      const outcome = await this.claimOnce(userid, token, isStale)

      if (outcome.kind === "success") {
        claimed += 1
        awardedHours += outcome.awardHours
        total = outcome.total
        remain = outcome.remain
        this.update({
          claimed,
          adTotal: outcome.total,
          adRemain: outcome.remain,
          message: `已领取 ${claimed} 次，共 +${awardedHours} 小时会员`,
        })
      } else if (outcome.kind === "no-remain") {
        remain = 0
        this.update({ adRemain: 0, adTotal: total })
        break
      } else if (outcome.kind === "cancelled") {
        break
      } else if (outcome.kind === "failed") {
        return {
          failed: claimed === 0,
          message: claimed > 0
            ? `已领取 ${claimed} 次（+${awardedHours} 小时），后续失败：${outcome.reason}`
            : `领取失败：${outcome.reason}`,
        }
      }

      else if (outcome.kind === "frequent") {
        return {
          failed: claimed === 0,
          message: claimed > 0
            ? `已领取 ${claimed} 次（+${awardedHours} 小时），服务端限频，请稍后再试`
            : "服务端限频，请稍后再试",
        }
      }

      const hasMore = claimed < MAX_CLAIM_PER_RUN && remain > 0
      if (hasMore && !(await this.wait(AD_CLAIM_INTERVAL_MS, isStale))) {
        break
      }
    }

    if (claimed === 0) {
      return {
        failed: false,
        message: this.status.adRemain === 0 ? "今日会员时长已全部领完" : "未获取到新的会员时长",
      }
    }
    return { failed: false, message: `已领取 ${claimed} 次，共 +${awardedHours} 小时会员` }
  }

  private async claimOnce(
    userid: string,
    token: string,
    isStale: () => boolean
  ): Promise<ClaimOutcome> {
    for (let attempt = 0; attempt < CLAIM_RETRY_MAX; attempt++) {
      const resp = await claimAdVipReward(this.ctx, userid, token)
      if (isStale()) return { kind: "cancelled" }

      if (!resp) return { kind: "failed", reason: "网络异常" }

      if (resp.status === 1 && resp.data) {
        return {
          kind: "success",
          awardHours: resp.data.award_vip_hour,
          remain: resp.data.remain,
          total: resp.data.total,
        }
      }

      if (resp.error_code === YouthErrorCode.NoRemain) return { kind: "no-remain" }

      if (resp.error_code === YouthErrorCode.InvalidToken) {
        this.onAuthExpired?.(userid)
        return { kind: "failed", reason: "登录已失效，请重新登录" }
      }

      if (resp.error_code === YouthErrorCode.TooFrequent) {
        const backoff = RETRY_BACKOFF_BASE_MS * (attempt + 1)
        log.info(TAG, `命中限频，${backoff}ms 后重试（第 ${attempt + 1} 次）`)
        const finished = await this.wait(backoff, isStale)
        if (!finished) return { kind: "cancelled" }
        continue
      }

      return { kind: "failed", reason: describeError(resp.error_code, resp.error_msg) }
    }
    return { kind: "frequent" }
  }

  private wait(ms: number, isStale: () => boolean): Promise<boolean> {
    return new Promise((resolve) => {
      if (isStale()) {
        resolve(false)
        return
      }
      const timer = setTimeout(() => {
        this.timers.delete(timer)
        resolve(!isStale())
      }, ms)
      this.timers.add(timer)
    })
  }
}

function formatServerDate(serverSeconds: number): string {
  if (!Number.isFinite(serverSeconds) || serverSeconds <= 0) return ""
  const beijing = new Date((serverSeconds + 8 * 60 * 60) * 1000)
  const month = String(beijing.getUTCMonth() + 1).padStart(2, "0")
  const day = String(beijing.getUTCDate()).padStart(2, "0")
  return `${beijing.getUTCFullYear()}-${month}-${day}`
}
