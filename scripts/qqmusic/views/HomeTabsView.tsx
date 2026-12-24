import {
  Button,
  HStack,
  Image,
  RoundedRectangle,
  TabView,
  Text,
  VStack,
  ZStack,
  modifiers,
  useCallback,
  useObservable,
  useRef,
} from "scripting"
import type { SessionInfo } from "./RootView"
import { AppIcon } from "./AppIcon"
import { BrowseView } from "./BrowseView"
import { DarkSearchView } from "./DarkSearchView"
import { HomeFloatingNavLayer } from "./HomeFloatingNav"
import { LibraryView } from "./LibraryView"
import { MiniPlayer } from "./MiniPlayer"
import { SettingsView } from "./SettingsView"
import { HomeModeProvider, ViewActivity } from "./ViewActivity"
import {
  ACCENT,
  applyProminentButtonModifiers,
} from "./ui"

const HOME_PAGES = [
  { key: "browse", title: "浏览", icon: "square.grid.2x2.fill" },
  { key: "library", title: "资料库", icon: "music.note.list" },
  { key: "search", title: "搜索", icon: "magnifyingglass" },
  { key: "settings", title: "设置", icon: "gearshape.fill" },
] as const

type HomePage = typeof HOME_PAGES[number]["key"]

export function HomeTabsView({ session, onLogout, active, hasSong }: {
  session: SessionInfo
  onLogout: () => void
  active: boolean
  hasSong: boolean
}) {
  const selection = useObservable<string>("browse")
  const currentPage: HomePage = HOME_PAGES.find(item => item.key === selection.value)?.key ?? "browse"
  const visitedRef = useRef<Set<HomePage>>(new Set(["browse"]))
  visitedRef.current.add(currentPage)

  const select = useCallback((value: string) => {
    const page = HOME_PAGES.find(item => item.key === value)?.key
    if (!page) return
    if (selection.value !== page) {
      void Haptics.transient(0.35, 0.35).catch(() => {})
    }
    visitedRef.current.add(page)
    selection.setValue(page)
  }, [])

  const isMounted = (page: HomePage) => visitedRef.current.has(page)

  return (
    <HomeModeProvider inHome={true}>
      <ZStack
        alignment="bottomTrailing"
        modifiers={modifiers().frame({ maxWidth: "infinity", maxHeight: "infinity" })}
      >
        <TabView
          key="home-tabs-content"
          selection={selection}
          tabViewStyle="pageNeverDisplayIndex"
          modifiers={modifiers()
            .frame({ maxWidth: "infinity", maxHeight: "infinity" })
            .ignoresSafeArea({ edges: "bottom" })}
        >
          <VStack tag="browse" modifiers={modifiers().frame({ maxWidth: "infinity", maxHeight: "infinity" })}>
            <ViewActivity visible={active && currentPage === "browse"}>
              {isMounted("browse") ? <BrowseView /> : null}
            </ViewActivity>
          </VStack>
          <VStack tag="library" modifiers={modifiers().frame({ maxWidth: "infinity", maxHeight: "infinity" })}>
            <ViewActivity visible={active && currentPage === "library"}>
              {isMounted("library") ? <LibraryView uin={session.uin} /> : null}
            </ViewActivity>
          </VStack>
          <VStack tag="search" modifiers={modifiers().frame({ maxWidth: "infinity", maxHeight: "infinity" })}>
            <ViewActivity visible={active && currentPage === "search"}>
              {isMounted("search") ? <DarkSearchView /> : null}
            </ViewActivity>
          </VStack>
          <VStack tag="settings" modifiers={modifiers().frame({ maxWidth: "infinity", maxHeight: "infinity" })}>
            <ViewActivity visible={active && currentPage === "settings"}>
              {isMounted("settings") ? <SettingsView nickname={session.nickname} uin={session.uin} onLogout={onLogout} /> : null}
            </ViewActivity>
          </VStack>
        </TabView>

        <VStack alignment="trailing" spacing={0}>
          <HomeFloatingNavLayer
            key="home-floating-nav"
            pages={HOME_PAGES}
            current={currentPage}
            active={active}
            hasMiniPlayer={hasSong}
            onSelect={select}
          />
          {hasSong ? (
            <ViewActivity visible={active}>
              <VStack
                modifiers={modifiers()
                  .frame({ maxWidth: "infinity" })
                  .padding({ horizontal: 12, bottom: 4 })}
              >
                <MiniPlayer variant="glass" />
              </VStack>
            </ViewActivity>
          ) : null}
        </VStack>
      </ZStack>
    </HomeModeProvider>
  )
}

export function HomeLoginPrompt({ onLogin }: { onLogin: () => void }) {
  return (
    <VStack
      spacing={24}
      modifiers={modifiers()
        .frame({ maxWidth: "infinity", maxHeight: "infinity" })
        .padding(24)
        .background("systemBackground")}
    >
      <VStack spacing={12}>
        <AppIcon size={72} />

        <Text font="title2" bold foregroundStyle="label">
          QQ音乐
        </Text>

        <Text font="subheadline" foregroundStyle="secondaryLabel" multilineTextAlignment="center">
          在首页浏览每日推荐、管理歌单并随心畅听
        </Text>
      </VStack>

      <VStack
        alignment="leading"
        spacing={12}
        modifiers={modifiers()
          .frame({ maxWidth: "infinity", alignment: "leading" })
          .padding(16)
          .background(
            <RoundedRectangle
              cornerRadius={16}
              style="continuous"
              modifiers={modifiers().foregroundStyle("secondarySystemBackground")}
            />,
          )}
      >
        <LoginFeatureRow icon="sparkles" text="个性化歌曲推荐与各大热门榜单" />
        <LoginFeatureRow icon="music.note.list" text="同步自建歌单、收藏与关注艺人" />
        <LoginFeatureRow icon="waveform" text="多档音质切换与逐行同步歌词" />
      </VStack>

      <Button
        action={onLogin}
        modifiers={applyProminentButtonModifiers(modifiers()).tint(ACCENT)}
      >
        <HStack
          spacing={8}
          modifiers={modifiers()
            .frame({ maxWidth: "infinity" })
            .padding({ vertical: 8 })}
        >
          <Image systemName="qrcode" font="headline" />
          <Text font="headline" bold>
            扫码登录
          </Text>
        </HStack>
      </Button>
    </VStack>
  )
}

function LoginFeatureRow({ icon, text }: { icon: string; text: string }) {
  return (
    <HStack spacing={12} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
      <HStack modifiers={modifiers().frame({ width: 22, alignment: "center" })}>
        <Image systemName={icon} font="subheadline" foregroundStyle={ACCENT} />
      </HStack>
      <Text font="subheadline" foregroundStyle="label">
        {text}
      </Text>
    </HStack>
  )
}
