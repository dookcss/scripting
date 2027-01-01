import { createLogger } from "../core/logger"
import {
  Button,
  Circle,
  HStack,
  Image,
  Navigation,
  ProgressView,
  Script,
  Tab,
  TabView,
  Text,
  VStack,
  modifiers,
  useCallback,
  useEffect,
  useRef,
  useState,
  useObservable,
} from "scripting"
import { CookieJar } from "../core/cookie"
import { ensureFreshSession, hasRenewalCredentials, isMusicKeyExpired, shouldRenew } from "../core/ck-renew"
import { clearDislikeCache, ensureDislikeLoaded } from "../core/dislike"
import { clearLikedCache } from "../core/liked"
import { clearPlaylistFavCache } from "../core/playlist-fav"
import { musicPlayer } from "../core/player-manager"
import { supportsTabBottomAccessory } from "../core/platform"
import { Runtime } from "../core/runtime"
import { LoginView } from "./LoginView"
import { MiniPlayer } from "./MiniPlayer"
import { BrowseView } from "./BrowseView"
import { LibraryView } from "./LibraryView"
import { DarkSearchView } from "./DarkSearchView"
import { SettingsView } from "./SettingsView"
import { HomeLoginPrompt, HomeTabsView } from "./HomeTabsView"
import { AppIcon } from "./AppIcon"
import { LOGIN_EXPIRED_PROMPT } from "./request-feedback"

const log = createLogger("app")

export interface SessionInfo {
  nickname: string
  uin: string
}

export function RootView({ mode = "window", active = true, activation = 0 }: {
  mode?: "window" | "home"
  active?: boolean
  activation?: number
} = {}) {
  const dismiss = Navigation.useDismiss()
  const [session, setSession] = useState<SessionInfo | null>(null)
  const [checking, setChecking] = useState(true)
  const [checkingMessage, setCheckingMessage] = useState("正在检查登录状态…")
  const [loginRequested, setLoginRequested] = useState(mode === "window")
  const sessionTokenRef = useRef<string | null>(null)
  const loginRunningRef = useRef(false)
  const selection = useObservable<string>("browse")
  const [hasSong, setHasSong] = useState(() => musicPlayer.getState().currentSong !== null)

  useEffect(() => {
    if (mode === "home" && !active) return
    return musicPlayer.subscribe(next => {
      const nextHasSong = next.currentSong !== null
      setHasSong(prev => (prev === nextHasSong ? prev : nextHasSong))
    })
  }, [active, mode])

  useEffect(() => {

    if (mode === "home" && loginRequested && loginRunningRef.current) return
    let cancelled = false
    const jar = CookieJar.load()
    const previousToken = sessionTokenRef.current
    sessionTokenRef.current = jar.sessionToken
    if (previousToken !== null && previousToken !== jar.sessionToken) {
      musicPlayer.clearSession()
      clearLikedCache()
      clearDislikeCache()
      clearPlaylistFavCache()
    }
    log.event("info", "session.restored", { authenticated: jar.hasLogin() })

    const commitSession = (activeJar: CookieJar) => {
      if (cancelled) return
      if (mode === "home") setLoginRequested(false)
      void ensureDislikeLoaded().catch(error => log.warn(`同步不喜欢列表失败：${String(error)}`))
      const nextNickname = activeJar.nickname()
      const nextUin = activeJar.uin()
      setSession(prev => {
        if (prev && prev.nickname === nextNickname && prev.uin === nextUin) return prev
        return { nickname: nextNickname, uin: nextUin }
      })
      setChecking(false)
    }

    if (jar.hasLogin()) {
      const shouldCheckRenew = shouldRenew(jar) && previousToken !== jar.sessionToken
      const isExpired = isMusicKeyExpired(jar)

      if (shouldCheckRenew && isExpired && hasRenewalCredentials(jar)) {

        setCheckingMessage("登录凭据已过期，正在自动续期…")
        setChecking(true)
        void ensureFreshSession(jar).then(result => {
          if (cancelled) return
          const freshJar = CookieJar.load()
          sessionTokenRef.current = freshJar.sessionToken
          if (result.ok) {
            log.event("info", "session.expired_auto_renewed", { renewed: Boolean(result.renewed) })
          } else if (result.needRelogin || isMusicKeyExpired(freshJar)) {
            void Dialog.alert({
              title: "登录提醒",
              message: result.reason || LOGIN_EXPIRED_PROMPT,
              buttonLabel: "知道了",
            }).catch(error => log.event("warn", "session.expiry_feedback_failed", { error }))
          }
          commitSession(freshJar)
        }).catch(error => {
          log.event("warn", "session.auto_renew_failed", { error })
          commitSession(CookieJar.load())
        })
        return () => { cancelled = true }
      }

      commitSession(jar)

      if (shouldCheckRenew) {
        void ensureFreshSession(jar).then(result => {
          if (cancelled) return
          if (result.ok) {
            const freshJar = CookieJar.load()
            const nextNickname = freshJar.nickname()
            if (nextNickname) {
              setSession(prev => {
                if (!prev || prev.uin !== freshJar.uin() || prev.nickname === nextNickname) return prev
                return { ...prev, nickname: nextNickname }
              })
            }
            log.event("info", "session.auto_renewed", { renewed: Boolean(result.renewed) })
            return
          }
          if (!result.needRelogin && !isExpired) return
          void Dialog.alert({
            title: isExpired ? "登录提醒" : "登录即将过期",
            message: result.reason || (isExpired ? LOGIN_EXPIRED_PROMPT : "QQ 音乐登录凭据将在 1 天内失效，届时需要重新扫码。"),
            buttonLabel: "知道了",
          }).catch(error => log.event("warn", "session.expiry_feedback_failed", { error }))
        }).catch(error => log.event("warn", "session.auto_renew_failed", { error }))
      }
    } else {
      setSession(null)
      setChecking(false)
    }
    return () => { cancelled = true }
  }, [activation, loginRequested, mode])

  const logout = useCallback(() => {
    log.event("info", "session.logout_requested")
    musicPlayer.clearSession()
    try {
      new CookieJar().clear()
    } catch (error) {
      log.event("warn", "session.logout_failed", { error })
      void Dialog.alert({ title: "退出登录失败", message: "安全会话未能清除，请稍后重试。播放已停止。" })
        .catch(alertError => log.warn(`退出失败提示不可用：${String(alertError)}`))
      return
    }
    clearLikedCache()
    clearDislikeCache()
    clearPlaylistFavCache()
    sessionTokenRef.current = null
    setLoginRequested(mode === "window")
    setSession(null)
    log.event("info", "session.logout_completed")
  }, [mode])

  const onMinimizeOrClose = useCallback(() => {
    if (mode === "home") return
    if (musicPlayer.getState().isPlaying && Script.supportsMinimization()) {
      log.event("info", "app.minimize_requested")
      void Script.minimize().then(ok => {
        log.event(ok ? "info" : "warn", "app.minimize_result", { accepted: ok })
        if (ok) return

        forceQuit()
      })
      return
    }
    forceQuit()
  }, [mode])

  function forceQuit() {
    if (mode === "home") return
    log.event("info", "app.close_requested")
    musicPlayer.dispose()
    Runtime.stop()
    dismiss()
  }

  if (checking) {
    return (
      <VStack
        spacing={14}
        modifiers={modifiers()
          .frame({ maxWidth: "infinity", maxHeight: "infinity" })
          .padding(24)
          .background("systemBackground")}
      >
        <AppIcon size={64} />
        <ProgressView progressViewStyle="circular" />
        <Text font="subheadline" foregroundStyle="secondaryLabel">
          {checkingMessage}
        </Text>
      </VStack>
    )
  }

  if (!session) {
    if (mode === "home" && !loginRequested) return <HomeLoginPrompt onLogin={() => {
      loginRunningRef.current = true
      setLoginRequested(true)
    }} />
    return (
      <LoginView
        showClose={mode !== "home"}
        onAttemptStateChanged={running => { loginRunningRef.current = running }}
        onDone={result => {
          if (result.ok) {
            const jar = CookieJar.load()
            sessionTokenRef.current = jar.sessionToken
            setLoginRequested(false)
            setSession({
              nickname: result.nickname || jar.nickname() || "",
              uin: result.uin || jar.uin(),
            })
          }
        }}
      />
    )
  }

  if (mode === "home") {
    return <HomeTabsView key={`${session.uin}:${sessionTokenRef.current}`} session={session} onLogout={logout} active={active} hasSong={hasSong} />
  }

  const tabModifiers = modifiers()
  if (supportsTabBottomAccessory) {
    tabModifiers.tabBarMinimizeBehavior("onScrollDown")
    if (hasSong) {
      tabModifiers.tabViewBottomAccessory(<MiniPlayer bare />)
    }
  } else if (hasSong) {
    tabModifiers.safeAreaInset({
      bottom: {
        alignment: "center",
        spacing: 0,
        content: (
          <VStack modifiers={modifiers().padding({ horizontal: 12, bottom: 6 })}>
            <MiniPlayer />
          </VStack>
        ),
      },
    })
  }

  return (
    <TabView selection={selection} modifiers={tabModifiers}>
      <Tab title="浏览" systemImage="square.grid.2x2.fill" value="browse">
        <BrowseView trailingAction={<WindowCloseButton onClose={onMinimizeOrClose} />} />
      </Tab>

      <Tab title="资料库" systemImage="music.note.list" value="library">
        <LibraryView
          uin={session.uin}
          trailingAction={<WindowCloseButton onClose={onMinimizeOrClose} />}
        />
      </Tab>

      <Tab title="搜索" systemImage="magnifyingglass" value="search" role="search">
        <DarkSearchView trailingAction={<WindowCloseButton onClose={onMinimizeOrClose} />} />
      </Tab>

      <Tab title="设置" systemImage="gearshape.fill" value="settings">
        <SettingsView
          nickname={session.nickname}
          uin={session.uin}
          onLogout={logout}
          trailingAction={<WindowCloseButton onClose={onMinimizeOrClose} />}
        />
      </Tab>
    </TabView>
  )
}

const WINDOW_ACTION_SIZE = 36

function WindowCloseButton({ onClose }: { onClose: () => void }) {
  const [playing, setPlaying] = useState(() => musicPlayer.getState().isPlaying)

  useEffect(() => {
    return musicPlayer.subscribe(next => {
      setPlaying(prev => (prev === next.isPlaying ? prev : next.isPlaying))
    })
  }, [])

  const willMinimize = playing && Script.supportsMinimization()

  return (
    <Button
      action={onClose}
      modifiers={modifiers()
        .buttonStyle("plain")
        .accessibilityLabel(willMinimize ? "最小化，继续播放" : "关闭")}
    >
      <HStack
        modifiers={modifiers()
          .frame({ width: WINDOW_ACTION_SIZE, height: WINDOW_ACTION_SIZE })
          .background(
            <Circle modifiers={modifiers().foregroundStyle("secondarySystemBackground")} />,
          )
          .contentShape("circle")}
      >
        <Image
          systemName={willMinimize ? "chevron.down" : "xmark"}
          font="subheadline"
          bold
          foregroundStyle="label"
        />
      </HStack>
    </Button>
  )
}
