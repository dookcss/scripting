import { HStack, Spacer, Text, VStack, useEffect, useState } from "scripting"

export function SkeletonBlock({
  width,
  height,
  cornerRadius = 4,
}: {
  width?: number | "infinity"
  height: number
  cornerRadius?: number
}) {
  return (
    <VStack
      frame={{
        ...(width === "infinity" ? { maxWidth: "infinity" } : { width: width ?? 60 }),
        height,
      }}
      background="tertiarySystemFill"
      clipShape={{ type: "rect", cornerRadius }}
    />
  )
}

export function TrackRowSkeleton({ titleWidth = 140 }: { titleWidth?: number }) {
  return (
    <HStack spacing={12} padding={{ vertical: 8, horizontal: 16 }}>

      <SkeletonBlock width={44} height={44} cornerRadius={6} />

      <VStack alignment="leading" spacing={6} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        <SkeletonBlock width={titleWidth} height={13} cornerRadius={4} />
        <SkeletonBlock width={Math.round(titleWidth * 0.55)} height={10} cornerRadius={3} />
      </VStack>

      <Spacer />

      <HStack spacing={16}>
        <SkeletonBlock width={16} height={16} cornerRadius={8} />
        <SkeletonBlock width={16} height={16} cornerRadius={8} />
        <SkeletonBlock width={16} height={16} cornerRadius={8} />
      </HStack>
    </HStack>
  )
}

export function TrackListSkeleton({
  title,
  hasRankBadge = false,
  paddingBottom = 110,
}: {
  title?: string
  hasRankBadge?: boolean
  paddingBottom?: number
}) {
  const [pulse, setPulse] = useState(false)

  useEffect(() => {
    setPulse(true)
  }, [])

  const widths = [160, 110, 140, 175, 125, 150, 130, 165]

  return (
    <VStack
      spacing={8}
      padding={{ top: 4, bottom: paddingBottom }}
      opacity={pulse ? 0.55 : 1.0}
      animation={{
        animation: Animation.smooth({ duration: 1.0 }).repeatForever(true),
        value: pulse,
      }}
    >

      <HStack padding={{ horizontal: 16, vertical: 8 }} spacing={10}>
        {title ? (
          <HStack spacing={6} frame={{ maxWidth: "infinity", alignment: "leading" }}>
            {hasRankBadge ? (
              <SkeletonBlock width={14} height={14} cornerRadius={3} />
            ) : null}
            <Text
              font={hasRankBadge ? "subheadline" : "headline"}
              fontWeight={hasRankBadge ? "medium" : "bold"}
              lineLimit={1}
              foregroundStyle={hasRankBadge ? "secondaryLabel" : "label"}
            >
              {title}
            </Text>
          </HStack>
        ) : (
          <SkeletonBlock width={120} height={20} cornerRadius={4} />
        )}
        <SkeletonBlock width={hasRankBadge ? 70 : 78} height={26} cornerRadius={13} />
      </HStack>

      <VStack spacing={0}>
        {widths.map((w, i) => (
          <HStack key={i} spacing={0}>
            {hasRankBadge ? (
              <VStack frame={{ width: 34 }} alignment="center" padding={{ horizontal: 8 }}>
                <SkeletonBlock width={16} height={18} cornerRadius={3} />
              </VStack>
            ) : null}
            <VStack frame={{ maxWidth: "infinity" }}>
              <TrackRowSkeleton titleWidth={w} />
            </VStack>
          </HStack>
        ))}
      </VStack>
    </VStack>
  )
}
