import { HStack, ScrollView, Spacer, VStack, modifiers } from "scripting"
import { getSettingsContentWidth } from "../settings/settings-layout"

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

export function HotPlaylistsSkeleton({ tileWidth = 108, count = 4 }: { tileWidth?: number; count?: number }) {
  const contentWidth = getSettingsContentWidth()

  return (
    <VStack
      alignment="center"
      spacing={12}
      modifiers={modifiers().frame({ width: contentWidth, alignment: "center" })}
    >
      <BrowseSkeletonHeader titleWidth={88} />

      <ScrollView
        axes="horizontal"
        scrollIndicator="hidden"
        modifiers={modifiers().frame({ width: contentWidth })}
      >
        <HStack spacing={12} alignment="top">
          {Array.from({ length: count }).map((_, idx) => (
            <VStack
              key={`sk-hot-${idx}`}
              alignment="leading"
              spacing={6}
              modifiers={modifiers().frame({ width: tileWidth, alignment: "leading" })}
            >
              <SkeletonBlock width={tileWidth} height={tileWidth} radius={14} />
              <SkeletonPill width={idx % 2 === 0 ? tileWidth - 12 : tileWidth - 34} height={12} />
              <SkeletonPill width={58} height={10} />
            </VStack>
          ))}
        </HStack>
      </ScrollView>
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
