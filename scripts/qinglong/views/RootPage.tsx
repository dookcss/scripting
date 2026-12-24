import {
  Button,
  HStack,
  Image,
  Menu,
  Navigation,
  NavigationLink,
  Rectangle,
  ScrollView,
  Spacer,
  Text,
  VStack,
  LazyVGrid,
  type Color,
  type VirtualNode,
  useColorScheme,
  useEffect,
  useRef,
  useState,
} from "scripting"
import {
  getMultiServerConfig,
  getSettings,
  switchActiveServer,
  validateSettings,
  cronStatusText,
  isCronDisabled,
  isCronRunning,
  type Cron,
} from "../api"
import {
  BLUE,
  CARD_BG,
  GRAY,
  GREEN,
  INDIGO,
  ORANGE,
  PAGE_BG,
  PURPLE,
  RED,
  SEPARATOR,
  TEAL,
} from "../utils/constants"
import { AppsPage } from "./AppsPage"
import { ConfigsPage } from "./ConfigsPage"
import { CronDetailPage } from "./CronDetailPage"
import { CronsPage } from "./CronsPage"
import { DependenciesPage } from "./DependenciesPage"
import { EnvsPage } from "./EnvsPage"
import { LogsPage } from "./LogsPage"
import { ScriptsPage } from "./ScriptsPage"
import { SettingsPage } from "./SettingsPage"
import { SubscriptionsPage } from "./SubscriptionsPage"
import { SystemPage } from "./SystemPage"
import { loadHomeStats, type HomeStats, type HomeStatValue } from "./homeStats"
import { relativeTime, formatDuration } from "../utils/helpers"
import { tapFeedback } from "../utils/feedback"

function IconBadge(props: { symbol: string; color: Color; size?: number }): VirtualNode {
  const size = props.size ?? 30
  return (
    <Image
      systemName={props.symbol}
      font={size * 0.5}
      fontWeight="semibold"
      foregroundStyle="#FFFFFF"
      frame={{ width: size, height: size }}
      background={{ style: props.color, shape: "rect" }}
      clipShape={{ type: "rect", cornerRadius: 8 }}
    />
  )
}

const CARD_SHADOW = {
  light: "rgba(0,0,0,0.08)",
  dark: "rgba(0,0,0,0.04)",
} as const

function liftedCardShadow(scheme: "light" | "dark") {
  return {
    color: CARD_SHADOW[scheme],
    radius: 10,
    x: 0,
    y: 4,
  }
}

function FeatureCard(props: {
  title: string
  symbol: string
  color: Color
  stat?: HomeStatValue
}): VirtualNode {
  const scheme = useColorScheme()
  return (
    <VStack
      alignment="leading"
      spacing={10}
      padding={14}
      frame={{ maxWidth: "infinity", minHeight: 92, alignment: "topLeading" }}
      background={{ style: CARD_BG, shape: { type: "rect", cornerRadius: 16 } }}
      shadow={liftedCardShadow(scheme)}
    >
      <HStack alignment="center" spacing={8} frame={{ maxWidth: "infinity" }}>
        <IconBadge symbol={props.symbol} color={props.color} />
        <Spacer />
        <Text
          font={22}
          fontWeight="bold"
          foregroundStyle="label"
          lineLimit={1}
          minScaleFactor={0.6}
        >
          {props.stat?.value ?? "—"}
        </Text>
      </HStack>
      <HStack alignment="firstTextBaseline" spacing={6} frame={{ maxWidth: "infinity" }}>
        <Text font={15} fontWeight="semibold" foregroundStyle="label" lineLimit={1}>
          {props.title}
        </Text>
        <Spacer />
        <Text font={11} foregroundStyle={GRAY} lineLimit={1}>
          {props.stat?.extra ?? " "}
        </Text>
      </HStack>
    </VStack>
  )
}

function ServerCard(props: {
  name: string
  configured: boolean
  detail: string
  onOpenSettings: () => void
  switcher: VirtualNode | null
}): VirtualNode {
  const scheme = useColorScheme()
  const statusColor = props.configured ? GREEN : GRAY
  return (
    <HStack
      alignment="center"
      spacing={12}
      padding={14}
      frame={{ maxWidth: "infinity" }}
      background={{ style: CARD_BG, shape: { type: "rect", cornerRadius: 16 } }}
      shadow={liftedCardShadow(scheme)}
    >
      <HStack
        alignment="center"
        spacing={12}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
        contentShape={{ kind: "interaction", shape: "rect" }}
        onTapGesture={props.onOpenSettings}
      >
        <IconBadge symbol="link" color={statusColor} size={28} />
        <VStack alignment="leading" spacing={3}>
          <HStack alignment="center" spacing={6}>
            <Text font={16} fontWeight="semibold" foregroundStyle="label" lineLimit={1}>
              {props.name}
            </Text>
            <Text font={11} fontWeight="semibold" foregroundStyle={statusColor}>
              {props.configured ? "已配置" : "未配置"}
            </Text>
          </HStack>
          <Text font={12} foregroundStyle={GRAY} lineLimit={1}>
            {props.detail}
          </Text>
        </VStack>
      </HStack>

      {props.switcher ? (
        <HStack buttonStyle="borderless" onTapGesture={() => {}}>
          {props.switcher}
        </HStack>
      ) : (
        <Image systemName="chevron.right" font={12} foregroundStyle={GRAY} />
      )}
    </HStack>
  )
}

function SecondaryChip(props: { title: string; symbol: string; color: Color }): VirtualNode {
  return (
    <HStack
      alignment="center"
      spacing={6}
      padding={{ horizontal: 10, vertical: 10 }}
      frame={{ maxWidth: "infinity" }}
      background={{ style: CARD_BG, shape: { type: "rect", cornerRadius: 12 } }}
      contentShape={{ kind: "interaction", shape: "rect" }}
    >
      <Image systemName={props.symbol} font={13} foregroundStyle={props.color} />
      <Text font={13} fontWeight="medium" foregroundStyle="label" lineLimit={1}>
        {props.title}
      </Text>
    </HStack>
  )
}

function RecentRow(props: { item: Cron; isLast: boolean; onTap?: () => void }): VirtualNode {
  const { item } = props
  const running = isCronRunning(item)
  const disabled = isCronDisabled(item)
  const dotColor = running ? GREEN : disabled ? GRAY : BLUE
  const duration = formatDuration(item.last_running_time)

  return (
    <VStack spacing={0} frame={{ maxWidth: "infinity" }}>
      <HStack
        alignment="center"
        spacing={10}
        padding={{ horizontal: 14, vertical: 12 }}
        frame={{ maxWidth: "infinity" }}
        contentShape={{ kind: "interaction", shape: "rect" }}
        onTapGesture={props.onTap}
      >
        <Image systemName={running ? "circle.fill" : "circle"} font={9} foregroundStyle={dotColor} />
        <VStack alignment="leading" spacing={2}>
          <Text font={14} foregroundStyle="label" lineLimit={1}>
            {item.name || item.command}
          </Text>
          <Text font={11} foregroundStyle={GRAY} lineLimit={1}>
            {relativeTime(item.last_execution_time)}
            {duration !== "-" ? ` · 用时 ${duration}` : ""}
          </Text>
        </VStack>
        <Spacer />
        <Text font={11} foregroundStyle={running ? GREEN : GRAY}>
          {cronStatusText(item)}
        </Text>
        <Image systemName="chevron.right" font={11} foregroundStyle={GRAY} />
      </HStack>
      {props.isLast ? null : (
        <HStack frame={{ height: 0.5, maxWidth: "infinity" }} background={SEPARATOR} padding={{ leading: 14 }} />
      )}
    </VStack>
  )
}

function CloseButton(): VirtualNode {
  const dismiss = Navigation.useDismiss()
  return <Button title="关闭" action={() => { tapFeedback(); dismiss() }} />
}

export function RootPage(props: { showClose?: boolean } = {}): VirtualNode {
  const showClose = props.showClose ?? false
  const [serverConfig, setServerConfig] = useState(() => getMultiServerConfig())
  const [settingsPresented, setSettingsPresented] = useState(false)
  const [detailPresented, setDetailPresented] = useState(false)
  const [selectedCron, setSelectedCron] = useState<Cron | null>(null)
  const [stats, setStats] = useState<HomeStats>({})
  const [recent, setRecent] = useState<Cron[]>([])
  const activeServer = getSettings()
  const ok = validateSettings(activeServer) === null

  const activeIdRef = useRef(serverConfig.activeId)
  activeIdRef.current = serverConfig.activeId

  const loadVersionRef = useRef(0)
  const loadingPromiseRef = useRef<Promise<void> | null>(null)
  const lastLoadedAtRef = useRef<number>(0)

  function refreshStatus() {
    const next = getMultiServerConfig()
    const prevId = activeIdRef.current
    activeIdRef.current = next.activeId
    setServerConfig(next)

    if (prevId !== next.activeId) {
      setStats({})
      setRecent([])
      loadVersionRef.current += 1
      loadingPromiseRef.current = null
      lastLoadedAtRef.current = 0
    }
  }

  function handleSwitch(id: string) {
    tapFeedback()
    switchActiveServer(id)
    refreshStatus()
  }

  async function load(force = false): Promise<void> {
    if (!ok) {
      setStats({})
      setRecent([])
      return
    }

    if (!force && loadingPromiseRef.current) {
      return loadingPromiseRef.current
    }

    const now = Date.now()
    if (!force && now - lastLoadedAtRef.current < 1500) {
      return
    }

    const version = ++loadVersionRef.current
    const targetId = activeIdRef.current

    const execute = async () => {
      try {
        await loadHomeStats(
          patch => {
            if (loadVersionRef.current === version && activeIdRef.current === targetId) {
              setStats(prev => ({ ...prev, ...patch }))
            }
          },
          list => {
            if (loadVersionRef.current === version && activeIdRef.current === targetId) {
              setRecent(list)
            }
          },
        )
        if (loadVersionRef.current === version) {
          lastLoadedAtRef.current = Date.now()
        }
      } finally {
        if (loadVersionRef.current === version) {
          loadingPromiseRef.current = null
        }
      }
    }

    const promise = execute()
    loadingPromiseRef.current = promise
    return promise
  }

  useEffect(() => {
    setStats({})
    setRecent([])
    loadingPromiseRef.current = null
    lastLoadedAtRef.current = 0
    if (!ok) return
    void load(true)
  }, [serverConfig.activeId, activeServer.baseUrl, activeServer.clientId, activeServer.clientSecret, ok])

  const columns = [
    { size: { type: "flexible" as const, min: 100, max: "infinity" as const } },
    { size: { type: "flexible" as const, min: 100, max: "infinity" as const } },
  ]

  return (
    <ScrollView
      navigationTitle="青龙"
      navigationBarTitleDisplayMode="inline"
      onAppear={refreshStatus}
      refreshable={ok ? () => load(false) : undefined}
      background={<Rectangle fill={PAGE_BG} ignoresSafeArea />}
      toolbarBackground={{ style: PAGE_BG, bars: ["navigationBar"] }}
      navigationDestination={
        settingsPresented
          ? {
              isPresented: settingsPresented,
              onChanged: setSettingsPresented,
              content: <SettingsPage onChanged={refreshStatus} />,
            }
          : detailPresented
          ? {
              isPresented: detailPresented,
              onChanged: (open: boolean) => {
                setDetailPresented(open)
                if (!open) setSelectedCron(null)
              },
              content: selectedCron ? (
                <CronDetailPage cron={selectedCron} onChanged={() => void load(true)} />
              ) : (
                <VStack />
              ),
            }
          : undefined
      }
      toolbar={
        showClose
          ? {
              confirmationAction: <CloseButton />,
            }
          : undefined
      }
    >
      <VStack alignment="leading" spacing={16} padding={16} frame={{ maxWidth: "infinity" }}>
        <ServerCard
          name={activeServer.name || "未配置面板"}
          configured={ok}
          detail={ok ? activeServer.baseUrl : "点击这里添加面板配置"}
          onOpenSettings={() => {
            tapFeedback()
            setSettingsPresented(true)
          }}
          switcher={
            serverConfig.servers.length > 1 ? (
              <Menu
                label={
                  <HStack
                    alignment="center"
                    frame={{ width: 36, height: 36, alignment: "center" }}
                    contentShape={{ kind: "interaction", shape: "rect" }}
                  >
                    <Image
                      systemName="arrow.triangle.2.circlepath"
                      font={16}
                      foregroundStyle={GREEN}
                    />
                  </HStack>
                }
              >
                {serverConfig.servers.map(s => (
                  <Button
                    key={s.id}
                    title={`${s.name}${s.id === serverConfig.activeId ? " (当前)" : ""}`}
                    systemImage={
                      s.id === serverConfig.activeId ? "checkmark.circle.fill" : "circle"
                    }
                    action={() => handleSwitch(s.id)}
                  />
                ))}
              </Menu>
            ) : null
          }
        />

        <LazyVGrid columns={columns} spacing={14}>
          <NavigationLink destination={<SubscriptionsPage />}>
            <FeatureCard
              title="订阅管理"
              symbol="rectangle.stack.fill"
              color={TEAL}
              stat={stats.subscriptions}
            />
          </NavigationLink>
          <NavigationLink destination={<CronsPage />}>
            <FeatureCard
              title="定时任务"
              symbol="clock.fill"
              color={ORANGE}
              stat={stats.crons}
            />
          </NavigationLink>
          <NavigationLink destination={<EnvsPage />}>
            <FeatureCard
              title="环境变量"
              symbol="curlybraces"
              color={PURPLE}
              stat={stats.envs}
            />
          </NavigationLink>
          <NavigationLink destination={<ScriptsPage />}>
            <FeatureCard
              title="脚本管理"
              symbol="doc.text.fill"
              color={BLUE}
              stat={stats.scripts}
            />
          </NavigationLink>
          <NavigationLink destination={<ConfigsPage />}>
            <FeatureCard
              title="配置管理"
              symbol="slider.horizontal.3"
              color={ORANGE}
              stat={stats.configs}
            />
          </NavigationLink>
          <NavigationLink destination={<LogsPage />}>
            <FeatureCard
              title="日志管理"
              symbol="doc.plaintext.fill"
              color={INDIGO}
              stat={stats.logs}
            />
          </NavigationLink>
        </LazyVGrid>

        <HStack spacing={10} frame={{ maxWidth: "infinity" }}>
          <NavigationLink destination={<DependenciesPage />}>
            <SecondaryChip title="依赖" symbol="shippingbox.fill" color={TEAL} />
          </NavigationLink>
          <NavigationLink destination={<AppsPage />}>
            <SecondaryChip title="应用" symbol="app.badge.fill" color={RED} />
          </NavigationLink>
          <NavigationLink destination={<SystemPage />}>
            <SecondaryChip title="系统" symbol="gearshape.fill" color={GREEN} />
          </NavigationLink>
        </HStack>

        {recent.length > 0 ? (
          <VStack alignment="leading" spacing={8}>
            <HStack alignment="center">
              <Text font={13} fontWeight="semibold" foregroundStyle={GRAY} padding={{ horizontal: 4 }}>
                最近运行
              </Text>
              <Spacer />
              <NavigationLink destination={<CronsPage />}>
                <Text font={12} foregroundStyle={GREEN} padding={{ horizontal: 4 }}>
                  全部
                </Text>
              </NavigationLink>
            </HStack>
            <VStack
              spacing={0}
              frame={{ maxWidth: "infinity" }}
              background={{ style: CARD_BG, shape: { type: "rect", cornerRadius: 14 } }}
            >
              {recent.map((item, idx) => (
                <RecentRow
                  key={item.id}
                  item={item}
                  isLast={idx === recent.length - 1}
                  onTap={() => {
                    tapFeedback()
                    setSelectedCron(item)
                    setDetailPresented(true)
                  }}
                />
              ))}
            </VStack>
          </VStack>
        ) : null}
      </VStack>
    </ScrollView>
  )
}
