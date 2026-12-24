import {
  Button,
  Navigation,
  NavigationDestination,
  NavigationStack,
  Script,
  Tab,
  TabView,
  VStack,
  ZStack,
  useEffect,
  useObservable,
} from "scripting"
import { CacheView } from "./CacheView"
import { CategoryView } from "./CategoryView"
import { DetailView } from "./DetailView"
import { HistoryView } from "./HistoryView"
import { HomeView } from "./HomeView"
import { PlayerView } from "./PlayerView"
import { RankView } from "./RankView"
import { SearchView } from "./SearchView"
import { SettingsView } from "./SettingsView"
import { pruneOfflineCache } from "../core/mediaCache"
import { isPipPlaybackActive } from "../core/playbackState"
import { isDebugEnabled, logInfo, logWarn } from "../core/logger"

function routeDetail(seriesId: string): string {
  return `detail:${seriesId}`
}

function routePlayer(seriesId: string, vid?: string): string {
  return `player:${seriesId}:${vid ?? ""}`
}

const CACHE_ROUTE = "cache"
const HISTORY_ROUTE = "history"
const SETTINGS_ROUTE = "settings"

type Route =
  | { kind: "detail"; seriesId: string }
  | { kind: "player"; seriesId: string; vid?: string }
  | { kind: "cache" }
  | { kind: "history" }
  | { kind: "settings" }

export function decodeRoute(raw: string): Route | null {
  if (!raw) return null

  if (raw === CACHE_ROUTE) return { kind: "cache" }
  if (raw === HISTORY_ROUTE) return { kind: "history" }
  if (raw === SETTINGS_ROUTE) return { kind: "settings" }

  const [kind, seriesId, vid] = raw.split(":")
  if (!seriesId) return null

  if (kind === "detail") return { kind: "detail", seriesId }
  if (kind === "player") return { kind: "player", seriesId, vid: vid || undefined }

  return null
}

function buildRoute(route: Route | null, push: (raw: string) => void, onClose: () => void) {
  if (!route) return <VStack />

  if (route.kind === "cache") return <CacheView />
  if (route.kind === "settings") return <SettingsView />
  if (route.kind === "history") {
    return <HistoryView onPlaySeries={(seriesId, vid) => push(routePlayer(seriesId, vid))} />
  }

  const goPlayer = (seriesId: string, vid?: string) => push(routePlayer(seriesId, vid))
  const goCache = () => push(CACHE_ROUTE)
  const goHistory = () => push(HISTORY_ROUTE)

  if (route.kind === "detail") {
    return (
      <DetailView
        seriesId={route.seriesId}
        onPlayEpisode={goPlayer}
        onOpenCache={goCache}
        onOpenHistory={goHistory}
      />
    )
  }

  return (
    <PlayerView
      seriesId={route.seriesId}
      initialVid={route.vid}
      onOpenCache={goCache}
      onOpenHistory={goHistory}
      onClose={onClose}
    />
  )
}

function TabStack({
  title,
  render,
  onClose,
}: {
  title: string
  render: (push: (raw: string) => void) => JSX.Element
  onClose: () => void
}) {
  const path = useObservable<string[]>([])
  const push = (raw: string) => path.setValue([...path.value, raw])

  return (
    <NavigationStack path={path}>

      <ZStack
        navigationTitle={title}
        navigationBarTitleDisplayMode="inline"
        toolbar={{
          cancellationAction: <Button title="关闭" action={onClose} />,
          topBarTrailing: [
            <Button
              title=""
              systemImage="clock.arrow.circlepath"
              action={() => push(HISTORY_ROUTE)}
            />,
            <Button title="缓存" action={() => push(CACHE_ROUTE)} />,
            <Button
              title=""
              systemImage="gearshape"
              action={() => push(SETTINGS_ROUTE)}
            />,
          ],
        }}
        navigationDestination={
          <NavigationDestination>{raw => buildRoute(decodeRoute(raw), push, onClose)}</NavigationDestination>
        }
      >
        {render(push)}
      </ZStack>
    </NavigationStack>
  )
}

export function App() {
  const selection = useObservable(0)
  const dismiss = Navigation.useDismiss()

  useEffect(() => {
    logInfo("app", `启动完成，调试日志${isDebugEnabled() ? "已开启" : "已关闭"}`)

    const removed = pruneOfflineCache()
    if (removed > 0) logInfo("cache", `启动清理淘汰 ${removed} 集`)
  }, [])

  const close = async () => {
    if (isPipPlaybackActive() && Script.supportsMinimization()) {
      try {
        const minimized = await Script.minimize()
        if (minimized) {
          logInfo("app", "悬浮窗播放中，已最小化后台运行")
          return
        }
      } catch (error) {
        logWarn("app", "Script.minimize 失败，回退到普通关闭:", error)
      }
    }

    dismiss()
    setTimeout(() => Script.exit(), 800)
  }

  return (
    <TabView selection={selection}>
      <Tab title="首页" systemImage="house.fill" value={0}>
        <TabStack
          title="红果剧场"
          onClose={close}
          render={push => <HomeView onSelectSeries={seriesId => push(routeDetail(seriesId))} />}
        />
      </Tab>

      <Tab title="榜单" systemImage="chart.bar.fill" value={1}>
        <TabStack
          title="排行榜"
          onClose={close}
          render={push => (
            <RankView onSelectSeries={(seriesId, vid) => push(routePlayer(seriesId, vid))} />
          )}
        />
      </Tab>

      <Tab title="分类" systemImage="square.grid.2x2.fill" value={2}>
        <TabStack
          title="分类"
          onClose={close}
          render={push => <CategoryView onSelectSeries={seriesId => push(routeDetail(seriesId))} />}
        />
      </Tab>

      <Tab title="搜索" systemImage="magnifyingglass" value={3} role="search">
        <TabStack
          title="搜索"
          onClose={close}
          render={push => <SearchView onSelectSeries={seriesId => push(routeDetail(seriesId))} />}
        />
      </Tab>
    </TabView>
  )
}
