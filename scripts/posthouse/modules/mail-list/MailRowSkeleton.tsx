import { Circle, HStack, RoundedRectangle, Spacer, VStack } from "scripting"

const SKELETON_PRESETS = [
  { senderWidth: 105, dateWidth: 42, subjectWidth: 190, snippet2Width: 160 },
  { senderWidth: 130, dateWidth: 36, subjectWidth: 155, snippet2Width: 220 },
  { senderWidth: 90, dateWidth: 48, subjectWidth: 215, snippet2Width: 135 },
  { senderWidth: 115, dateWidth: 40, subjectWidth: 175, snippet2Width: 185 },
  { senderWidth: 100, dateWidth: 44, subjectWidth: 200, snippet2Width: 145 },
  { senderWidth: 125, dateWidth: 38, subjectWidth: 165, snippet2Width: 205 },
  { senderWidth: 95, dateWidth: 46, subjectWidth: 210, snippet2Width: 150 },
]

export type MailRowSkeletonProps = {
  senderWidth?: number
  dateWidth?: number
  subjectWidth?: number
  snippet2Width?: number
}

export function MailRowSkeleton({
  senderWidth = 105,
  dateWidth = 42,
  subjectWidth = 190,
  snippet2Width = 160,
}: MailRowSkeletonProps) {
  return (
    <HStack spacing={12} alignment="top" padding={{ vertical: 4 }}>
      <Circle
        fill="quaternarySystemFill"
        frame={{ width: 36, height: 36 }}
      />

      <VStack alignment="leading" spacing={7} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        <HStack>
          <RoundedRectangle
            cornerRadius={4}
            fill="quaternarySystemFill"
            frame={{ width: senderWidth, height: 13 }}
          />
          <Spacer />
          <RoundedRectangle
            cornerRadius={3}
            fill="quaternarySystemFill"
            frame={{ width: dateWidth, height: 11 }}
          />
        </HStack>

        <RoundedRectangle
          cornerRadius={4}
          fill="quaternarySystemFill"
          frame={{ width: subjectWidth, height: 13 }}
        />

        <VStack alignment="leading" spacing={4}>
          <RoundedRectangle
            cornerRadius={3}
            fill="quaternarySystemFill"
            frame={{ maxWidth: "infinity", height: 10 }}
          />
          <RoundedRectangle
            cornerRadius={3}
            fill="quaternarySystemFill"
            frame={{ width: snippet2Width, height: 10 }}
          />
        </VStack>
      </VStack>
    </HStack>
  )
}

export function MailListSkeleton({ count = 7 }: { count?: number }) {
  return (
    <>
      {Array.from({ length: count }).map((_, index) => {
        const preset = SKELETON_PRESETS[index % SKELETON_PRESETS.length]
        return <MailRowSkeleton key={index} {...preset} />
      })}
    </>
  )
}

export default function MailListSkeletonPreview() {
  return (
    <VStack frame={{ maxWidth: "infinity", maxHeight: "infinity" }}>
      <MailListSkeleton count={7} />
    </VStack>
  )
}
