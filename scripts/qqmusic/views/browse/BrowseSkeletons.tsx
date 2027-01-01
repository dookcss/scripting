import { HStack, LazyVGrid, ScrollView, Spacer, Text, VStack, ZStack, modifiers } from "scripting"
import { getSettingsContentWidth } from "../settings/settings-layout"
import {
  HOT_PLAYLIST_GAP,
  HOT_PLAYLIST_LEAD_COVER,
  HOT_PLAYLIST_LEAD_PADDING,
  HOT_PLAYLIST_PREVIEW_COUNT,
  HOT_PLAYLIST_PREVIEW_WIDTH,
  HOT_PLAYLIST_ROW_GAP,
  getHotPlaylistGridLayout,
} from "./hot-playlist-layout"

const DAILY_COVER_SIZE = 86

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

function BrowseSkeletonHeader({ titleWidth, trailingWidth = 0 }: { titleWidth: number; trailingWidth?: number }) {
  return (
    <HStack
      spacing={8}
      modifiers={modifiers().frame({ width: getSettingsContentWidth(), alignment: "leading" })}
    >
      <SkeletonBlock width={18} height={18} radius={5} />
      <SkeletonPill width={titleWidth} height={18} />
      <Spacer />
      {trailingWidth > 0 ? <SkeletonPill width={trailingWidth} height={16} /> : null}
    </HStack>
  )
}

export function DailySpotlightSkeleton() {
  const contentWidth = getSettingsContentWidth()
  const innerWidth = Math.max(120, contentWidth - 2)

  return (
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
        <HStack spacing={14} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
          <SkeletonBlock width={DAILY_COVER_SIZE} height={DAILY_COVER_SIZE} radius={16} />
          <VStack
            alignment="leading"
            spacing={7}
            modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
          >
            <SkeletonPill width={68} height={19} />
            <SkeletonPill width={124} height={12} />
          </VStack>
        </HStack>

        <HStack spacing={10} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
          <SkeletonPill width={86} height={32} />
          <SkeletonPill width={94} height={32} />
          <Spacer />
        </HStack>

        <VStack alignment="leading" spacing={8} modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}>
          {[0, 1, 2].map(idx => (
            <HStack
              key={`sk-track-${idx}`}
              spacing={10}
              modifiers={modifiers()
                .padding({ horizontal: 10, vertical: 7 })
                .frame({ width: innerWidth - 32, height: 52, alignment: "leading" })
                .background("tertiarySystemFill")
                .clipShape({ type: "rect", cornerRadius: 12, style: "continuous" })}
            >
              <SkeletonBlock width={38} height={38} radius={8} />
              <VStack
                alignment="leading"
                spacing={5}
                modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
              >
                <SkeletonPill width={idx === 1 ? 118 : 146} height={12} />
                <SkeletonPill width={idx === 1 ? 72 : 92} height={10} />
              </VStack>
            </HStack>
          ))}
        </VStack>
      </VStack>
    </VStack>
  )
}

export function RecommendShelfSkeleton() {
  const contentWidth = getSettingsContentWidth()
  const columnWidth = Math.round(contentWidth * 0.9)
  const innerWidth = Math.max(180, columnWidth - 2)

  return (
    <VStack
      alignment="center"
      spacing={12}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
    >
      <HStack spacing={8} modifiers={modifiers().frame({ width: contentWidth, alignment: "leading" })}>
        <SkeletonPill width={112} height={19} />
        <SkeletonBlock width={28} height={28} radius={14} />
        <Spacer />
        <SkeletonPill width={78} height={26} />
      </HStack>

      <HStack modifiers={modifiers().frame({ width: contentWidth, alignment: "leading" })}>
        <VStack
          alignment="center"
          spacing={0}
          modifiers={modifiers()
            .padding(1)
            .background("tertiarySystemFill")
            .clipShape({ type: "rect", cornerRadius: 20, style: "continuous" })}
        >
          <VStack
            alignment="leading"
            spacing={10}
            modifiers={modifiers()
              .padding(12)
              .frame({ width: innerWidth, alignment: "leading" })
              .background("secondarySystemBackground")
              .clipShape({ type: "rect", cornerRadius: 19, style: "continuous" })}
          >
            {[0, 1, 2].map(idx => (
              <HStack key={`sk-shelf-${idx}`} spacing={10} modifiers={modifiers().frame({ alignment: "leading" })}>
                <SkeletonBlock width={52} height={52} radius={10} />
                <VStack alignment="leading" spacing={6} modifiers={modifiers().frame({ alignment: "leading" })}>
                  <SkeletonPill width={idx === 2 ? 96 : 132} height={12} />
                  <SkeletonPill width={68} height={10} />
                </VStack>
              </HStack>
            ))}
          </VStack>
        </VStack>
      </HStack>
    </VStack>
  )
}

export function HotPlaylistsSkeleton({ variant = "preview" }: { variant?: "preview" | "full" }) {
  const contentWidth = getSettingsContentWidth()
  const isPreview = variant === "preview"
  const grid = getHotPlaylistGridLayout(contentWidth)

  return (
    <VStack spacing={12} modifiers={modifiers().frame({ width: contentWidth })}>
      {!isPreview ? (
        <HStack spacing={8} modifiers={modifiers().frame({ width: contentWidth, alignment: "leading" })}>
          <SkeletonBlock width={18} height={18} radius={5} />
          <ZStack alignment="leading">
            <Text font="title3" bold modifiers={modifiers().opacity(0)}>热门歌单</Text>
            <SkeletonPill width={88} height={18} />
          </ZStack>
          <SkeletonPill width={28} height={22} />
          <Spacer />
        </HStack>
      ) : null}
      {!isPreview ? <LeadHotPlaylistSkeleton /> : null}
      {isPreview ? (
        <ScrollView axes="horizontal" scrollIndicator="hidden" modifiers={modifiers().frame({ width: contentWidth })}>
          <HStack spacing={HOT_PLAYLIST_GAP} alignment="top">
            {Array.from({ length: HOT_PLAYLIST_PREVIEW_COUNT }, (_, index) => (
              <HotPlaylistSkeletonTile key={`sk-hot-${index}`} tileWidth={HOT_PLAYLIST_PREVIEW_WIDTH} isPreview />
            ))}
          </HStack>
        </ScrollView>
      ) : (
        <LazyVGrid
          columns={Array.from({ length: grid.columns }, () => ({
            size: grid.itemWidth,
            spacing: grid.gap,
            alignment: "topLeading" as const,
          }))}
          spacing={HOT_PLAYLIST_ROW_GAP}
          alignment="leading"
          modifiers={modifiers().padding({ horizontal: grid.sideInset }).frame({ width: contentWidth })}
        >
          {Array.from({ length: grid.columns * 2 }, (_, index) => (
            <HotPlaylistSkeletonTile key={`sk-hot-${index}`} tileWidth={grid.itemWidth} />
          ))}
        </LazyVGrid>
      )}
    </VStack>
  )
}

function LeadHotPlaylistSkeleton() {
  const contentWidth = getSettingsContentWidth()
  const textWidth = contentWidth - 2 - HOT_PLAYLIST_LEAD_PADDING * 2 - HOT_PLAYLIST_LEAD_COVER - HOT_PLAYLIST_GAP * 2 - 28

  return (
    <HStack modifiers={modifiers()
      .padding(1)
      .background("tertiarySystemFill")
      .clipShape({ type: "rect", cornerRadius: 20, style: "continuous" })}
    >
      <HStack spacing={HOT_PLAYLIST_GAP} modifiers={modifiers()
        .padding(HOT_PLAYLIST_LEAD_PADDING)
        .frame({ width: contentWidth - 2, alignment: "leading" })
        .background("secondarySystemBackground")
        .clipShape({ type: "rect", cornerRadius: 19, style: "continuous" })}
      >
        <SkeletonBlock width={HOT_PLAYLIST_LEAD_COVER} height={HOT_PLAYLIST_LEAD_COVER} radius={14} />
        <VStack alignment="leading" spacing={8} modifiers={modifiers().frame({ width: textWidth, alignment: "leading" })}>
          <SkeletonPill width={Math.min(82, textWidth)} height={12} />
          <SkeletonPill width={textWidth} height={16} />
          <SkeletonPill width={textWidth * 0.7} height={12} />
        </VStack>
        <SkeletonBlock width={28} height={28} radius={14} />
      </HStack>
    </HStack>
  )
}

function HotPlaylistSkeletonTile({ tileWidth, isPreview = false }: { tileWidth: number; isPreview?: boolean }) {
  return (
    <VStack alignment="leading" spacing={6} modifiers={modifiers().frame({ width: tileWidth, alignment: "leading" })}>
      <SkeletonBlock width={tileWidth} height={tileWidth} radius={14} />
      <VStack alignment="leading" spacing={3}>
        <ZStack alignment="leading">
          <Text font="subheadline" bold lineLimit={isPreview ? 1 : { min: 2, max: 2, reservesSpace: true }}
            modifiers={modifiers().frame({ width: tileWidth, alignment: "leading" }).opacity(0)}
          >加载歌单</Text>
          <VStack alignment="leading" spacing={8}>
            <SkeletonPill width={tileWidth - 12} height={12} />
            {!isPreview ? <SkeletonPill width={tileWidth - 34} height={12} /> : null}
          </VStack>
        </ZStack>
        <ZStack alignment="leading">
          <Text font="caption2" modifiers={modifiers().opacity(0)}>播放量</Text>
          <SkeletonPill width={58} height={10} />
        </ZStack>
      </VStack>
    </VStack>
  )
}

export function SingersStageSkeleton({ count = 4 }: { count?: number }) {
  const contentWidth = getSettingsContentWidth()

  return (
    <VStack
      alignment="center"
      spacing={12}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
    >
      <BrowseSkeletonHeader titleWidth={78} />

      <ScrollView
        axes="horizontal"
        scrollIndicator="hidden"
        modifiers={modifiers().frame({ width: contentWidth })}
      >
        <HStack spacing={10} alignment="top">
          {Array.from({ length: count }).map((_, idx) => (
            <VStack
              key={`sk-singer-${idx}`}
              alignment="center"
              spacing={8}
              modifiers={modifiers()
                .padding({ horizontal: 10, vertical: 12 })
                .frame({ width: 96, alignment: "center" })
                .background("secondarySystemBackground")
                .clipShape({ type: "rect", cornerRadius: 17, style: "continuous" })}
            >
              <SkeletonBlock width={64} height={64} radius={32} />
              <SkeletonPill width={idx % 2 === 0 ? 62 : 48} height={11} />
            </VStack>
          ))}
        </HStack>
      </ScrollView>
    </VStack>
  )
}

export function ToplistDirectorySkeleton() {
  const contentWidth = getSettingsContentWidth()

  return (
    <VStack
      alignment="center"
      spacing={12}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
    >
      <HStack spacing={8} modifiers={modifiers().frame({ width: contentWidth, alignment: "leading" })}>
        {[74, 62, 68].map((width, idx) => (
          <SkeletonPill key={`sk-group-${idx}`} width={width} height={30} />
        ))}
        <Spacer />
      </HStack>

      {[0, 1, 2].map(idx => (
        <HStack
          key={`sk-toplist-${idx}`}
          spacing={12}
          modifiers={modifiers()
            .padding(12)
            .frame({ width: contentWidth, alignment: "leading" })
            .background("secondarySystemBackground")
            .clipShape({ type: "rect", cornerRadius: 20, style: "continuous" })}
        >
          <SkeletonBlock width={72} height={72} radius={14} />
          <VStack
            alignment="leading"
            spacing={6}
            modifiers={modifiers().frame({ maxWidth: "infinity", alignment: "leading" })}
          >
            <SkeletonPill width={idx === 1 ? 88 : 118} height={13} />
            <SkeletonPill width={148} height={10} />
            <SkeletonPill width={132} height={10} />
            <SkeletonPill width={104} height={10} />
          </VStack>
        </HStack>
      ))}
    </VStack>
  )
}
