import {
  Button,
  HStack,
  Image,
  Navigation,
  Spacer,
  Text,
  TextField,
  VStack,
  modifiers,
} from "scripting"
import type { Color, VirtualNode } from "scripting"
import type { AlbumItem, SingerItem, SonglistItem } from "../../core/api"
import { AlbumView } from "../AlbumView"
import { PlaylistView } from "../PlaylistView"
import { SingerView } from "../SingerView"
import {
  SETTINGS_CARD_BORDER,
  SETTINGS_CARD_RADIUS,
  getSettingsContentWidth,
} from "../settings/settings-layout"
import { BorderedCard, StatusPill } from "../settings/SettingsPrimitives"
import { ACCENT } from "../ui"

export const SEARCH_CARD_RADIUS = SETTINGS_CARD_RADIUS
export const SEARCH_INPUT_HEIGHT = 44

export function searchBorderColor(isDark: boolean): Color {
  return isDark ? "rgba(255, 255, 255, 0.10)" : "rgba(0, 0, 0, 0.06)"
}

export function searchInputBorderColor(isDark: boolean, active: boolean): Color {
  if (active) return isDark ? "rgba(255, 69, 58, 0.55)" : "rgba(255, 59, 48, 0.36)"
  return searchBorderColor(isDark)
}

export function openSearchSingerSheet(singer: SingerItem): void {
  if (!singer.singerMid) return
  Navigation.present({
    element: <SingerView singer={singer} />,
    modalPresentationStyle: "pageSheet",
  })
}

export function openSearchAlbumSheet(album: AlbumItem): void {
  if (!album.albumMid) return
  Navigation.present({
    element: (
      <AlbumView
        albumMid={album.albumMid}
        title={album.name}
        coverUrl={album.coverUrl}
        singer={album.singer}
      />
    ),
    modalPresentationStyle: "pageSheet",
  })
}

export function openSearchSonglistSheet(item: SonglistItem): void {
  if (!item.dissid) return
  Navigation.present({
    element: (
      <PlaylistView
        dissid={item.dissid}
        title={item.name}
        coverUrl={item.coverUrl}
      />
    ),
    modalPresentationStyle: "pageSheet",
  })
}

export function SearchSectionHeader({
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
  trailing?: any
}) {
  const contentWidth = getSettingsContentWidth()
  return (
    <HStack
      spacing={8}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "leading" })}
    >
      <Image systemName={icon} font="subheadline" bold foregroundStyle={iconTint} />
      <Text font="title3" bold foregroundStyle="label" lineLimit={1}>
        {title}
      </Text>
      {count !== undefined && count > 0 ? (
        <StatusPill text={`${count}`} foreground="secondaryLabel" />
      ) : null}
      <Spacer />
      {trailing ?? null}
    </HStack>
  )
}

export function SearchTopHeader({
  keyword,
  searching,
  isDark,
  onChangeKeyword,
  onSubmitKeyword,
  onClearKeyword,
  onLuckyPick,
  trailingAction,
}: {
  keyword: string
  searching: boolean
  isDark: boolean
  onChangeKeyword: (value: string) => void
  onSubmitKeyword: () => void
  onClearKeyword: () => void
  onLuckyPick?: () => void
  trailingAction?: VirtualNode
}) {
  const contentWidth = getSettingsContentWidth()
  const hasQuery = keyword.trim().length > 0
  const borderTint = searchInputBorderColor(isDark, hasQuery)

  return (
    <VStack
      alignment="center"
      spacing={12}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
    >
      <HStack
        spacing={10}
        modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
      >
        <Text
          font="largeTitle"
          bold
          foregroundStyle="label"
          modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
        >
          搜索
        </Text>

        {trailingAction ?? (hasQuery ? (
          <Button
            action={onClearKeyword}
            modifiers={modifiers().buttonStyle("plain")}
          >
            <StatusPill
              text="取消"
              foreground="label"
              pillBackground="secondarySystemBackground"
            />
          </Button>
        ) : onLuckyPick ? (
          <Button
            action={onLuckyPick}
            modifiers={modifiers().buttonStyle("plain")}
          >
            <StatusPill
              icon="dice.fill"
              text="随心搜"
              foreground={ACCENT}
              pillBackground={isDark ? "rgba(255, 69, 58, 0.18)" : "rgba(255, 59, 48, 0.10)"}
            />
          </Button>
        ) : null)}
      </HStack>

      <BorderedCard
        borderColor={borderTint}
        surfaceColor="secondarySystemBackground"
        borderWidth={SETTINGS_CARD_BORDER}
        cornerRadius={16}
        contentPadding={{ horizontal: 14, vertical: 11 }}
        spacing={0}
      >
        <HStack
          spacing={10}
          modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "center" })}
        >
          <Image
            systemName="magnifyingglass"
            font="subheadline"
            bold={hasQuery}
            foregroundStyle={hasQuery ? ACCENT : "secondaryLabel"}
          />

          <TextField
            title="搜索"
            value={keyword}
            onChanged={onChangeKeyword}
            onSubmit={onSubmitKeyword}
            prompt="搜索歌曲、歌手、专辑或歌单"
            submitLabel="search"
            autocorrectionDisabled={true}
            textInputAutocapitalization="never"
          />

          {!hasQuery && onLuckyPick && trailingAction ? (
            <Button
              action={onLuckyPick}
              modifiers={modifiers()
                .buttonStyle("plain")
                .accessibilityLabel("随心搜")}
            >
              <HStack
                spacing={4}
                modifiers={modifiers()
                  .padding({ horizontal: 8, vertical: 4 })
                  .background(isDark ? "rgba(255, 69, 58, 0.18)" : "rgba(255, 59, 48, 0.10)")
                  .clipShape("capsule")
                  .contentShape("capsule")}
              >
                <Image systemName="dice.fill" font="caption2" foregroundStyle={ACCENT} />
                <Text font="caption2" bold foregroundStyle={ACCENT}>
                  随心搜
                </Text>
              </HStack>
            </Button>
          ) : null}

          {searching ? (
            <StatusPill
              text="搜索中"
              foreground={ACCENT}
              pillBackground={isDark ? "rgba(255, 69, 58, 0.22)" : "rgba(255, 59, 48, 0.12)"}
            />
          ) : null}

          {keyword.length > 0 ? (
            <Button
              action={onClearKeyword}
              modifiers={modifiers()
                .buttonStyle("plain")
                .accessibilityLabel("清空搜索词")}
            >
              <HStack modifiers={modifiers().frame({ width: 24, height: 24 }).contentShape("circle")}>
                <Image systemName="xmark.circle.fill" font="subheadline" foregroundStyle="tertiaryLabel" />
              </HStack>
            </Button>
          ) : null}
        </HStack>
      </BorderedCard>
    </VStack>
  )
}

export function SearchErrorCard({
  message,
  isDark,
  onRetry,
}: {
  message: string
  isDark: boolean
  onRetry: () => void
}) {
  return (
    <BorderedCard
      borderColor={isDark ? "rgba(255, 159, 10, 0.36)" : "rgba(255, 149, 0, 0.28)"}
      surfaceColor={isDark ? "#261E14" : "#FFF8EE"}
      contentPadding={14}
      spacing={10}
    >
      <HStack spacing={8} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
        <Image systemName="exclamationmark.triangle.fill" font="subheadline" foregroundStyle="systemOrange" />
        <Text font="subheadline" bold foregroundStyle="label" lineLimit={1}>
          搜索请求未完成
        </Text>
        <Spacer />
        <Button action={onRetry} modifiers={modifiers().buttonStyle("plain")}>
          <HStack
            spacing={4}
            modifiers={modifiers()
              .padding({ horizontal: 10, vertical: 5 })
              .background("systemOrange")
              .clipShape("capsule")}
          >
            <Image systemName="arrow.clockwise" font="caption2" bold foregroundStyle="white" />
            <Text font="caption2" bold foregroundStyle="white">
              重试
            </Text>
          </HStack>
        </Button>
      </HStack>
      <Text font="caption" foregroundStyle="secondaryLabel" lineLimit={2}>
        {message}
      </Text>
    </BorderedCard>
  )
}

export function SearchSkeletonView() {
  const contentWidth = getSettingsContentWidth()
  return (
    <VStack
      alignment="center"
      spacing={14}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
    >

      <HStack
        spacing={14}
        modifiers={modifiers()
          .padding(14)
          .frame({ width: contentWidth, height: 92, alignment: "leading" })
          .background("secondarySystemBackground")
          .clipShape({ type: "rect", cornerRadius: SEARCH_CARD_RADIUS, style: "continuous" })}
      >
        <HStack
          modifiers={modifiers()
            .frame({ width: 64, height: 64 })
            .background("tertiarySystemBackground")
            .clipShape({ type: "rect", cornerRadius: 14, style: "continuous" })}
        />
        <VStack alignment="leading" spacing={8} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
          <HStack
            modifiers={modifiers()
              .frame({ width: 62, height: 14 })
              .background("tertiarySystemBackground")
              .clipShape("capsule")}
          />
          <HStack
            modifiers={modifiers()
              .frame({ width: 150, height: 18 })
              .background("tertiarySystemBackground")
              .clipShape("capsule")}
          />
          <HStack
            modifiers={modifiers()
              .frame({ width: 108, height: 12 })
              .background("tertiarySystemBackground")
              .clipShape("capsule")}
          />
        </VStack>
      </HStack>

      {[0, 1, 2, 3, 4].map(idx => (
        <HStack
          key={`sk-row-${idx}`}
          spacing={12}
          modifiers={modifiers()
            .padding(12)
            .frame({ width: contentWidth, height: 72, alignment: "leading" })
            .background("secondarySystemBackground")
            .clipShape({ type: "rect", cornerRadius: 16, style: "continuous" })}
        >
          <HStack
            modifiers={modifiers()
              .frame({ width: 48, height: 48 })
              .background("tertiarySystemBackground")
              .clipShape({ type: "rect", cornerRadius: 10, style: "continuous" })}
          />
          <VStack alignment="leading" spacing={7} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
            <HStack
              modifiers={modifiers()
                .frame({ width: idx % 2 === 0 ? 156 : 124, height: 14 })
                .background("tertiarySystemBackground")
                .clipShape("capsule")}
            />
            <HStack
              modifiers={modifiers()
                .frame({ width: idx % 2 === 0 ? 104 : 88, height: 11 })
                .background("tertiarySystemBackground")
                .clipShape("capsule")}
            />
          </VStack>
        </HStack>
      ))}
    </VStack>
  )
}
