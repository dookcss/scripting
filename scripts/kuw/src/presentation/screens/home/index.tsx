import {
  Label,
  NavigationStack,
  Script,
  Tab,
  TabView,
  VStack,
  createContext,
  useContext,
  useColorScheme,
  useObservable,
  useEffect,
} from "scripting"
import { log } from "../../../core/logging/logger"
import { Session } from "../../../domain/account/session"
import { CheckinStatus, initialCheckinStatus } from "../../../domain/account/checkin"
import { SessionManager, CandidateAccount } from "../../../features/account/session_manager"
import { CheckinService } from "../../../features/checkin/checkin_service"
import { player } from "../../../features/player/player"
import { PlayerStateProvider, PlayerProgressProvider, setGlobalPlayerDismiss } from "../../../features/player/player_context"
import { MiniPlayer } from "../../components/mini_player"
import { ACCENT } from "../../theme/theme"
import { DiscoverView } from "../discover"
import { LibraryView } from "../library"
import { PlayerView } from "../player"
import { SearchView } from "../search"
import { SettingView, SettingViewProps } from "../settings"

const MiniPlayerContext = createContext<Observable<boolean>>()

function MiniPlayerProvider({ children }: { children: JSX.Element }) {
  const isPresented = useObservable<boolean>(false)
  return <MiniPlayerContext.Provider value={isPresented}>{children}</MiniPlayerContext.Provider>
}

function MiniPlayerAccessory() {
  const isPresented = useContext(MiniPlayerContext)
  return <MiniPlayer onTap={() => isPresented.setValue(true)} />
}

function MiniPlayerBar() {
  return (
    <VStack
      frame={{ maxWidth: "infinity" }}
      background="systemBackground"
    >
      <MiniPlayerAccessory />
    </VStack>
  )
}

const sessionMgr = new SessionManager()

const checkinSvc = new CheckinService()

function resolveCheckinStatus(
  session: Session | null,
  status: CheckinStatus | null
): CheckinStatus | null {
  if (!session) return null
  if (status && status.userid === session.userid) return status
  return { ...initialCheckinStatus(), userid: session.userid, canCheckin: true, message: "正在查询今日状态…" }
}

export function HomePage() {
  return (
    <PlayerStateProvider>
      <PlayerProgressProvider>
        <MiniPlayerProvider>
          <MainView />
        </MiniPlayerProvider>
      </PlayerProgressProvider>
    </PlayerStateProvider>
  )
}

function MainView() {
  const isPresented = useContext(MiniPlayerContext)

  useEffect(() => {
    setGlobalPlayerDismiss(() => isPresented.setValue(false))
    return () => setGlobalPlayerDismiss(null)
  }, [isPresented])
  const selection = useObservable<number>(0)
  const discoverPath = useObservable<string[]>([])

  const dismiss =
    Script.env === "home_screen"
      ? undefined
      : () => {
          const st = player.getState()
          if ((st === "playing" || st === "loading") && Script.supportsMinimization()) {
            void Script.minimize()
          } else {
            Script.exit()
          }
        }

  const session = useObservable<Session | null>(null)
  const loginPhone = useObservable("")
  const loginCode = useObservable("")
  const loginMsg = useObservable("")
  const codeCountdown = useObservable(0)
  const loginBusy = useObservable(false)
  const candidateAccounts = useObservable<CandidateAccount[]>([])
  const vipText = useObservable("")
  const accounts = useObservable<Session[]>([])
  const checkinStatus = useObservable<CheckinStatus | null>(null)
  const checkinBusy = useObservable(false)

  const sessionReady = useObservable(false)

  const initDone = useObservable(false)
  if (!initDone.value) {
    initDone.setValue(true)

    sessionMgr.onSessionChange = (s) => {
      log.info("page", "会话变更:", s ? `userid=${s.userid}` : "null")
      session.setValue(s)
      accounts.setValue(sessionMgr.listAccounts())

      void checkinSvc.handleSessionChange(s)
    }
    sessionMgr.onVipTextChange = (t) => vipText.setValue(t)
    sessionMgr.onMessage = (m) => loginMsg.setValue(m)
    sessionMgr.onCountdown = (s) => codeCountdown.setValue(s)
    sessionMgr.onCandidateAccountsChange = (accs) => candidateAccounts.setValue(accs)

    checkinSvc.onStatusChange = (s) => checkinStatus.setValue(s)

    checkinSvc.onAuthExpired = (userid) => void sessionMgr.handleAuthExpired(userid)

    sessionMgr
      .init()
      .catch((e: unknown) => {
        log.error("page", "会话初始化失败，以未登录态继续:", e)
      })
      .finally(() => sessionReady.setValue(true))
  }

  const settingProps: SettingViewProps = {
    session: session.value,
    vipText: vipText.value,
    accounts: accounts.value,
    phone: loginPhone,
    code: loginCode,
    msg: loginMsg.value,
    countdown: codeCountdown.value,
    busy: loginBusy.value,
    candidateAccounts: candidateAccounts.value,
    checkinStatus: resolveCheckinStatus(session.value, checkinStatus.value),
    checkinBusy: checkinBusy.value,
    onSendCode: () => {
      loginBusy.setValue(true)
      void sessionMgr.sendCode(loginPhone.value.trim()).finally(() => loginBusy.setValue(false))
    },
    onLogin: () => {
      loginBusy.setValue(true)
      void sessionMgr
        .login(loginPhone.value.trim(), loginCode.value.trim())
        .finally(() => loginBusy.setValue(false))
    },
    onSelectAccount: (selectedId) => {
      loginBusy.setValue(true)
      void sessionMgr
        .login(loginPhone.value.trim(), loginCode.value.trim(), selectedId)
        .finally(() => loginBusy.setValue(false))
    },
    onLogout: () => void sessionMgr.logout(),
    onSwitchAccount: (userid) => {
      loginBusy.setValue(true)
      void sessionMgr.switchTo(userid).finally(() => loginBusy.setValue(false))
    },
    onRefresh: () => sessionMgr.refreshSession(),
    onCheckin: () => {
      checkinBusy.setValue(true)
      void checkinSvc.checkin(session.value).finally(() => checkinBusy.setValue(false))
    },
    onRefreshCheckin: () => {
      void checkinSvc.refresh(session.value)
    },
    onExit: dismiss,
  }

  const isHomeScreen = Script.env === "home_screen"

  if (isHomeScreen) {
    return (
      <VStack
        spacing={0}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        fullScreenCover={{
          isPresented: isPresented,
          content: <PlayerView onDismiss={() => isPresented.setValue(false)} />,
        }}
      >
        <NavigationStack
          path={discoverPath}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        >
          <DiscoverView
            onExit={dismiss}
            session={session.value}
            sessionReady={sessionReady.value}
            path={discoverPath}
            settingProps={settingProps}
          />
        </NavigationStack>
        <MiniPlayerBar />
      </VStack>
    )
  }

  return (
    <TabView
      selection={selection}
      tint={ACCENT}
      fullScreenCover={{
        isPresented: isPresented,
        content: <PlayerView onDismiss={() => isPresented.setValue(false)} />,
      }}
    >

      <NavigationStack
        path={discoverPath}
        tabItem={<Label title="浏览" systemImage="star.fill" />}
        tag={0}
      >
        <VStack spacing={0} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <DiscoverView
            onExit={dismiss}
            session={session.value}
            sessionReady={sessionReady.value}
            path={discoverPath}
          />
          <MiniPlayerBar />
        </VStack>
      </NavigationStack>

      <NavigationStack
        tabItem={<Label title="资料库" systemImage="music.note.list" />}
        tag={1}
      >
        <VStack spacing={0} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <LibraryView onExit={dismiss} />
          <MiniPlayerBar />
        </VStack>
      </NavigationStack>

      <NavigationStack
        tabItem={<Label title="搜索" systemImage="magnifyingglass" />}
        tag={2}
      >
        <VStack spacing={0} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <SearchView onExit={dismiss} session={session.value} />
          <MiniPlayerBar />
        </VStack>
      </NavigationStack>

      <NavigationStack
        tabItem={<Label title="设置" systemImage="gear" />}
        tag={3}
      >
        <VStack spacing={0} frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
          <SettingView {...settingProps} />
          <MiniPlayerBar />
        </VStack>
      </NavigationStack>
    </TabView>
  )
}
