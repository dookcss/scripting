import {
  Button,
  HStack,
  Image,
  Navigation,
  NavigationStack,
  ProgressView,
  Spacer,
  Text,
  VStack,
  LiveActivity,
  modifiers,
  useEffect,
  useRef,
  useState,
} from "scripting"
import type { Color } from "scripting"
import { CookieJar } from "../core/cookie"
import { verifyLogin } from "../core/api"
import {
  completeAppQrLogin,
  startAppQrSession,
  type AppQrSession,
} from "../core/app-qr-login"
import { resetRenewBackoff } from "../core/ck-renew"
import { clearDislikeCache } from "../core/dislike"
import { clearLikedCache } from "../core/liked"
import { clearPlaylistFavCache } from "../core/playlist-fav"
import {
  POLL_MS,
  completeSession,
  fetchQrCode,
  isQrStale,
  pollQrStatus,
  type QrSession,
} from "../core/qr-login"
import {
  exchangeWxMusicKey,
  fetchWxQrCode,
  isWxQrStale,
  pollWxQrStatus,
  type WxQrSession,
} from "../core/wx-qr-login"
import { exchangeMusicKey } from "../core/web-login"
import { LoginLiveActivity, type LoginActivityState } from "../live_activity"
import { createLogger } from "../core/logger"
import { presentDiagnostics } from "../core/diagnostic-actions"
import { presentDiagnosticConsole } from "./DiagnosticConsole"
import { AppIcon } from "./AppIcon"

const log = createLogger("auth")

export interface LoginResultInfo {
  ok: boolean
  nickname?: string
  uin?: string
}

type LoginChannel = "app" | "wx" | "qq_web"

const STORAGE_KEY_LOGIN_CHANNEL = "qqmusic.preferredLoginChannel"

const CHANNEL_OPTIONS: ReadonlyArray<{
  key: LoginChannel
  label: string
  hint: string
  scanTip: string
}> = [
  {
    key: "app",
    label: "通用扫码",
    hint: "支持手机 QQ / 微信 / QQ 音乐 App 扫码（支持自动续期）",
    scanTip: "请用手机 QQ、微信或 QQ 音乐 App 扫描上方二维码",
  },
  {
    key: "wx",
    label: "微信扫码",
    hint: "打开微信 → 扫一扫（纯 HTTP，支持自动续期）",
    scanTip: "请用微信扫描上方二维码",
  },
  {
    key: "qq_web",
    label: "QQ 网页",
    hint: "打开手机 QQ → 扫一扫（传统通道，3 天需重扫）",
    scanTip: "请用手机 QQ 扫描上方二维码",
  },
]

function loadPreferredChannel(): LoginChannel {
  try {
    const saved = Storage.get<string>(STORAGE_KEY_LOGIN_CHANNEL)
    if (saved === "app" || saved === "wx" || saved === "qq_web") return saved
  } catch (_) {}
  return "app"
}

function savePreferredChannel(channel: LoginChannel): void {
  try {
    Storage.set(STORAGE_KEY_LOGIN_CHANNEL, channel)
  } catch (_) {}
}

const LOGIN_TIMEOUT_MS = 300_000
const ACTIVITY_TICK_MS = 1000

type ActivityListener = Parameters<LiveActivity<LoginActivityState>["addUpdateListener"]>[0]

type LoginAttempt = {
  cancelled: boolean
  finishing: boolean
  done: boolean
  resourcesClosed: boolean
  startedAt: number
  activity: LiveActivity<LoginActivityState> | null
  listener: ActivityListener | null
  ticker: ReturnType<typeof setInterval> | null
  pollTimer: ReturnType<typeof setTimeout> | null
  wakePoll: (() => void) | null
  cleanupChannel: (() => void) | null
  updating: boolean
}

let keeperOwner: LoginAttempt | null = null
let resourceQueue: Promise<void> = Promise.resolve()

function enqueueResource(task: () => Promise<void>): Promise<void> {
  const pending = resourceQueue.then(task).catch(error => {
    log.warn(`登录资源处理失败：${String(error)}`)
  })
  resourceQueue = pending
  return pending
}

function closeResources(owner: LoginAttempt): void {
  owner.resourcesClosed = true
  if (owner.ticker !== null) clearInterval(owner.ticker)
  owner.ticker = null
  if (owner.activity && owner.listener) {
    try {
      owner.activity.removeUpdateListener(owner.listener)
    } catch (error) {
      log.warn(`移除登录活动监听失败：${String(error)}`)
    }
  }
  owner.listener = null
}

async function endResources(owner: LoginAttempt): Promise<void> {
  closeResources(owner)
  const activity = owner.activity
  owner.activity = null
  if (activity) {
    const seconds = Math.floor((Date.now() - owner.startedAt) / 1000)
    await activity.end({ text: "登录已结束", seconds }).catch(error => {
      log.warn(`结束登录实时活动失败：${String(error)}`)
      return false
    })
  }
  if (keeperOwner !== owner) return
  await BackgroundKeeper.stopKeepAlive().catch(error => {
    log.warn(`停止后台保活失败：${String(error)}`)
  })
  if (keeperOwner === owner) keeperOwner = null
}

function stopKeepAlive(owner: LoginAttempt): Promise<void> {
  closeResources(owner)
  return enqueueResource(() => endResources(owner))
}

function clearPollTimer(owner: LoginAttempt): void {
  if (owner.pollTimer !== null) clearTimeout(owner.pollTimer)
  owner.pollTimer = null
  const wake = owner.wakePoll
  owner.wakePoll = null
  wake?.()
}

function closeChannelResources(owner: LoginAttempt): void {
  const cleanup = owner.cleanupChannel
  owner.cleanupChannel = null
  if (cleanup) {
    try { cleanup() } catch (_) {}
  }
}

function cancelAttempt(owner: LoginAttempt): void {
  owner.cancelled = true
  clearPollTimer(owner)
  closeChannelResources(owner)
  void stopKeepAlive(owner)
}

function waitForPoll(owner: LoginAttempt, ms = POLL_MS): Promise<void> {
  return new Promise(resolve => {
    owner.wakePoll = resolve
    owner.pollTimer = setTimeout(() => {
      owner.pollTimer = null
      owner.wakePoll = null
      resolve()
    }, ms)
  })
}

function startKeepAlive(owner: LoginAttempt, isCurrent: () => boolean): Promise<void> {
  const canStart = () => isCurrent() && !owner.resourcesClosed
  return enqueueResource(async () => {
    if (!canStart()) return
    if (keeperOwner && keeperOwner !== owner) {
      await endResources(keeperOwner)
      if (!canStart()) return
    }
    keeperOwner = owner
    try {
      const kept = await BackgroundKeeper.keepAlive()
      if (!canStart()) {
        await endResources(owner)
        return
      }
      log.info(`后台保活：${kept ? "已开启" : "不可用"}`)
      const activity = LoginLiveActivity()
      owner.activity = activity
      const ok = await activity.start({ text: "等待扫码登录", seconds: 0 })
      if (!canStart()) {
        await endResources(owner)
        return
      }
      if (!ok) {
        log.warn("灵动岛实时活动启动失败")
        await endResources(owner)
        return
      }
      const activityId = activity.activityId
      const ownsActivity = () => canStart() && owner.activity === activity && activity.activityId === activityId
      owner.listener = state => {
        if (ownsActivity() && (state === "dismissed" || state === "ended")) {
          void stopKeepAlive(owner)
        }
      }
      activity.addUpdateListener(owner.listener)
      if (!ownsActivity()) return
      owner.ticker = setInterval(() => {
        if (!ownsActivity() || owner.updating) return
        owner.updating = true
        void enqueueResource(async () => {
          try {
            if (!ownsActivity()) return
            const seconds = Math.floor((Date.now() - owner.startedAt) / 1000)
            await activity.update({ text: "等待扫码登录", seconds })
          } catch (error) {
            if (ownsActivity()) log.warn(`更新登录实时活动失败：${String(error)}`)
          } finally {
            owner.updating = false
          }
        })
      }, ACTIVITY_TICK_MS)
      log.info("灵动岛实时活动已启动")
    } catch (error) {
      log.warn(`启动登录保活失败：${String(error)}`)
      await endResources(owner)
    }
  })
}

export function LoginView({ onDone, showClose = true, onAttemptStateChanged }: {
  onDone: (result: LoginResultInfo) => void
  showClose?: boolean
  onAttemptStateChanged?: (running: boolean) => void
}) {
  const dismiss = Navigation.useDismiss()

  const [channel, setChannel] = useState<LoginChannel>(() => loadPreferredChannel())
  const [qrImage, setQrImage] = useState<UIImage | null>(null)
  const [message, setMessage] = useState("正在获取二维码…")
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [attempt, setAttempt] = useState(0)

  const ownerRef = useRef<LoginAttempt | null>(null)
  const busyRef = useRef(false)
  const doneCallbackRef = useRef(onDone)
  doneCallbackRef.current = onDone
  const attemptCallbackRef = useRef(onAttemptStateChanged)
  attemptCallbackRef.current = onAttemptStateChanged

  const currentChannelSpec = CHANNEL_OPTIONS.find(item => item.key === channel) ?? CHANNEL_OPTIONS[0]

  function reportAttempt(running: boolean): void {
    try { attemptCallbackRef.current?.(running) } catch (error) {
      log.warn(`登录事务状态通知失败：${String(error)}`)
    }
  }

  async function finish(owner: LoginAttempt, jar: CookieJar, code: string | null): Promise<void> {
    const isCurrent = () => ownerRef.current === owner && !owner.cancelled && jar.isCurrentSession()
    if (!isCurrent() || owner.done || owner.finishing) return
    owner.finishing = true
    setMessage("正在完成登录…")

    if (!jar.has("qm_keyst") && !jar.has("qqmusic_key")) {
      if (code) {
        log.info("用授权码换音乐密钥")
        await exchangeMusicKey(code, jar).catch(error => {
          log.warn(`换票失败：${String(error)}`)
          return false
        })
        if (!isCurrent()) return
      } else {
        log.warn("既没有音乐密钥也没有授权码")
      }
    }

    const valid = await verifyLogin(jar).catch(error => {
      log.warn(`verifyLogin 抛错：${String(error)}`)
      return false
    })
    if (!isCurrent()) return
    log.event("info", "login.verified", { authenticated: valid, channel })
    const renewFields = [
      ["refresh_key", jar.get("refresh_key")],
      ["psrf_qqaccess_token", jar.get("psrf_qqaccess_token")],
      ["psrf_qqrefresh_token", jar.get("psrf_qqrefresh_token")],
      ["psrf_qqopenid", jar.get("psrf_qqopenid")],
      ["psrf_qqunionid", jar.get("psrf_qqunionid")],
    ] as const
    log.event("info", "login.renewal_fields", {
      channel,
      availableFields: renewFields.filter(([, value]) => !!value).map(([name]) => name),
    })
    if (!valid) {
      owner.finishing = false
      setFailed(true)
      setMessage("已扫码但登录态未生效，请点「重新登录」再试")
      return
    }

    resetRenewBackoff()
    closeChannelResources(owner)
    await stopKeepAlive(owner)
    if (!isCurrent() || owner.done) return
    owner.done = true
    void Haptics.transient(0.7, 0.5).catch(() => {})
    doneCallbackRef.current({ ok: true, nickname: jar.nickname() || undefined, uin: jar.uin() })
  }

  async function runAppQrFlow(owner: LoginAttempt, jar: CookieJar, isCurrent: () => boolean): Promise<void> {
    setMessage("正在建立通用扫码通道…")
    let appSession: AppQrSession | null = null

    await new Promise<void>((resolve) => {
      let settled = false
      const settle = () => {
        if (settled) return
        settled = true
        resolve()
      }

      const timeoutTimer = setTimeout(() => {
        if (!isCurrent() || owner.done) {
          settle()
          return
        }
        closeChannelResources(owner)
        setFailed(true)
        setMessage("等待扫码超时，请点「重新登录」")
        settle()
      }, LOGIN_TIMEOUT_MS)

      const finishFlow = () => {
        clearTimeout(timeoutTimer)
        settle()
      }

      void startAppQrSession(event => {
        if (!isCurrent() || owner.done || owner.finishing) return
        if (event.type === "scanned") {
          setMessage("已扫描，请在手机上确认登录")
        } else if (event.type === "canceled") {
          closeChannelResources(owner)
          setFailed(true)
          setMessage("已在手机上取消登录，请点「重新登录」")
          finishFlow()
        } else if (event.type === "timeout") {
          closeChannelResources(owner)
          setFailed(true)
          setMessage("二维码已过期，请点「重新登录」刷新")
          finishFlow()
        } else if (event.type === "failed") {
          closeChannelResources(owner)
          setFailed(true)
          setMessage(event.reason || "扫码登录失败，请切换通道或重试")
          finishFlow()
        } else if (event.type === "closed") {
          if (!owner.finishing && !owner.done) {
            setFailed(true)
            setMessage("扫码通道已断开，请点「重新登录」或切换微信扫码")
            finishFlow()
          }
        } else if (event.type === "cookies") {
          const currentSession = appSession
          closeChannelResources(owner)
          if (!currentSession) {
            setFailed(true)
            setMessage("扫码会话状态异常，请点「重新登录」")
            finishFlow()
            return
          }
          setMessage("已确认，正在换取长效凭据…")
          void completeAppQrLogin(currentSession, event.tempUin, event.tempKey, jar).then(async exchanged => {
            if (!isCurrent()) {
              finishFlow()
              return
            }
            if (!exchanged.ok) {
              setFailed(true)
              setMessage(exchanged.reason)
              finishFlow()
              return
            }
            await finish(owner, jar, null)
            finishFlow()
          }).catch(error => {
            if (isCurrent()) {
              log.warn(`通用扫码换票异常：${String(error)}`)
              setFailed(true)
              setMessage("换取正式凭据失败，请点「重新登录」")
            }
            finishFlow()
          })
        }
      }).then(session => {
        if (!isCurrent()) {
          session.close()
          finishFlow()
          return
        }
        appSession = session
        owner.cleanupChannel = () => {
          session.close()
          finishFlow()
        }
        const image = UIImage.fromBase64String(session.imageBase64)
        busyRef.current = false
        setBusy(false)
        if (!image) {
          session.close()
          setFailed(true)
          setMessage("二维码图片解码失败，请点「重新登录」")
          finishFlow()
          return
        }
        setQrImage(image)
        setMessage(currentChannelSpec.scanTip)
      }).catch(error => {
        if (!isCurrent()) {
          finishFlow()
          return
        }
        busyRef.current = false
        setBusy(false)
        log.warn(`通用扫码初始化失败：${String(error)}`)
        setFailed(true)
        setMessage("通用扫码通道建立失败，可点「重新登录」或切换「微信扫码」")
        finishFlow()
      })
    })
  }

  async function runWxQrFlow(owner: LoginAttempt, jar: CookieJar, isCurrent: () => boolean): Promise<void> {
    const loadWxQr = async (): Promise<{ session: WxQrSession; image: UIImage } | null> => {
      const session = await fetchWxQrCode()
      if (!session) return null
      const image = UIImage.fromBase64String(session.imageBase64)
      if (!image) return null
      return { session, image }
    }

    const first = await loadWxQr()
    if (!isCurrent()) return
    busyRef.current = false
    setBusy(false)
    if (!first) {
      setFailed(true)
      setMessage("获取微信二维码失败，请点「重新登录」")
      return
    }
    let session = first.session
    let lastErrCode: number | undefined
    setQrImage(first.image)
    setMessage(currentChannelSpec.scanTip)

    while (isCurrent() && !owner.done) {
      if (Date.now() - owner.startedAt > LOGIN_TIMEOUT_MS) {
        setFailed(true)
        setMessage("等待超时，请点「重新登录」")
        return
      }
      if (isWxQrStale(session)) {
        const fresh = await loadWxQr()
        if (!isCurrent()) return
        if (fresh) {
          session = fresh.session
          lastErrCode = undefined
          setQrImage(fresh.image)
          setMessage("微信二维码已更新，请扫描当前这张")
        }
      }

      const result = await pollWxQrStatus(session.uuid, lastErrCode)
      if (!isCurrent()) return
      if (result.status === "scanned") {
        lastErrCode = 404
        setMessage("已扫描，请在微信上确认登录")
      } else if (result.status === "refused") {
        setFailed(true)
        setMessage("已在微信上取消登录，请点「重新登录」")
        return
      } else if (result.status === "expired") {
        const fresh = await loadWxQr()
        if (!isCurrent()) return
        if (!fresh) {
          setFailed(true)
          setMessage("更新微信二维码失败，请点「重新登录」")
          return
        }
        session = fresh.session
        lastErrCode = undefined
        setQrImage(fresh.image)
        setMessage("二维码已更新，请扫描当前这张")
      } else if (result.status === "confirmed") {
        setMessage("已确认，正在换取音乐凭据…")
        const exchanged = await exchangeWxMusicKey(result.code, jar)
        if (!isCurrent()) return
        if (!exchanged.ok) {
          setFailed(true)
          setMessage(exchanged.reason)
          return
        }
        await finish(owner, jar, null)
        return
      } else if (result.status === "unknown") {
        await waitForPoll(owner, 1500)
      }
    }
  }

  async function runQqWebQrFlow(owner: LoginAttempt, jar: CookieJar, isCurrent: () => boolean): Promise<void> {
    const refreshQr = async (): Promise<{ session: QrSession; image: UIImage } | null> => {
      const session = await fetchQrCode(jar)
      if (!session) return null
      const image = UIImage.fromBase64String(session.imageBase64)
      if (!image) {
        log.warn("二维码 base64 无法转成 UIImage")
        return null
      }
      return { session, image }
    }

    const first = await refreshQr()
    if (!isCurrent()) return
    busyRef.current = false
    setBusy(false)
    if (!first) {
      setFailed(true)
      setMessage("获取二维码失败，请点「重新登录」")
      return
    }
    let session = first.session
    let lastQrStatus = ""
    setQrImage(first.image)
    setMessage(currentChannelSpec.scanTip)

    while (isCurrent() && !owner.done) {
      if (Date.now() - owner.startedAt > LOGIN_TIMEOUT_MS) {
        log.event("warn", "login.timeout", { elapsedMs: Date.now() - owner.startedAt })
        setFailed(true)
        setMessage("等待超时，请点「重新登录」")
        return
      }

      if (isQrStale(session)) {
        log.info("二维码接近寿命上限，自动换新")
        const fresh = await refreshQr()
        if (!isCurrent()) return
        if (fresh) {
          session = fresh.session
          setQrImage(fresh.image)
          setMessage("二维码已更新，请扫描当前这张")
        }
      }

      const result = await pollQrStatus(jar, session.qrsig)
      if (!isCurrent()) return
      if (result.status !== lastQrStatus) {
        log.event("info", "login.qr_status", { status: result.status, elapsedMs: Date.now() - owner.startedAt })
        lastQrStatus = result.status
      }
      if (result.status === "scanned") {
        setMessage("已扫描，请在手机上确认登录")
      } else if (result.status === "refused") {
        setFailed(true)
        setMessage("已在手机上取消登录，请点「重新登录」")
        return
      } else if (result.status === "expired") {
        log.info("服务端判定二维码过期，换新码")
        const fresh = await refreshQr()
        if (!isCurrent()) return
        if (!fresh) {
          setFailed(true)
          setMessage("更新二维码失败，请点「重新登录」")
          return
        }
        session = fresh.session
        setQrImage(fresh.image)
        setMessage("二维码已更新，请扫描当前这张")
      } else if (result.status === "confirmed") {
        setMessage("已确认，正在建立会话…")
        const { ok, code } = await completeSession(jar, result.redirectUrl)
        if (!isCurrent()) return
        if (!ok && !code) {
          setFailed(true)
          setMessage("建立会话失败，请点「重新登录」再试")
          return
        }
        jar.set("qm_login_channel", "web_qr", ".qq.com")
        jar.save()
        await finish(owner, jar, code)
        return
      }
      await waitForPoll(owner)
      if (!isCurrent()) return
    }
  }

  useEffect(() => {
    const owner: LoginAttempt = {
      cancelled: false,
      finishing: false,
      done: false,
      resourcesClosed: false,
      startedAt: Date.now(),
      activity: null,
      listener: null,
      ticker: null,
      pollTimer: null,
      wakePoll: null,
      cleanupChannel: null,
      updating: false,
    }
    ownerRef.current = owner
    reportAttempt(true)
    let jar: CookieJar | null = null
    const isCurrent = () => ownerRef.current === owner && !owner.cancelled && (!jar || jar.isCurrentSession())
    setFailed(false)
    setMessage("正在获取二维码…")
    setQrImage(null)
    void startKeepAlive(owner, isCurrent)

    const run = async () => {
      try {
        jar = CookieJar.load()
        jar.clear()
        clearLikedCache()
        clearDislikeCache()
        clearPlaylistFavCache()

        if (channel === "app") {
          await runAppQrFlow(owner, jar, isCurrent)
        } else if (channel === "wx") {
          await runWxQrFlow(owner, jar, isCurrent)
        } else {
          await runQqWebQrFlow(owner, jar, isCurrent)
        }
      } catch (error) {
        if (!isCurrent()) return
        log.warn(`登录流程异常：${String(error)}`)
        setFailed(true)
        setMessage("登录过程出错，请点「重新登录」再试")
      } finally {
        clearPollTimer(owner)
        closeChannelResources(owner)
        if (ownerRef.current === owner && !owner.cancelled) reportAttempt(false)
        await stopKeepAlive(owner)
        if (ownerRef.current === owner && !owner.cancelled) {
          busyRef.current = false
          setBusy(false)
          if (jar && !jar.isCurrentSession()) {
            setFailed(true)
            setMessage("登录会话已变更，请在原脚本中重新登录")
          }
        }
      }
    }
    void run()
    return () => {
      cancelAttempt(owner)
      if (ownerRef.current === owner) {
        ownerRef.current = null
        reportAttempt(false)
      }
    }
  }, [attempt, channel])

  function selectChannel(next: LoginChannel): void {
    if (next === channel) return
    void Haptics.transient(0.3, 0.3).catch(() => {})
    if (ownerRef.current) cancelAttempt(ownerRef.current)
    savePreferredChannel(next)
    busyRef.current = true
    setBusy(true)
    setChannel(next)
  }

  function retry(): void {
    if (busyRef.current) return
    if (ownerRef.current) cancelAttempt(ownerRef.current)
    busyRef.current = true
    reportAttempt(true)
    setBusy(true)
    setMessage("正在重新获取二维码…")
    setAttempt(v => v + 1)
  }

  function close(): void {
    if (!showClose) return
    if (ownerRef.current) cancelAttempt(ownerRef.current)
    ownerRef.current = null
    dismiss()
  }

  const activePillBg: Color = "systemGreen"
  const inactivePillBg: Color = "secondarySystemBackground"
  const activePillText: Color = "white"
  const inactivePillText: Color = "label"

  return (
    <NavigationStack>
      <VStack
        spacing={0}
        {...(showClose ? {
          toolbar: { cancellationAction: <Button title="关闭" systemImage="xmark" action={close} /> },
        } : {})}
        modifiers={modifiers()
          .frame({ maxWidth: "infinity", maxHeight: "infinity" })
          .background("systemBackground")}
      >
        <HStack spacing={8} modifiers={modifiers().padding({ horizontal: 20, vertical: 10 })}>
          <AppIcon size={28} />
          {!failed ? (
            <ProgressView progressViewStyle="circular" modifiers={modifiers().controlSize("small")} />
          ) : (
            <Image systemName="exclamationmark.triangle.fill" foregroundStyle="systemOrange" />
          )}
          <Text
            font="footnote"
            foregroundStyle={failed ? "systemOrange" : "secondaryLabel"}
            lineLimit={3}
            modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
          >
            {message}
          </Text>
        </HStack>

        <HStack spacing={8} modifiers={modifiers().padding({ horizontal: 20, vertical: 6 })}>
          {CHANNEL_OPTIONS.map(option => {
            const selected = option.key === channel
            return (
              <Button
                key={option.key}
                action={() => selectChannel(option.key)}
                modifiers={modifiers().buttonStyle("plain")}
              >
                <Text
                  font="caption"
                  bold={selected}
                  foregroundStyle={selected ? activePillText : inactivePillText}
                  modifiers={modifiers()
                    .padding({ horizontal: 12, vertical: 7 })
                    .background(selected ? activePillBg : inactivePillBg)
                    .clipShape("capsule")}
                >
                  {option.label}
                </Text>
              </Button>
            )
          })}
        </HStack>

        <Spacer />

        {qrImage ? (
          <VStack spacing={14} modifiers={modifiers().padding({ horizontal: 24 })}>
            <Image
              image={qrImage}
              resizable={true}
              interpolation="none"
              modifiers={modifiers()
                .scaleToFit(true)
                .frame({ width: 220, height: 220 })
                .background("white")
                .clipShape({ type: "rect", cornerRadius: 12 })}
            />
            <Text font="caption" foregroundStyle="tertiaryLabel" multilineTextAlignment="center">
              {currentChannelSpec.hint}
            </Text>
          </VStack>
        ) : (
          <VStack spacing={12}>
            <ProgressView progressViewStyle="circular" />
            <Text font="caption" foregroundStyle="tertiaryLabel">
              正在获取二维码…
            </Text>
          </VStack>
        )}

        <Spacer />

        <HStack spacing={10} modifiers={modifiers().padding({ horizontal: 20, vertical: 16 })}>
          <Button
            title={busy ? "正在刷新…" : "重新登录"}
            systemImage="arrow.clockwise"
            action={retry}
            modifiers={modifiers().buttonStyle("bordered").opacity(busy ? 0.5 : 1)}
          />
          <Button title="调试诊断" systemImage="ladybug" action={() => { void presentDiagnostics(presentDiagnosticConsole) }} />
        </HStack>
      </VStack>
    </NavigationStack>
  )
}
