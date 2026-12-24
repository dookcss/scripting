import {
  Button,
  HStack,
  Image,
  Navigation,
  ScrollView,
  Spacer,
  Text,
  VStack,
  modifiers,
} from "scripting"
import type { Color } from "scripting"
import type { FollowedItem } from "../../core/api"
import { PlaylistView } from "../PlaylistView"
import { LOGIN_EXPIRED_PROMPT } from "../request-feedback"
import { SingerView } from "../SingerView"
import {
  getSettingsContentWidth,
  splitColumns,
} from "../settings/settings-layout"
import {
  BorderedCard,
  StatusPill,
} from "../settings/SettingsPrimitives"

export const LIBRARY_CARD_RADIUS = 20

export function openPlaylistSheet(item: {
  dissid: string
  name: string
  coverUrl?: string
}): void {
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

export function openFollowedTarget(item: FollowedItem): void {
  const isSinger = item.singerId > 0 && item.singerMid !== ""
  if (!isSinger) {
    void Dialog.alert({
      title: item.name || "该用户",
      message: "这是你关注的好友账号，没有公开歌手主页。",
    })
    return
  }
  Navigation.present({
    element: (
      <SingerView
        singer={{
          singerId: item.singerId,
          singerMid: item.singerMid,
          singerName: item.name,
          singerPic: item.avatarUrl,
        }}
      />
    ),
    modalPresentationStyle: "pageSheet",
  })
}

export function libraryBorderColor(isDark: boolean): Color {
  return isDark ? "rgba(255, 255, 255, 0.10)" : "rgba(0, 0, 0, 0.06)"
}

export function LibrarySectionHeader({
  icon,
  title,
  count,
  trailing,
}: {
  icon: string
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
      <Image systemName={icon} font="subheadline" bold foregroundStyle="secondaryLabel" />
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

export type LibrarySyncIssue = "loginExpired" | "retryable"

export function LibraryErrorBanner({
  issue,
  isDark,
  onRetry,
}: {
  issue: LibrarySyncIssue
  isDark: boolean
  onRetry: () => void
}) {
  if (issue === "loginExpired") {
    return (
      <Text
        font="subheadline"
        foregroundStyle="secondaryLabel"
        modifiers={modifiers().frame({ width: getSettingsContentWidth(), alignment: "leading" })}
      >
        {LOGIN_EXPIRED_PROMPT}
      </Text>
    )
  }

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
          资料库暂未完全同步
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
        请检查网络后重试。已加载的内容会保留。
      </Text>
    </BorderedCard>
  )
}

function SkeletonPill({ width, height = 12 }: { width: number; height?: number }) {
  return (
    <HStack
      modifiers={modifiers()
        .frame({ width, height })
        .background("tertiarySystemFill")
        .clipShape({ type: "rect", cornerRadius: height / 2, style: "continuous" })}
    />
  )
}

function SkeletonBlock({ width, height, radius }: { width: number; height: number; radius: number }) {
  return (
    <HStack
      modifiers={modifiers()
        .frame({ width, height })
        .background("tertiarySystemFill")
        .clipShape({ type: "rect", cornerRadius: radius, style: "continuous" })}
    />
  )
}

function SkeletonSectionHeader({
  titleWidth,
  trailing,
}: {
  titleWidth: number
  trailing: { width: number; height: number }[]
}) {
  return (
    <HStack
      spacing={8}
      modifiers={modifiers().frame({ width: getSettingsContentWidth(), alignment: "leading" })}
    >
      <SkeletonBlock width={18} height={18} radius={5} />
      <SkeletonPill width={titleWidth} height={18} />
      <SkeletonPill width={26} height={15} />
      <Spacer />
      {trailing.map((item, idx) => (
        <SkeletonPill key={`sk-trailing-${idx}`} width={item.width} height={item.height} />
      ))}
    </HStack>
  )
}

export function LibrarySkeletonView() {
  const contentWidth = getSettingsContentWidth()
  const innerWidth = Math.max(120, contentWidth - 2)
  const scopeGrid = splitColumns(contentWidth, 3, 8)
  const cardGrid = splitColumns(contentWidth, 2, 10)
  const cardInner = Math.max(100, cardGrid.itemWidth - 2)
  const coverSize = Math.max(84, cardInner - 16)

  return (
    <VStack
      alignment="center"
      spacing={22}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
    >
      <VStack
        alignment="center"
        spacing={0}
        modifiers={modifiers()
          .padding(1)
          .background("tertiarySystemFill")
          .clipShape({ type: "rect", cornerRadius: 24, style: "continuous" })}
      >
        <VStack
          alignment="leading"
          spacing={14}
          modifiers={modifiers()
            .padding(16)
            .frame({ width: innerWidth, alignment: "leading" })
            .background("secondarySystemBackground")
            .clipShape({ type: "rect", cornerRadius: 23, style: "continuous" })}
        >
          <HStack spacing={16} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
            <SkeletonBlock width={94} height={94} radius={16} />
            <VStack
              alignment="leading"
              spacing={6}
              modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
            >
              <SkeletonPill width={76} height={17} />
              <SkeletonPill width={134} height={20} />
              <SkeletonPill width={158} height={12} />
            </VStack>
          </HStack>

          <HStack spacing={8} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
            <SkeletonPill width={88} height={34} />
            <SkeletonPill width={96} height={34} />
            <Spacer />
            <SkeletonPill width={62} height={34} />
          </HStack>
        </VStack>
      </VStack>

      <VStack alignment="center" spacing={12} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
        <SkeletonSectionHeader titleWidth={92} trailing={[{ width: 64, height: 16 }]} />
        <ScrollView
          axes="horizontal"
          scrollIndicator="hidden"
          modifiers={modifiers().frame({ width: contentWidth })}
        >
          <HStack spacing={10} alignment="top">
            {[0, 1, 2, 3].map(idx => (
              <VStack
                key={`sk-artist-${idx}`}
                alignment="center"
                spacing={8}
                modifiers={modifiers()
                  .padding({ horizontal: 10, vertical: 12 })
                  .frame({ width: 98, height: 124, alignment: "center" })
                  .background("secondarySystemBackground")
                  .clipShape({ type: "rect", cornerRadius: 17, style: "continuous" })}
              >
                <SkeletonBlock width={64} height={64} radius={32} />
                <SkeletonPill width={58} height={11} />
                <SkeletonPill width={44} height={9} />
              </VStack>
            ))}
          </HStack>
        </ScrollView>
      </VStack>

      <VStack alignment="center" spacing={12} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
        <SkeletonSectionHeader
          titleWidth={82}
          trailing={[
            { width: 58, height: 24 },
            { width: 30, height: 28 },
          ]}
        />

        <HStack spacing={scopeGrid.gap} modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}>
          {[0, 1, 2].map(idx => (
            <SkeletonPill key={`sk-scope-${idx}`} width={scopeGrid.itemWidth} height={34} />
          ))}
        </HStack>

        <HStack
          spacing={8}
          modifiers={modifiers()
            .padding({ horizontal: 12, vertical: 8 })
            .frame({ width: contentWidth, height: 37, alignment: "leading" })
            .background("secondarySystemBackground")
            .clipShape({ type: "rect", cornerRadius: 12, style: "continuous" })}
        >
          <SkeletonBlock width={16} height={16} radius={8} />
          <SkeletonPill width={136} height={11} />
        </HStack>

        {[0, 1, 2].map(rowIdx => (
          <HStack
            key={`sk-row-${rowIdx}`}
            spacing={cardGrid.gap}
            alignment="top"
            modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
          >
            {[0, 1].map(colIdx => (
              <VStack
                key={`sk-card-${rowIdx}-${colIdx}`}
                alignment="leading"
                spacing={8}
                modifiers={modifiers()
                  .padding(8)
                  .frame({ width: cardInner, alignment: "topLeading" })
                  .background("secondarySystemBackground")
                  .clipShape({ type: "rect", cornerRadius: 19, style: "continuous" })}
              >
                <SkeletonBlock width={coverSize} height={coverSize} radius={14} />
                <VStack
                  alignment="leading"
                  spacing={4}
                  modifiers={modifiers().frame({ width: coverSize, alignment: "leading" })}
                >
                  <SkeletonPill width={Math.round(coverSize * 0.76)} height={15} />
                  <SkeletonPill width={Math.round(coverSize * 0.48)} height={15} />
                  <HStack spacing={4} modifiers={modifiers().frame({ width: coverSize, alignment: "leading" })}>
                    <SkeletonPill width={44} height={11} />
                    <Spacer minLength={0} />
                    <SkeletonPill width={36} height={11} />
                  </HStack>
                </VStack>
              </VStack>
            ))}
          </HStack>
        ))}
      </VStack>
    </VStack>
  )
}
