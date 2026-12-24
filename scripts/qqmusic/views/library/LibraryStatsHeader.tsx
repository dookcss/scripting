import { Button, Circle, HStack, Image, ProgressView, Text, VStack, modifiers } from "scripting"
import type { VirtualNode } from "scripting"
import { getSettingsContentWidth } from "../settings/settings-layout"

export function LibraryStatsHeader({
  totalSongs,
  refreshing,
  onRefresh,
  trailingAction,
}: {
  totalSongs: number
  refreshing: boolean
  onRefresh: () => void
  trailingAction?: VirtualNode
}) {
  const contentWidth = getSettingsContentWidth()

  return (
    <HStack spacing={10} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
      <VStack
        alignment="leading"
        spacing={2}
        modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
      >
        <Text font="largeTitle" bold foregroundStyle="label">
          资料库
        </Text>
        <Text font="subheadline" foregroundStyle="secondaryLabel" lineLimit={1}>
          你的私人唱片馆 · {totalSongs > 0 ? `累计收录 ${totalSongs} 首` : "私藏红心、歌单与关注艺人"}
        </Text>
      </VStack>

      <Button
        action={onRefresh}
        modifiers={modifiers()
          .buttonStyle("plain")
          .opacity(refreshing ? 0.55 : 1)
          .accessibilityLabel("同步资料库")}
      >
        <HStack
          modifiers={modifiers()
            .frame({ width: 36, height: 36 })
            .background(
              <Circle modifiers={modifiers().foregroundStyle("secondarySystemBackground")} />,
            )
            .contentShape("circle")}
        >
          {refreshing ? (
            <ProgressView progressViewStyle="circular" modifiers={modifiers().controlSize("small")} />
          ) : (
            <Image systemName="arrow.clockwise" font="subheadline" bold foregroundStyle="label" />
          )}
        </HStack>
      </Button>

      {trailingAction ?? null}
    </HStack>
  )
}
