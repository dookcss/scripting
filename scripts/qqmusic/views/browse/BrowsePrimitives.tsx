import {
  Button,
  Circle,
  HStack,
  Image,
  Navigation,
  ProgressView,
  Spacer,
  Text,
  VStack,
  modifiers,
} from "scripting"
import type { Color, VirtualNode } from "scripting"
import type { SingerItem } from "../../core/api"
import { PlaylistCategoryView } from "../PlaylistCategoryView"
import { PlaylistView } from "../PlaylistView"
import { SingerView } from "../SingerView"
import { LOGIN_EXPIRED_PROMPT } from "../request-feedback"
import { getSettingsContentWidth } from "../settings/settings-layout"
import { StatusPill } from "../settings/SettingsPrimitives"
import { ACCENT } from "../ui"
import { formatBrowseDate } from "./browse-helpers"
import type { BrowseFailure } from "./useBrowseResource"

export const BROWSE_FOCUS_ASPECT = 16 / 9
export const BROWSE_FOCUS_RADIUS = 22

export function browseBorderColor(isDark: boolean): Color {
  return isDark ? "rgba(255, 255, 255, 0.10)" : "rgba(0, 0, 0, 0.06)"
}

export function openBrowsePlaylistSheet(item: {
  dissid: string
  name: string
  coverUrl?: string
}): void {
  if (!item.dissid) return
  Navigation.present({
    element: <PlaylistView dissid={item.dissid} title={item.name} coverUrl={item.coverUrl} />,
    modalPresentationStyle: "pageSheet",
  })
}

export function openBrowseCategoriesSheet(initialCategoryId?: number): void {
  Navigation.present({
    element: <PlaylistCategoryView initialCategoryId={initialCategoryId} />,
    modalPresentationStyle: "pageSheet",
  })
}

export function openBrowseSingerSheet(singer: SingerItem): void {
  if (!singer.singerMid) return
  Navigation.present({
    element: <SingerView singer={singer} />,
    modalPresentationStyle: "pageSheet",
  })
}

export function BrowseSectionHeader({
  icon,
  iconTint = "secondaryLabel",
  title,
  count,
  trailing,
}: {
  icon: string
  iconTint?: Color
  title: string
  count?: number
  trailing?: VirtualNode
}) {
  return (
    <HStack spacing={8} modifiers={modifiers().frame({ width: getSettingsContentWidth(), alignment: "leading" })}>
      <Image systemName={icon} font="subheadline" bold foregroundStyle={iconTint} />
      <Text font="title3" bold foregroundStyle="label" lineLimit={1}>
        {title}
      </Text>
      {count !== undefined && count > 0 ? <StatusPill text={`${count}`} foreground="secondaryLabel" /> : null}
      <Spacer />
      {trailing ?? null}
    </HStack>
  )
}

export function BrowseHeaderBar({ refreshing, onRefresh, trailingAction }: {
  refreshing: boolean
  onRefresh: () => void
  trailingAction?: VirtualNode
}) {
  const width = getSettingsContentWidth()
  const dateLabel = formatBrowseDate()

  return (
    <HStack spacing={8} modifiers={modifiers().frame({ width })}>
      <VStack alignment="leading" spacing={3} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
        <Text font="largeTitle" bold foregroundStyle="label">浏览</Text>
        <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={1}>{dateLabel}</Text>
      </VStack>
      <Button
        action={onRefresh}
        modifiers={modifiers().buttonStyle("plain").opacity(refreshing ? 0.55 : 1).accessibilityLabel("刷新浏览")}
      >
        <HStack modifiers={modifiers()
          .frame({ width: 36, height: 36 })
          .background(<Circle foregroundStyle="secondarySystemBackground" />)
          .contentShape("circle")}
        >
          {refreshing
            ? <ProgressView progressViewStyle="circular" modifiers={modifiers().controlSize("small")} />
            : <Image systemName="arrow.clockwise" font="subheadline" bold foregroundStyle="label" />}
        </HStack>
      </Button>
      {trailingAction ?? null}
    </HStack>
  )
}

export function BrowseRequestNotice({ failure, message = "暂时无法加载。", onRetry }: {
  failure?: BrowseFailure | null
  message?: string
  onRetry?: () => void
}) {
  const isExpired = failure === "expired"
  const width = getSettingsContentWidth()
  return (
    <HStack spacing={8} modifiers={modifiers().frame({ width, alignment: "leading" })}>
      <Image
        systemName={isExpired ? "person.crop.circle.badge.exclamationmark" : "info.circle"}
        font="subheadline"
        foregroundStyle={isExpired ? "systemOrange" : "secondaryLabel"}
      />
      <Text font="subheadline" foregroundStyle="secondaryLabel">
        {isExpired ? LOGIN_EXPIRED_PROMPT : message}
      </Text>
      {!isExpired && onRetry ? <Spacer minLength={0} /> : null}
      {!isExpired && onRetry ? (
        <Button action={onRetry} modifiers={modifiers().buttonStyle("plain")}>
          <Text font="subheadline" bold foregroundStyle={ACCENT}>重试</Text>
        </Button>
      ) : null}
    </HStack>
  )
}
