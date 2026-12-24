import {
  Button,
  Circle,
  EnvironmentValuesReader,
  Gauge,
  HStack,
  Image,
  ProgressView,
  Spacer,
  Text,
  VStack,
  gradient,
  modifiers,
  useEffect,
  useRef,
  useState,
} from "scripting"
import type { Color } from "scripting"
import { verifyLogin } from "../../core/api"
import {
  ensureFreshSession,
  getLastRenewResult,
  hasRenewalCredentials,
  isMusicKeyExpired,
  musickeyDaysLeft,
} from "../../core/ck-renew"
import { CookieJar } from "../../core/cookie"
import { createLogger } from "../../core/logger"
import { Avatar } from "../Avatar"
import { getRequestFailureMessage } from "../request-feedback"
import { ACCENT } from "../ui"
import { useViewVisible } from "../ViewActivity"
import { HairlineDivider } from "./SettingsPrimitives"
import { describeTokenHealth, maskUin, toneColor } from "./settings-helpers"
import { SETTINGS_CARD_BORDER, SETTINGS_CARD_RADIUS, getSettingsContentWidth } from "./settings-layout"

const log = createLogger("settings")
const SESSION_CHECK_RETRY_MESSAGE = "暂时无法校验，请检查网络后重试。"

function readTokenHealth(jar: CookieJar = CookieJar.load()) {
  const lastRenew = getLastRenewResult(jar.sessionToken)
  const renewFailed = Boolean(lastRenew && !lastRenew.ok && lastRenew.needRelogin)
  return describeTokenHealth({
    daysLeft: musickeyDaysLeft(jar),
    isExpired: isMusicKeyExpired(jar),
    canAutoRenew: hasRenewalCredentials(jar),
    renewFailed,
    renewErrorReason: renewFailed ? lastRenew?.reason ?? "" : "",
  })
}

function heroMeshBackground(isDark: boolean) {
  if (isDark) {
    return gradient("mesh", {
      width: 3,
      height: 3,
      points: [
        [0, 0], [0.52, 0], [1, 0],
        [0, 0.5], [0.58, 0.45], [1, 0.52],
        [0, 1], [0.48, 1], [1, 1],
      ],
      colors: [
        "#1A1722", "#31141E", "#171923",
        "#21151E", "#4D1726", "#1A202D",
        "#121318", "#27141D", "#14151B",
      ],
      smoothsColors: true,
    })
  }
  return gradient("mesh", {
    width: 3,
    height: 3,
    points: [
      [0, 0], [0.52, 0], [1, 0],
      [0, 0.48], [0.58, 0.44], [1, 0.52],
      [0, 1], [0.48, 1], [1, 1],
    ],
    colors: [
      "#FFFFFF", "#FDECEF", "#F4F6FB",
      "#FDF3F4", "#FAD9DE", "#EEF1F8",
      "#F9F9FC", "#FCEAEF", "#F2F4F9",
    ],
    smoothsColors: true,
  })
}

export function SettingsHeroCard({
  nickname,
  uin,
}: {
  nickname: string
  uin: string
}) {
  const visible = useViewVisible()
  const [revealUin, setRevealUin] = useState(false)
  const [liveNickname, setLiveNickname] = useState(() => {
    const jar = CookieJar.load()
    return jar.uin() === uin ? (jar.nickname() || nickname) : nickname
  })
  const [health, setHealth] = useState(() => readTokenHealth())
  const [verifying, setVerifying] = useState(false)
  const [renewing, setRenewing] = useState(false)
  const [verifyFeedback, setVerifyFeedback] = useState<{ ok: boolean; text: string } | null>(null)
  const mountedRef = useRef(true)
  const verifyBusyRef = useRef(false)
  const renewBusyRef = useRef(false)

  useEffect(() => {
    mountedRef.current = true
    return () => {
      mountedRef.current = false
    }
  }, [])

  useEffect(() => {
    if (!visible) return
    const jar = CookieJar.load()
    setHealth(readTokenHealth(jar))
    const resolvedNickname = jar.uin() === uin ? (jar.nickname() || nickname) : nickname
    setLiveNickname(prev => (prev === resolvedNickname ? prev : resolvedNickname))
  }, [visible, uin, nickname])

  const feedback = verifyFeedback
  const effectiveNickname = liveNickname || nickname
  const displayUin = revealUin ? (uin || "未知") : maskUin(uin)
  const contentWidth = getSettingsContentWidth()
  const innerWidth = Math.max(120, contentWidth - SETTINGS_CARD_BORDER * 2)

  async function checkSession() {
    if (verifyBusyRef.current || renewBusyRef.current) return
    const jar = CookieJar.load()
    const currentHealth = readTokenHealth(jar)
    setHealth(currentHealth)
    setVerifyFeedback(null)
    if (currentHealth.status === "expired") return

    verifyBusyRef.current = true
    setVerifying(true)
    void Haptics.transient(0.35, 0.35).catch(() => {})
    try {
      const ok = await verifyLogin(jar)
      if (!mountedRef.current || !jar.isCurrentSession()) return
      const checkedHealth = readTokenHealth(jar)
      setHealth(checkedHealth)
      if (checkedHealth.status === "expired") return
      setVerifyFeedback({
        ok,
        text: ok ? "官方接口连通正常，当前会话有效" : SESSION_CHECK_RETRY_MESSAGE,
      })
      void Haptics.transient(ok ? 0.6 : 0.9, ok ? 0.5 : 0.8).catch(() => {})
    } catch (error) {
      log.event("warn", "settings.session_check_failed", { error })
      if (!mountedRef.current || !jar.isCurrentSession()) return
      setVerifyFeedback({ ok: false, text: getRequestFailureMessage(error, SESSION_CHECK_RETRY_MESSAGE) })
    } finally {
      verifyBusyRef.current = false
      if (mountedRef.current) setVerifying(false)
    }
  }

  async function triggerRenew() {
    if (renewBusyRef.current || verifyBusyRef.current) return
    const jar = CookieJar.load()
    renewBusyRef.current = true
    setRenewing(true)
    setVerifyFeedback(null)
    void Haptics.transient(0.35, 0.35).catch(() => {})
    try {
      const result = await ensureFreshSession(jar, { force: true })
      if (!mountedRef.current) return
      const freshJar = CookieJar.load()
      setHealth(readTokenHealth(freshJar))
      if (freshJar.uin() === uin) {
        const freshNickname = freshJar.nickname()
        if (freshNickname) setLiveNickname(prev => (prev === freshNickname ? prev : freshNickname))
      }
      setVerifyFeedback({ ok: result.ok, text: result.reason })
      void Haptics.transient(result.ok ? 0.6 : 0.9, result.ok ? 0.5 : 0.8).catch(() => {})
    } catch (error) {
      log.event("warn", "settings.manual_renew_failed", { error })
      if (!mountedRef.current) return
      setVerifyFeedback({ ok: false, text: getRequestFailureMessage(error, "续期失败，请稍后重试。") })
    } finally {
      renewBusyRef.current = false
      if (mountedRef.current) setRenewing(false)
    }
  }

  return (
    <EnvironmentValuesReader keys={["colorScheme"]}>
      {env => {
        const isDark = env.colorScheme === "dark"
        const outerBorder: Color = isDark ? "rgba(255, 255, 255, 0.14)" : "rgba(255, 59, 48, 0.14)"
        const primaryText: Color = isDark ? "white" : "label"
        const secondaryText: Color = isDark ? "rgba(255, 255, 255, 0.72)" : "secondaryLabel"
        const pillBg: Color = isDark ? "rgba(255, 255, 255, 0.12)" : "rgba(0, 0, 0, 0.05)"
        const avatarRing: Color = isDark ? "rgba(255, 255, 255, 0.22)" : "rgba(255, 59, 48, 0.20)"
        const healthTint = toneColor(health.tone)

        return (
          <VStack
            alignment="center"
            spacing={0}
            modifiers={modifiers()
              .padding(SETTINGS_CARD_BORDER)
              .background(outerBorder)
              .clipShape({ type: "rect", cornerRadius: SETTINGS_CARD_RADIUS, style: "continuous" })
              .shadow({
                color: isDark ? "rgba(0, 0, 0, 0.35)" : "rgba(255, 59, 48, 0.08)",
                radius: 16,
                x: 0,
                y: 8,
              })}
          >
            <VStack
              alignment="leading"
              spacing={14}
              modifiers={modifiers()
                .padding(16)
                .frame({ width: innerWidth, alignment: "leading" })
                .background(heroMeshBackground(isDark))
                .clipShape({
                  type: "rect",
                  cornerRadius: SETTINGS_CARD_RADIUS - SETTINGS_CARD_BORDER,
                  style: "continuous",
                })}
            >
              <HStack spacing={14} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
                <HStack
                  modifiers={modifiers()
                    .frame({ width: 62, height: 62 })
                    .background(<Circle modifiers={modifiers().foregroundStyle(avatarRing)} />)
                    .clipShape("circle")}
                >
                  <Avatar uin={uin} nickname={effectiveNickname} size={58} />
                </HStack>

                <VStack
                  alignment="leading"
                  spacing={6}
                  modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
                >
                  <Text font="title3" bold foregroundStyle={primaryText} lineLimit={1}>
                    {effectiveNickname || "QQ音乐用户"}
                  </Text>

                  <Button
                    action={() => {
                      void Haptics.transient(0.25, 0.3).catch(() => {})
                      setRevealUin(v => !v)
                    }}
                    modifiers={modifiers().buttonStyle("plain")}
                  >
                    <HStack
                      spacing={5}
                      modifiers={modifiers()
                        .padding({ horizontal: 8, vertical: 4 })
                        .background(pillBg)
                        .clipShape("capsule")
                        .contentShape("capsule")}
                    >
                      <Image
                        systemName={revealUin ? "eye.fill" : "lock.shield.fill"}
                        font="caption2"
                        foregroundStyle={secondaryText}
                      />
                      <Text font="caption2" monospacedDigit foregroundStyle={secondaryText} lineLimit={1}>
                        {`账号 ${displayUin}`}
                      </Text>
                    </HStack>
                  </Button>
                </VStack>

                <VStack spacing={4} modifiers={modifiers().frame({ width: 58 })}>
                  <Gauge
                    value={health.daysClamped}
                    min={0}
                    max={3}
                    gaugeStyle="accessoryCircularCapacity"
                    label={
                      <Text font="caption2" foregroundStyle={secondaryText}>
                        密钥
                      </Text>
                    }
                    currentValueLabel={
                      <Text font="caption2" bold monospacedDigit foregroundStyle={primaryText}>
                        {health.shortLabel}
                      </Text>
                    }
                    modifiers={modifiers().tint(healthTint)}
                  />
                  <Text font="caption2" foregroundStyle={secondaryText} lineLimit={1}>
                    {health.label}
                  </Text>
                </VStack>
              </HStack>

              <HairlineDivider leading={0} />

              <HStack spacing={8} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
                <Image
                  systemName={
                    feedback
                      ? feedback.ok
                        ? "checkmark.seal.fill"
                        : "exclamationmark.triangle.fill"
                      : "key.fill"
                  }
                  font="caption"
                  foregroundStyle={
                    feedback
                      ? feedback.ok
                        ? "systemGreen"
                        : ACCENT
                      : healthTint
                  }
                />
                <Text
                  font="caption"
                  foregroundStyle={feedback ? (feedback.ok ? "systemGreen" : ACCENT) : secondaryText}
                  lineLimit={2}
                >
                  {feedback?.text ?? health.detail}
                </Text>
                <Spacer />
                <HStack spacing={6}>
                  <Button
                    action={() => {
                      void triggerRenew()
                    }}
                    modifiers={modifiers()
                      .buttonStyle("plain")
                      .opacity(renewing ? 0.6 : 1)}
                  >
                    <HStack
                      spacing={4}
                      modifiers={modifiers()
                        .padding({ horizontal: 9, vertical: 6 })
                        .background(pillBg)
                        .clipShape("capsule")
                        .contentShape("capsule")}
                    >
                      {renewing ? (
                        <ProgressView progressViewStyle="circular" modifiers={modifiers().controlSize("mini")} />
                      ) : (
                        <Image systemName="arrow.triangle.2.circlepath" font="caption2" foregroundStyle={primaryText} />
                      )}
                      <Text font="caption2" bold foregroundStyle={primaryText} lineLimit={1}>
                        {renewing ? "续期中" : "续期"}
                      </Text>
                    </HStack>
                  </Button>

                  {health.status !== "expired" ? (
                    <Button
                      action={() => {
                        void checkSession()
                      }}
                      modifiers={modifiers()
                        .buttonStyle("plain")
                        .opacity(verifying ? 0.6 : 1)}
                    >
                      <HStack
                        spacing={4}
                        modifiers={modifiers()
                          .padding({ horizontal: 9, vertical: 6 })
                          .background(pillBg)
                          .clipShape("capsule")
                          .contentShape("capsule")}
                      >
                        {verifying ? (
                          <ProgressView progressViewStyle="circular" modifiers={modifiers().controlSize("mini")} />
                        ) : (
                          <Image systemName="checkmark.icloud" font="caption2" foregroundStyle={primaryText} />
                        )}
                        <Text font="caption2" bold foregroundStyle={primaryText} lineLimit={1}>
                          {verifying ? "校验中" : "校验"}
                        </Text>
                      </HStack>
                    </Button>
                  ) : null}
                </HStack>
              </HStack>
            </VStack>
          </VStack>
        )
      }}
    </EnvironmentValuesReader>
  )
}
