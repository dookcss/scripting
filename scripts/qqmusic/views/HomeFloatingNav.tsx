import {
  Button,
  Circle,
  HStack,
  Image,
  RoundedRectangle,
  Spacer,
  Text,
  VStack,
  ZStack,
  modifiers,
  useEffect,
  useObservable,
} from "scripting"
import { ACCENT, applyGlassCapsuleModifiers, applyGlassCardModifiers } from "./ui"

export interface HomeNavPageItem {
  key: string
  title: string
  icon: string
}

const MENU_CARD_WIDTH = 152
const MENU_CARD_RADIUS = 22
const TOGGLE_PILL_HEIGHT = 44
const TOGGLE_BOTTOM_INSET = 12
const TOGGLE_PLAYER_GAP = 6

export function HomeFloatingNavLayer({
  pages,
  current,
  active,
  hasMiniPlayer,
  onSelect,
}: {
  pages: readonly HomeNavPageItem[]
  current: string
  active: boolean
  hasMiniPlayer: boolean
  onSelect: (key: string) => void
}) {
  const navExpanded = useObservable<boolean>(false)
  const expanded = navExpanded.value

  const setExpandedAnimated = (next: boolean) => {
    if (navExpanded.value === next) return
    void withAnimation(
      next
        ? Animation.bouncy({ duration: 0.32, extraBounce: 0.1 })
        : Animation.snappy({ duration: 0.22 }),
      () => {
        navExpanded.setValue(next)
      },
    )
  }

  const toggleNav = () => {
    void Haptics.transient(0.3, 0.3).catch(() => {})
    setExpandedAnimated(!navExpanded.value)
  }

  const dismissNav = () => {
    setExpandedAnimated(false)
  }

  const handleSelect = (key: string) => {
    onSelect(key)
    setExpandedAnimated(false)
  }

  useEffect(() => {
    if (!active && navExpanded.value) navExpanded.setValue(false)
  }, [active])

  return (
    <ZStack
      alignment="bottomTrailing"
      modifiers={modifiers().frame({ maxWidth: "infinity", maxHeight: "infinity", alignment: "bottomTrailing" })}
    >
      {expanded ? (
        <VStack
          key="home-nav-backdrop"
          modifiers={modifiers()
            .frame({ maxWidth: "infinity", maxHeight: "infinity" })
            .background("rgba(0, 0, 0, 0.14)")
            .ignoresSafeArea({ edges: "bottom" })
            .transition(Transition.opacity())
            .onTapGesture(dismissNav)
            .allowsHitTesting(expanded)}
        />
      ) : null}

      <HomeFloatingNav
        pages={pages}
        current={current}
        expanded={expanded}
        hasMiniPlayer={hasMiniPlayer}
        onToggle={toggleNav}
        onSelect={handleSelect}
      />
    </ZStack>
  )
}

export function HomeFloatingNav({
  pages,
  current,
  expanded,
  hasMiniPlayer = false,
  onToggle,
  onSelect,
}: {
  pages: readonly HomeNavPageItem[]
  current: string
  expanded: boolean
  hasMiniPlayer?: boolean
  onToggle: () => void
  onSelect: (key: string) => void
}) {
  const activePage = pages.find(item => item.key === current) ?? pages[0]

  const menuMods = applyGlassCardModifiers(
    modifiers()
      .frame({ width: MENU_CARD_WIDTH })
      .padding(6),
    { cornerRadius: MENU_CARD_RADIUS },
  )

  const toggleMods = applyGlassCapsuleModifiers(
    modifiers()
      .frame({ height: TOGGLE_PILL_HEIGHT })
      .padding({ horizontal: 14 }),
    { interactive: true },
  ).contentShape("capsule")

  return (
    <VStack alignment="trailing" spacing={2}>
      {expanded ? (
        <VStack
          alignment="leading"
          spacing={4}
          modifiers={menuMods
            .padding({ trailing: 14, bottom: 2 })
            .allowsHitTesting(expanded)
            .transition(
              Transition.scale(0.88, "bottomTrailing").combined(Transition.opacity()),
            )}
        >
          {pages.map(page => {
            const selected = page.key === current
            return (
              <Button
                key={page.key}
                action={() => onSelect(page.key)}
                modifiers={modifiers().buttonStyle("borderless")}
              >
                <HStack
                  spacing={10}
                  modifiers={modifiers()
                    .frame({ maxWidth: "infinity", alignment: "leading" })
                    .padding({ horizontal: 12, vertical: 10 })
                    .background(
                      <RoundedRectangle
                        cornerRadius={15}
                        style="continuous"
                        modifiers={modifiers().foregroundStyle(
                          selected ? "rgba(255, 59, 48, 0.14)" : "clear",
                        )}
                      />,
                    )
                    .contentShape("rect")}
                >
                  <HStack modifiers={modifiers().frame({ width: 18, alignment: "center" })}>
                    <Image
                      systemName={page.icon}
                      font="subheadline"
                      foregroundStyle={selected ? ACCENT : "label"}
                    />
                  </HStack>
                  <Text
                    font="subheadline"
                    fontWeight={selected ? "semibold" : "medium"}
                    foregroundStyle={selected ? ACCENT : "label"}
                    lineLimit={1}
                  >
                    {page.title}
                  </Text>
                  <Spacer />
                  {selected ? (
                    <Circle
                      modifiers={modifiers()
                        .frame({ width: 6, height: 6 })
                        .foregroundStyle(ACCENT)}
                    />
                  ) : null}
                </HStack>
              </Button>
            )
          })}
        </VStack>
      ) : null}

      <Button
        action={onToggle}
        modifiers={modifiers()
          .buttonStyle("borderless")
          .accessibilityLabel(expanded ? "收起栏目菜单" : `${activePage.title}，展开栏目菜单`)}
      >
        <HStack
          modifiers={modifiers()
            .padding({
              top: 4,
              leading: 8,
              trailing: 14,
              bottom: hasMiniPlayer ? TOGGLE_PLAYER_GAP : TOGGLE_BOTTOM_INSET,
            })
            .contentShape("rect")}
        >
          <HStack spacing={6} modifiers={toggleMods}>
            <Image
              systemName={expanded ? "xmark" : activePage.icon}
              font="footnote"
              bold={expanded}
              foregroundStyle={expanded ? "label" : ACCENT}
            />
            <Text
              font="footnote"
              fontWeight="semibold"
              foregroundStyle="label"
              lineLimit={1}
            >
              {expanded ? "收起" : activePage.title}
            </Text>
            {expanded ? null : (
              <Image systemName="chevron.up" font="caption2" bold foregroundStyle="secondaryLabel" />
            )}
          </HStack>
        </HStack>
      </Button>
    </VStack>
  )
}
