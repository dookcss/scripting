import {
  Button,
  Circle,
  HStack,
  Image,
  LazyHStack,
  Navigation,
  ScrollView,
  Text,
  VStack,
  ZStack,
  modifiers,
} from "scripting"
import type { Color } from "scripting"
import type { FollowedItem } from "../../core/api"
import { CoverBox } from "../CoverBox"
import { ACCENT } from "../ui"
import { useRemoteImage } from "../useRemoteImage"
import { getSettingsContentWidth } from "../settings/settings-layout"
import { FollowedDirectorySheet } from "./FollowedDirectorySheet"
import { formatCompactNumber } from "./library-helpers"
import { LibrarySectionHeader, openFollowedTarget } from "./LibraryPrimitives"

export function FollowedArtistsShelf({
  items,
  isDark,
}: {
  items: FollowedItem[]
  isDark: boolean
}) {
  if (items.length === 0) return null
  const contentWidth = getSettingsContentWidth()

  function openAllFollowed() {
    Navigation.present({
      element: <FollowedDirectorySheet initialItems={items} />,
      modalPresentationStyle: "pageSheet",
    })
  }

  return (
    <VStack
      alignment="center"
      spacing={12}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
    >
      <LibrarySectionHeader
        icon="music.mic"
        title="关注的艺人"
        count={items.length}
        trailing={
          <Button action={openAllFollowed} modifiers={modifiers().buttonStyle("plain")}>
            <HStack spacing={4}>
              <Text font="subheadline" bold foregroundStyle={ACCENT}>
                全部查看
              </Text>
              <Image systemName="chevron.right" font="caption2" bold foregroundStyle={ACCENT} />
            </HStack>
          </Button>
        }
      />

      <ScrollView
        axes="horizontal"
        scrollIndicator="hidden"
        modifiers={modifiers().frame({ width: contentWidth })}
      >
        <LazyHStack spacing={10} alignment="top">
          {items.map(item => (
            <FollowedStageCard
              key={item.encUin || item.singerMid || item.name}
              item={item}
              isDark={isDark}
            />
          ))}
        </LazyHStack>
      </ScrollView>
    </VStack>
  )
}

function FollowedStageCard({
  item,
  isDark,
}: {
  item: FollowedItem
  isDark: boolean
}) {
  const avatar = useRemoteImage(item.avatarUrl)
  const isSinger = item.singerId > 0 && item.singerMid !== ""
  const borderTint: Color = isDark ? "rgba(255, 255, 255, 0.10)" : "rgba(0, 0, 0, 0.06)"
  const ringColor: Color = isSinger
    ? (isDark ? "rgba(255, 69, 58, 0.45)" : "rgba(255, 59, 48, 0.30)")
    : (isDark ? "rgba(255, 255, 255, 0.18)" : "rgba(0, 0, 0, 0.10)")
  const fanText = formatCompactNumber(item.fanNum)

  return (
    <Button
      action={() => openFollowedTarget(item)}
      modifiers={modifiers().buttonStyle("plain")}
    >
      <VStack
        spacing={0}
        modifiers={modifiers()
          .padding(1)
          .background(borderTint)
          .clipShape({ type: "rect", cornerRadius: 18, style: "continuous" })}
      >
        <VStack
          alignment="center"
          spacing={8}
          modifiers={modifiers()
            .padding({ horizontal: 10, vertical: 12 })
            .frame({ width: 98, alignment: "center" })
            .background("secondarySystemBackground")
            .clipShape({ type: "rect", cornerRadius: 17, style: "continuous" })
            .contentShape({ type: "rect", cornerRadius: 17, style: "continuous" })}
        >
          <ZStack alignment="bottomTrailing" modifiers={modifiers().frame({ width: 64, height: 64 })}>
            <HStack
              modifiers={modifiers()
                .frame({ width: 64, height: 64 })
                .background(<Circle modifiers={modifiers().foregroundStyle(ringColor)} />)
                .clipShape("circle")}
            >
              <CoverBox
                image={avatar}
                size={60}
                cornerRadius={30}
                fallbackSymbol={isSinger ? "music.mic" : "person.fill"}
                fallbackBackground="tertiarySystemBackground"
              />
            </HStack>

            <HStack
              modifiers={modifiers()
                .padding(2)
                .frame({ width: 22, height: 22 })
                .background(<Circle modifiers={modifiers().foregroundStyle("secondarySystemBackground")} />)
                .clipShape("circle")}
            >
              <HStack
                modifiers={modifiers()
                  .frame({ width: 18, height: 18 })
                  .background(
                    <Circle modifiers={modifiers().foregroundStyle(isSinger ? ACCENT : "systemBlue")} />,
                  )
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

          <VStack alignment="center" spacing={2} modifiers={modifiers().frame({ width: 78, alignment: "center" })}>
            <Text font="caption" bold foregroundStyle="label" lineLimit={1}>
              {item.name || "未知账号"}
            </Text>
            <Text font="caption2" foregroundStyle="secondaryLabel" lineLimit={1}>
              {isSinger ? (fanText ? `${fanText} 粉丝` : "歌手主页") : "关注好友"}
            </Text>
          </VStack>
        </VStack>
      </VStack>
    </Button>
  )
}
