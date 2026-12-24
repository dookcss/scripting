import {
  Button,
  HStack,
  Image,
  Menu,
  Script,
  ScrollView,
  Spacer,
  Text,
  TextField,
  VStack,
  useObservable,
  useEffect,
  useState,
} from "scripting"
import type { Color } from "scripting"
import { settings, MusicQuality } from "../../../core/config/settings"
import { log, setDebugLogEnabled } from "../../../core/logging/logger"
import { Session } from "../../../domain/account/session"
import { CheckinStatus } from "../../../domain/account/checkin"
import { player } from "../../../features/player/player"
import { formatByteSize, storageService } from "../../../features/settings/storage_service"
import { downloadService } from "../../../features/download/download_service"
import { CandidateAccount } from "../../../features/account/session_manager"
import { CheckinCard } from "../../components/checkin_card"
import { screenNavigation } from "../../components/screen_navigation"
import { ACCENT, withAlpha } from "../../theme/theme"

const PAD = 20
const CARD_RADIUS = 16

const QUALITY_OPTIONS: { value: MusicQuality; label: string; desc: string }[] = [
  { value: "128", label: "标准品质", desc: "128 kbps" },
  { value: "320", label: "HQ 高品质", desc: "320 kbps" },
  { value: "high", label: "超高品质", desc: "High" },
  { value: "flac", label: "SQ 无损", desc: "FLAC" },
]

export type SettingViewProps = {
  session: Session | null
  vipText: string
  accounts: Session[]
  phone: ReturnType<typeof useObservable<string>>
  code: ReturnType<typeof useObservable<string>>
  msg: string
  countdown: number
  busy: boolean
  candidateAccounts?: CandidateAccount[]

  checkinStatus: CheckinStatus | null

  checkinBusy: boolean
  onSendCode: () => void
  onLogin: () => void
  onSelectAccount?: (userid: string) => void
  onLogout: () => void
  onSwitchAccount: (userid: string) => void
  onRefresh?: () => Promise<void>
  onCheckin: () => void
  onRefreshCheckin: () => void
  onExit?: () => void
}

export function SettingView({
  session,
  vipText,
  accounts,
  phone,
  code,
  msg,
  countdown,
  busy,
  candidateAccounts,
  checkinStatus,
  checkinBusy,
  onSendCode,
  onLogin,
  onSelectAccount,
  onLogout,
  onSwitchAccount,
  onRefresh,
  onCheckin,
  onRefreshCheckin,
  onExit,
}: SettingViewProps) {
  const navProps = screenNavigation("设置", onExit)

  const [cacheSize, setCacheSize] = useState("0 KB")
  const [downloadSize, setDownloadSize] = useState("0 KB")
  const [quotaText, setQuotaText] = useState("")
  const currentQuality = useObservable<string>(settings.getQuality())
  const [mixWithOthers, setMixWithOthersState] = useState(() => settings.getMixWithOthers())
  const [cacheEnabled, setCacheEnabledState] = useState(() => settings.getCacheEnabled())
  const [debugLog, setDebugLogState] = useState(() => settings.getDebugLog())
  const [prewarmEnabled, setPrewarmEnabledState] = useState(() => settings.getPrewarmEnabled())

  const loadSizes = async () => {
    try {
      const [onlineCache, downloaded, quota] = await Promise.all([
        storageService.getOnlineCacheSize(),
        storageService.getDownloadedSize(),
        downloadService.getQuota(),
      ])
      setCacheSize(formatByteSize(onlineCache))
      setDownloadSize(formatByteSize(downloaded))
      setQuotaText(quota ? `本月剩余 ${quota.remain} / ${quota.total} 次` : "")
    } catch (e) {
      log.error("settings", "加载缓存大小/配额失败:", e)
    }
  }

  const handleRefresh = async () => {
    log.info("settings", "设置页面下拉刷新触发")
    await Promise.allSettled([
      loadSizes(),
      onRefresh ? onRefresh() : Promise.resolve(),
      Promise.resolve(onRefreshCheckin()),
    ])
  }

  useEffect(() => {
    void loadSizes()
  }, [session?.userid])

  const handleQualityChange = (q: string) => {
    log.info("settings", "切换音质:", q)
    currentQuality.setValue(q)
    settings.setQuality(q as MusicQuality)
  }

  const handleMixWithOthersChange = (v: boolean) => {
    log.info("settings", "切换与其他应用同时播放:", v)
    setMixWithOthersState(v)
    void player.setMixWithOthers(v)
  }

  const handleCacheEnabledChange = (v: boolean) => {
    log.info("settings", "切换在线缓存:", v)
    setCacheEnabledState(v)
    settings.setCacheEnabled(v)
  }

  const handleDebugLogChange = (v: boolean) => {
    log.info("settings", "切换调试日志:", v)
    setDebugLogState(v)
    settings.setDebugLog(v)
    setDebugLogEnabled(v)
  }

  const handlePrewarmEnabledChange = (v: boolean) => {
    log.info("settings", "切换无缝播放（歌曲预热）:", v)
    setPrewarmEnabledState(v)
    settings.setPrewarmEnabled(v)
  }

  const handleClearCache = async () => {
    const confirm = await Dialog.confirm({
      title: "清除缓存",
      message: "将清除在线试听缓存，不会删除已下载歌曲。",
    })
    if (confirm) {
      const freed = await storageService.clearOnlineCache()
      void Dialog.alert({ title: "清理完成", message: `已释放 ${formatByteSize(freed)}` })
      loadSizes()
    }
  }

  const handleClearDownloads = async () => {
    const confirm = await Dialog.confirm({
      title: "清除本地音乐",
      message: "将删除所有已下载歌曲和封面，无法恢复。",
    })
    if (confirm) {
      const freed = await storageService.clearDownloads()
      void Dialog.alert({ title: "清理完成", message: `已释放 ${formatByteSize(freed)}` })
      loadSizes()
    }
  }

  return (
    <ScrollView
      {...navProps}
      axes="vertical"
      refreshable={handleRefresh}
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
    >
      <VStack
        alignment="leading"
        spacing={16}
        padding={{ horizontal: PAD, top: 20, bottom: 20 }}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
      >

        {session ? (
          <AccountCard
            session={session}
            vipText={vipText}
            accounts={accounts}
            onLogout={onLogout}
            onSwitchAccount={onSwitchAccount}
          />
        ) : (
          <LoginCard
            phone={phone}
            code={code}
            msg={msg}
            countdown={countdown}
            busy={busy}
            candidateAccounts={candidateAccounts}
            onSendCode={onSendCode}
            onLogin={onLogin}
            onSelectAccount={onSelectAccount}
          />
        )}

        <VStack alignment="leading" spacing={10} frame={{ maxWidth: "infinity", alignment: "leading" }}>
          <Text font="subheadline" fontWeight="medium" foregroundStyle="secondaryLabel" padding={{ horizontal: 4 }}>
            会员
          </Text>
          <CheckinCard
            status={session ? checkinStatus : null}
            busy={checkinBusy}
            onCheckin={onCheckin}
            onRefresh={onRefreshCheckin}
          />
        </VStack>

        <Section title="播放设置">
          <Row
            icon="waveform.path"
            iconBg={withAlpha("#9a68ff", 0.12)}
            iconColor="#9a68ff"
            title="试听音质"
            subtitle={QUALITY_OPTIONS.find(q => q.value === currentQuality.value)?.label ?? currentQuality.value}
            trailing={
              <VStack
                padding={{ horizontal: 14, vertical: 6 }}
                background="tertiarySystemFill"
                clipShape={{ type: "rect", cornerRadius: 8 }}
              >
                <Menu
                  label={
                    <Text font="subheadline" foregroundStyle="label">
                      {QUALITY_OPTIONS.find(q => q.value === currentQuality.value)?.label ?? currentQuality.value}
                    </Text>
                  }
                >
                  {QUALITY_OPTIONS.map((q) => (
                    <Button
                      key={q.value}
                      title={`${q.label} (${q.desc})`}
                      action={() => handleQualityChange(q.value)}
                    />
                  ))}
                </Menu>
              </VStack>
            }
          />
          <Divider />
          <Row
            icon="speaker.wave.2.fill"
            iconBg={withAlpha("#66c4eb", 0.12)}
            iconColor={ACCENT}
            title="多应用同时播放"
            subtitle={mixWithOthers ? "已开启" : "已关闭"}
            trailing={
              <GhostButton
                text={mixWithOthers ? "开启" : "关闭"}
                tint={ACCENT}
                filled={mixWithOthers}
                onPress={() => handleMixWithOthersChange(!mixWithOthers)}
              />
            }
          />
          <Divider />
          <Row
            icon="forward.fill"
            iconBg={withAlpha("#66c4eb", 0.12)}
            iconColor={ACCENT}
            title="歌曲预热"
            subtitle={prewarmEnabled ? "已开启（结束前预载下一曲）" : "已关闭（切歌可能有短暂等待）"}
            trailing={
              <GhostButton
                text={prewarmEnabled ? "开启" : "关闭"}
                tint={ACCENT}
                filled={prewarmEnabled}
                onPress={() => handlePrewarmEnabledChange(!prewarmEnabled)}
              />
            }
          />
          <Divider />
          <Row
            icon="ladybug.fill"
            iconBg={withAlpha("#ff9500", 0.12)}
            iconColor="#ff9500"
            title="调试日志"
            subtitle={debugLog ? "已开启（输出 debug 级别日志）" : "已关闭（仅 info/warn/error）"}
            trailing={
              <GhostButton
                text={debugLog ? "开启" : "关闭"}
                tint="#ff9500"
                filled={debugLog}
                onPress={() => handleDebugLogChange(!debugLog)}
              />
            }
          />
        </Section>

        <Section title="存储空间">
          <Row
            icon="arrow.down.circle"
            iconBg={withAlpha("#50e0a0", 0.12)}
            iconColor="#50e0a0"
            title="下载配额"
            subtitle={quotaText || "登录后查看每月下载次数"}
            trailing={
              <HStack spacing={10} alignment="center">
                <Image systemName="square.grid.2x2.fill" font={14} foregroundStyle="tertiaryLabel" />
              </HStack>
            }
          />
          <Divider />
          <Row
            icon="icloud.and.arrow.down.fill"
            iconBg={withAlpha("#66c4eb", 0.12)}
            iconColor={ACCENT}
            title="在线缓存"
            subtitle={cacheEnabled ? "播放过的歌曲自动缓存" : "已关闭，播放不落盘"}
            trailing={
              <GhostButton
                text={cacheEnabled ? "开启" : "关闭"}
                tint={ACCENT}
                filled={cacheEnabled}
                onPress={() => handleCacheEnabledChange(!cacheEnabled)}
              />
            }
          />
          <Divider />
          <Row
            icon="bolt.fill"
            iconBg={withAlpha("#ffbe50", 0.12)}
            iconColor="#ffbe50"
            title="缓存占用"
            subtitle="播放过的歌曲缓存（上限 5GB）"
            trailing={
              <HStack spacing={10} alignment="center">
                <Text font="subheadline" foregroundStyle="secondaryLabel">{cacheSize}</Text>
                <GhostButton text="清理" tint="#ffbe50" onPress={handleClearCache} />
              </HStack>
            }
          />
          <Divider />
          <Row
            icon="arrow.down.circle.fill"
            iconBg={withAlpha("#50e0a0", 0.12)}
            iconColor="#50e0a0"
            title="本地音乐"
            subtitle="已下载歌曲和封面"
            trailing={
              <HStack spacing={10} alignment="center">
                <Text font="subheadline" foregroundStyle="secondaryLabel">{downloadSize}</Text>
                <GhostButton text="清理" tint="#ff6e6e" onPress={handleClearDownloads} />
              </HStack>
            }
          />
        </Section>

        <Section title="关于">
          <Row
            icon="info.circle"
            iconBg={withAlpha("#888888", 0.12)}
            iconColor="secondaryLabel"
            title="版本"
            subtitle="KUW Music"
            trailing={
              <Text font="subheadline" foregroundStyle="tertiaryLabel">{Script.metadata.version}</Text>
            }
          />
        </Section>
      </VStack>
    </ScrollView>
  )
}

function AccountCard({
  session,
  vipText,
  accounts,
  onLogout,
  onSwitchAccount,
}: {
  session: Session
  vipText: string
  accounts: Session[]
  onLogout: () => void
  onSwitchAccount: (userid: string) => void
}) {
  const isVip = vipText.includes("VIP") || vipText.includes("会员")

  return (
    <VStack
      spacing={14}
      padding={{ vertical: 18, horizontal: PAD }}
      background="secondarySystemBackground"
      clipShape={{ type: "rect", cornerRadius: CARD_RADIUS }}
      frame={{ maxWidth: "infinity" }}
    >
      <HStack spacing={14} frame={{ maxWidth: "infinity" }} alignment="center">
        {session.avatarUrl ? (
          <Image
            imageUrl={session.avatarUrl}
            resizable={true}
            scaleToFill={true}
            frame={{ width: 56, height: 56 }}
            clipShape={{ type: "rect", cornerRadius: 28 }}
          />
        ) : (
          <VStack
            frame={{ width: 56, height: 56 }}
            background="tertiarySystemFill"
            clipShape={{ type: "rect", cornerRadius: 28 }}
            alignment="center"
          >
            <Image systemName="person.fill" font={26} foregroundStyle="secondaryLabel" />
          </VStack>
        )}

        <VStack alignment="leading" spacing={4} frame={{ maxWidth: "infinity", alignment: "leading" }}>
          <HStack spacing={8}>
            <Text font="headline" fontWeight="semibold" lineLimit={1}>
              {session.username}
            </Text>
            {isVip && (
              <VStack
                padding={{ horizontal: 8, vertical: 2 }}
                background="#e6c15a"
                clipShape={{ type: "rect", cornerRadius: 6 }}
              >
                <Text font="caption2" fontWeight="bold" foregroundStyle="#5a3d00">VIP</Text>
              </VStack>
            )}
          </HStack>
          <Text font="subheadline" foregroundStyle="secondaryLabel" lineLimit={1}>
            {vipText}
          </Text>
          <Text font="caption" foregroundStyle="tertiaryLabel" lineLimit={1}>
            ID: {session.userid}
          </Text>
        </VStack>

        <VStack spacing={8} alignment="center">

          <Menu
            label={
              <GhostButton text="切换账号" tint={ACCENT} onPress={() => {}} />
            }
          >
            {accounts.length === 0 ? (
              <Button title="暂无其他账号" action={() => {}} />
            ) : (
              accounts.map((a) => {
                const isCurrent = a.userid === session.userid
                return (
                  <Button
                    key={a.userid}
                    title={isCurrent
                      ? `${labelOf(a)}（当前）`
                      : labelOf(a)}
                    action={() => {
                      if (!isCurrent) onSwitchAccount(a.userid)
                    }}
                  />
                )
              })
            )}
          </Menu>
          <GhostButton text="退出" tint="label" onPress={onLogout} />
        </VStack>
      </HStack>

      {!isVip && (
        <VStack
          padding={{ horizontal: 14, vertical: 10 }}
          background={withAlpha("#e6c15a", 0.1)}
          clipShape={{ type: "rect", cornerRadius: 10 }}
          frame={{ maxWidth: "infinity" }}
        >
          <HStack spacing={8}>
            <Image systemName="crown.fill" font={14} foregroundStyle="#e6c15a" />
            <Text font="footnote" foregroundStyle="label">
              开通会员，畅听无损音质
            </Text>
          </HStack>
        </VStack>
      )}
    </VStack>
  )
}

function LoginCard({
  phone,
  code,
  msg,
  countdown,
  busy,
  candidateAccounts,
  onSendCode,
  onLogin,
  onSelectAccount,
}: {
  phone: ReturnType<typeof useObservable<string>>
  code: ReturnType<typeof useObservable<string>>
  msg: string
  countdown: number
  busy: boolean
  candidateAccounts?: CandidateAccount[]
  onSendCode: () => void
  onLogin: () => void
  onSelectAccount?: (userid: string) => void
}) {
  const hasCandidates = candidateAccounts && candidateAccounts.length > 0

  return (
    <VStack
      spacing={18}
      padding={24}
      background="secondarySystemBackground"
      clipShape={{ type: "rect", cornerRadius: CARD_RADIUS }}
      frame={{ maxWidth: "infinity" }}
    >

      <VStack alignment="center" spacing={6} frame={{ maxWidth: "infinity" }}>
        <VStack
          frame={{ width: 64, height: 64 }}
          background={ACCENT}
          clipShape={{ type: "rect", cornerRadius: 32 }}
          alignment="center"
          shadow={{ color: "rgba(102,196,235,0.4)", radius: 14, x: 0, y: 4 }}
        >
          <Image systemName="music.note" font={30} foregroundStyle="white" />
        </VStack>
        <Text font="title2" fontWeight="bold">
          登录酷狗账号
        </Text>
        <Text font="caption" foregroundStyle="secondaryLabel">
          云端歌单同步 · 个性化推荐
        </Text>
      </VStack>

      <VStack spacing={12} frame={{ maxWidth: "infinity" }}>
        <TextField
          title="手机号"
          prompt="输入 11 位手机号"
          value={phone}
          frame={{ maxWidth: "infinity" }}
        />
        <HStack spacing={10}>
          <TextField
            title="验证码"
            prompt="短信验证码"
            value={code}
            frame={{ maxWidth: "infinity" }}
          />
          <VStack alignment="center">
            <Button
              title={countdown > 0 ? `${countdown}s` : "获取验证码"}
              action={() => {
                if (countdown <= 0 && !busy) onSendCode()
              }}
              tint={ACCENT}
              buttonStyle="bordered"
              padding={{ horizontal: 14, vertical: 10 }}
            />
          </VStack>
        </HStack>
      </VStack>

      {hasCandidates && (
        <VStack spacing={10} frame={{ maxWidth: "infinity" }}>
          <HStack spacing={6} alignment="center">
            <Image systemName="person.crop.circle.badge.checkmark" font={14} foregroundStyle={ACCENT} />
            <Text font="subheadline" fontWeight="semibold">
              检测到多个账号，请选择要登录的账号：
            </Text>
          </HStack>
          <VStack spacing={8} frame={{ maxWidth: "infinity" }}>
            {candidateAccounts.map((account) => {
              const displayName =
                account.nickname?.trim() ||
                account.username?.trim() ||
                `账号 ${account.userid}`
              return (
                <Button
                  key={account.userid}
                  action={() => {
                    if (!busy) onSelectAccount?.(String(account.userid))
                  }}
                  buttonStyle="plain"
                  frame={{ maxWidth: "infinity" }}
                >
                  <HStack
                    spacing={12}
                    padding={{ vertical: 10, horizontal: 12 }}
                    background="tertiarySystemBackground"
                    clipShape={{ type: "rect", cornerRadius: 10 }}
                    alignment="center"
                    frame={{ maxWidth: "infinity" }}
                  >
                    {account.pic ? (
                      <Image
                        imageUrl={account.pic}
                        resizable={true}
                        scaleToFill={true}
                        frame={{ width: 40, height: 40 }}
                        clipShape={{ type: "rect", cornerRadius: 20 }}
                      />
                    ) : (
                      <VStack
                        frame={{ width: 40, height: 40 }}
                        background="secondarySystemFill"
                        clipShape={{ type: "rect", cornerRadius: 20 }}
                        alignment="center"
                      >
                        <Image systemName="person.fill" font={18} foregroundStyle="secondaryLabel" />
                      </VStack>
                    )}
                    <VStack alignment="leading" spacing={3} frame={{ maxWidth: "infinity", alignment: "leading" }}>
                      <Text font="subheadline" fontWeight="medium" lineLimit={1}>
                        {displayName}
                      </Text>
                      <Text font="caption2" foregroundStyle="secondaryLabel">
                        ID: {account.userid}
                      </Text>
                    </VStack>
                    <Text font="footnote" foregroundStyle={ACCENT} fontWeight="medium">
                      选择登录
                    </Text>
                    <Image systemName="chevron.right" font={12} foregroundStyle="tertiaryLabel" />
                  </HStack>
                </Button>
              )
            })}
          </VStack>
        </VStack>
      )}

      {msg ? (
        <HStack spacing={5} alignment="center" frame={{ maxWidth: "infinity" }}>
          <Image systemName="exclamationmark.circle.fill" font={12} foregroundStyle="#ff6b6b" />
          <Text font="footnote" foregroundStyle="#ff6b6b">
            {msg}
          </Text>
        </HStack>
      ) : null}

      <Button
        title={busy ? "正在登录..." : hasCandidates ? "重新验证登录" : "立即登录"}
        tint={ACCENT}
        action={() => {
          if (!busy) onLogin()
        }}
        buttonStyle="borderedProminent"
      >
        <HStack frame={{ maxWidth: "infinity" }}>
          <Spacer />
          <Text font="body" fontWeight="semibold" foregroundStyle="white">
            {busy ? "正在登录..." : hasCandidates ? "重新验证登录" : "立即登录"}
          </Text>
          <Spacer />
        </HStack>
      </Button>

      <Text font="caption2" foregroundStyle="tertiaryLabel" frame={{ maxWidth: "infinity", alignment: "center" }}>
        未登录也可正常使用 · 登录后自动同步云歌单
      </Text>
    </VStack>
  )
}

function labelOf(a: Session): string {
  const hasNick = a.username && !/^kgopen\d+$/.test(a.username)
  return hasNick ? `${a.username}（${a.userid}）` : `账号 ${a.userid}`
}

function Section({ title, children }: { title: string; children: JSX.Element | JSX.Element[] }) {
  return (
    <VStack alignment="leading" spacing={10} frame={{ maxWidth: "infinity", alignment: "leading" }}>
      <Text font="subheadline" fontWeight="medium" foregroundStyle="secondaryLabel" padding={{ horizontal: 4 }}>
        {title}
      </Text>
      <VStack
        spacing={0}
        padding={{ vertical: 16, horizontal: PAD }}
        background="secondarySystemBackground"
        clipShape={{ type: "rect", cornerRadius: CARD_RADIUS }}
        frame={{ maxWidth: "infinity" }}
      >
        {children}
      </VStack>
    </VStack>
  )
}

function GhostButton({
  text,
  tint,
  onPress,
  filled,
}: {
  text: string
  tint?: Color
  onPress: () => void
  filled?: boolean
}) {
  return (
    <Button buttonStyle="plain" action={onPress}>
      <HStack
        spacing={4}
        padding={{ horizontal: 14, vertical: 7 }}
        background={filled ? tint : "secondarySystemFill"}
        clipShape={{ type: "rect", cornerRadius: 8 }}
      >
        <Text
          font="subheadline"
          fontWeight="medium"
          lineLimit={1}
          foregroundStyle={filled ? "white" : (tint ?? "label")}
        >
          {text}
        </Text>
      </HStack>
    </Button>
  )
}

function Row({
  icon,
  iconBg,
  iconColor,
  title,
  subtitle,
  trailing,
}: {
  icon: string
  iconBg: Color
  iconColor: Color
  title: string
  subtitle: string
  trailing: JSX.Element
}) {
  return (
    <HStack spacing={12} frame={{ maxWidth: "infinity" }} alignment="center">
      <VStack
        frame={{ width: 36, height: 36 }}
        background={iconBg}
        clipShape={{ type: "rect", cornerRadius: 10 }}
        alignment="center"
      >
        <Image systemName={icon} font={16} foregroundStyle={iconColor} />
      </VStack>

      <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        <Text font="body" lineLimit={1}>{title}</Text>
        <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>{subtitle}</Text>
      </VStack>

      {trailing}
    </HStack>
  )
}

function Divider() {
  return (
    <VStack
      frame={{ maxWidth: "infinity", minHeight: 0.5 }}
      background="separator"
      padding={{ vertical: 10 }}
    />
  )
}
