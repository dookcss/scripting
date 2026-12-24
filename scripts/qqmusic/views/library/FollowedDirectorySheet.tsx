import {
  Button,
  Circle,
  EnvironmentValuesReader,
  HStack,
  Image,
  LazyVStack,
  Navigation,
  ProgressView,
  ScrollView,
  Text,
  TextField,
  VStack,
  ZStack,
  modifiers,
  useEffect,
  useMemo,
  useState,
} from "scripting"
import type { Color } from "scripting"
import { FollowedItem, fetchFollowedList, subscribeFollowChanged } from "../../core/api"
import { CookieJar } from "../../core/cookie"
import { CoverBox } from "../CoverBox"
import { getRequestFailureMessage } from "../request-feedback"
import { ACCENT, EmptyState } from "../ui"
import { useRemoteImage } from "../useRemoteImage"
import { getSettingsContentWidth, splitColumns } from "../settings/settings-layout"
import { BorderedCard, StatusPill } from "../settings/SettingsPrimitives"
import { formatCompactNumber, splitFollowedItems } from "./library-helpers"
import { libraryBorderColor, openFollowedTarget } from "./LibraryPrimitives"

type FollowedFilterTab = "all" | "singers" | "friends"

export function FollowedDirectorySheet({
  initialItems,
}: {
  initialItems: FollowedItem[]
}) {
  const dismiss = Navigation.useDismiss()
  const [items, setItems] = useState<FollowedItem[]>(initialItems)
  const [query, setQuery] = useState("")
  const [tab, setTab] = useState<FollowedFilterTab>("all")
  const [loadingAll, setLoadingAll] = useState(false)
  const [loadHint, setLoadHint] = useState<string | null>(null)

  const [reloadToken, setReloadToken] = useState(0)

  useEffect(() => {
    return subscribeFollowChanged(() => setReloadToken(v => v + 1))
  }, [])

  useEffect(() => {
    let cancelled = false
    const loadRest = async () => {
      setLoadingAll(true)
      setLoadHint(null)
      try {
        const jar = CookieJar.load()
        const seen = new Set<string>()
        const collected: FollowedItem[] = []
        for (let page = 0; page < 20; page++) {
          const res = await fetchFollowedList(page * 60, 60, jar)
          if (cancelled) return
          for (const item of res.items) {
            const key = item.encUin || item.singerMid || item.name
            if (!key || seen.has(key)) continue
            seen.add(key)
            collected.push(item)
          }
          if (!res.hasMore || res.items.length === 0) break
        }
        if (!cancelled) {
          setItems(collected)
        }
      } catch (error) {
        if (!cancelled) {
          setLoadHint(getRequestFailureMessage(error, "关注列表暂未更新，请稍后再试。"))
        }
      } finally {
        if (!cancelled) setLoadingAll(false)
      }
    }
    void loadRest()
    return () => {
      cancelled = true
    }
  }, [reloadToken])

  const breakdown = useMemo(() => splitFollowedItems(items), [items])

  const filtered = useMemo(() => {
    const base =
      tab === "singers"
        ? breakdown.singers
        : tab === "friends"
          ? breakdown.friends
          : items
    const q = query.trim().toLowerCase()
    if (!q) return base
    return base.filter(item => item.name.toLowerCase().includes(q) || item.desc.toLowerCase().includes(q))
  }, [items, breakdown, tab, query])

  const contentWidth = getSettingsContentWidth()
  const tabGrid = splitColumns(contentWidth, 3, 8)

  return (
    <EnvironmentValuesReader keys={["colorScheme"]}>
      {env => {
        const isDark = env.colorScheme === "dark"
        const borderTint = libraryBorderColor(isDark)
        const selectedBg: Color = isDark ? "rgba(255, 59, 48, 0.22)" : "rgba(255, 59, 48, 0.12)"

        return (
          <VStack
            spacing={0}
            modifiers={modifiers()
              .frame({ maxWidth: "infinity", maxHeight: "infinity" })
              .background("systemBackground")}
          >

            <VStack
              alignment="center"
              spacing={12}
              modifiers={modifiers()
                .padding({ horizontal: 16, top: 14, bottom: 12 })
                .frame({ maxWidth: "infinity", alignment: "center" })}
            >
              <HStack spacing={10} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
                <VStack alignment="leading" spacing={2} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
                  <HStack spacing={8}>
                    <Text font="title3" bold foregroundStyle="label">
                      全部关注
                    </Text>
                    <StatusPill text={`${items.length}`} foreground="secondaryLabel" />
                    {loadingAll ? (
                      <ProgressView progressViewStyle="circular" modifiers={modifiers().controlSize("mini")} />
                    ) : null}
                  </HStack>
                  <Text font="caption" foregroundStyle="secondaryLabel">
                    {`${breakdown.singers.length} 位歌手 · ${breakdown.friends.length} 位好友`}
                  </Text>
                </VStack>

                <Button action={() => dismiss()} modifiers={modifiers().buttonStyle("plain")}>
                  <HStack
                    modifiers={modifiers()
                      .frame({ width: 32, height: 32 })
                      .background(<Circle modifiers={modifiers().foregroundStyle("secondarySystemBackground")} />)
                      .contentShape("circle")}
                  >
                    <Image systemName="xmark" font="caption" bold foregroundStyle="secondaryLabel" />
                  </HStack>
                </Button>
              </HStack>

              <VStack
                spacing={0}
                modifiers={modifiers()
                  .padding(1)
                  .background(borderTint)
                  .clipShape({ type: "rect", cornerRadius: 13, style: "continuous" })}
              >
                <HStack
                  spacing={8}
                  modifiers={modifiers()
                    .padding({ horizontal: 12, vertical: 8 })
                    .frame({ width: Math.max(120, contentWidth - 2), alignment: "leading" })
                    .background("secondarySystemBackground")
                    .clipShape({ type: "rect", cornerRadius: 12, style: "continuous" })}
                >
                  <Image systemName="magnifyingglass" font="subheadline" foregroundStyle="secondaryLabel" />
                  <TextField
                    title="搜索关注"
                    value={query}
                    onChanged={setQuery}
                    prompt="按歌手名或好友昵称筛选"
                    autocorrectionDisabled={true}
                    textInputAutocapitalization="never"
                    submitLabel="search"
                  />
                  {query ? (
                    <Button action={() => setQuery("")} modifiers={modifiers().buttonStyle("plain")}>
                      <Image systemName="xmark.circle.fill" font="subheadline" foregroundStyle="tertiaryLabel" />
                    </Button>
                  ) : null}
                </HStack>
              </VStack>

              <HStack spacing={tabGrid.gap} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
                {(
                  [
                    { key: "all", label: `全部 ${items.length}` },
                    { key: "singers", label: `歌手 ${breakdown.singers.length}` },
                    { key: "friends", label: `好友 ${breakdown.friends.length}` },
                  ] as const
                ).map(opt => {
                  const active = tab === opt.key
                  return (
                    <Button
                      key={opt.key}
                      action={() => setTab(opt.key)}
                      modifiers={modifiers().buttonStyle("plain")}
                    >
                      <HStack
                        alignment="center"
                        modifiers={modifiers()
                          .padding({ horizontal: 6, vertical: 7 })
                          .frame({ width: tabGrid.itemWidth, height: 32, alignment: "center" })
                          .background(active ? selectedBg : "secondarySystemBackground")
                          .clipShape("capsule")}
                      >
                        <Text
                          font="caption"
                          bold={active}
                          monospacedDigit
                          foregroundStyle={active ? ACCENT : "secondaryLabel"}
                          lineLimit={1}
                        >
                          {opt.label}
                        </Text>
                      </HStack>
                    </Button>
                  )
                })}
              </HStack>
            </VStack>

            <HStack modifiers={modifiers().frame({ maxWidth: "infinity", height: 0.5 }).background("separator")} />

            <ScrollView
              axes="vertical"
              scrollDismissesKeyboard="interactively"
              modifiers={modifiers().background("systemBackground")}
            >
              <VStack
                alignment="center"
                spacing={10}
                modifiers={modifiers()
                  .frame({ maxWidth: "infinity", alignment: "center" })
                  .padding({ horizontal: 16, top: 12, bottom: 32 })}
              >
                {loadHint ? (
                  <Text
                    font="caption"
                    foregroundStyle="systemOrange"
                    modifiers={modifiers().frame({ width: contentWidth, alignment: "leading" })}
                  >
                    {`部分关注拉取受限：${loadHint}`}
                  </Text>
                ) : null}

                {filtered.length === 0 ? (
                  <EmptyState
                    icon="person.2.slash"
                    title="没有匹配的关注对象"
                    message="试试更换筛选分类或搜索词"
                  />
                ) : (
                  <LazyVStack spacing={8} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
                    {filtered.map(item => (
                      <FollowedDirectoryRow
                        key={item.encUin || item.singerMid || item.name}
                        item={item}
                        isDark={isDark}
                      />
                    ))}
                  </LazyVStack>
                )}
              </VStack>
            </ScrollView>
          </VStack>
        )
      }}
    </EnvironmentValuesReader>
  )
}

function FollowedDirectoryRow({
  item,
  isDark,
}: {
  item: FollowedItem
  isDark: boolean
}) {
  const avatar = useRemoteImage(item.avatarUrl)
  const isSinger = item.singerId > 0 && item.singerMid !== ""
  const fanText = formatCompactNumber(item.fanNum)

  return (
    <Button action={() => openFollowedTarget(item)} modifiers={modifiers().buttonStyle("plain")}>
      <BorderedCard
        borderColor={libraryBorderColor(isDark)}
        surfaceColor="secondarySystemBackground"
        contentPadding={{ horizontal: 12, vertical: 10 }}
        spacing={0}
      >
        <HStack spacing={12} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
          <ZStack alignment="bottomTrailing" modifiers={modifiers().frame({ width: 48, height: 48 })}>
            <CoverBox
              image={avatar}
              size={48}
              cornerRadius={24}
              fallbackSymbol={isSinger ? "music.mic" : "person.fill"}
              fallbackBackground="tertiarySystemBackground"
            />
            <HStack
              modifiers={modifiers()
                .padding(1.5)
                .frame({ width: 19, height: 19 })
                .background(<Circle modifiers={modifiers().foregroundStyle("secondarySystemBackground")} />)
                .clipShape("circle")}
            >
              <HStack
                modifiers={modifiers()
                  .frame({ width: 16, height: 16 })
                  .background(<Circle modifiers={modifiers().foregroundStyle(isSinger ? ACCENT : "systemBlue")} />)
                  .clipShape("circle")}
              >
                <Image
                  systemName={isSinger ? "music.note" : "person.fill"}
                  font="caption2"
                  foregroundStyle="white"
                />
              </HStack>
            </HStack>
          </ZStack>

          <VStack alignment="leading" spacing={3} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
            <Text font="subheadline" bold foregroundStyle="label" lineLimit={1}>
              {item.name || "未知账号"}
            </Text>
            <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>
              {isSinger
                ? [fanText ? `${fanText} 粉丝` : "认证歌手", item.desc].filter(Boolean).join(" · ")
                : "关注的好友账号"}
            </Text>
          </VStack>

          <Image
            systemName={isSinger ? "chevron.right" : "info.circle"}
            font="caption"
            foregroundStyle="tertiaryLabel"
          />
        </HStack>
      </BorderedCard>
    </Button>
  )
}
