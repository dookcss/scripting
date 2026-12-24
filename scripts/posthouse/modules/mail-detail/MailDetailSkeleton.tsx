import {
  Circle,
  Divider,
  HStack,
  RoundedRectangle,
  Spacer,
  VStack,
} from "scripting"

export function MailDetailSkeleton() {
  return (
    <VStack
      alignment="leading"
      spacing={0}
      background="systemBackground"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
    >

      <VStack
        alignment="leading"
        spacing={12}
        padding={{ top: 16, horizontal: 16, bottom: 8 }}
      >

        <RoundedRectangle
          cornerRadius={4}
          fill="quaternarySystemFill"
          frame={{ width: 220, height: 22 }}
        />

        <HStack spacing={12} alignment="center">

          <Circle fill="quaternarySystemFill" frame={{ width: 40, height: 40 }} />

          <VStack alignment="leading" spacing={4}>
            <RoundedRectangle
              cornerRadius={3}
              fill="quaternarySystemFill"
              frame={{ width: 100, height: 14 }}
            />
            <RoundedRectangle
              cornerRadius={3}
              fill="quaternarySystemFill"
              frame={{ width: 150, height: 11 }}
            />
          </VStack>

          <Spacer />

          <RoundedRectangle
            cornerRadius={3}
            fill="quaternarySystemFill"
            frame={{ width: 36, height: 11 }}
          />
        </HStack>
      </VStack>

      <Divider />

      <VStack
        alignment="leading"
        spacing={16}
        padding={{ top: 16, horizontal: 16, bottom: 16 }}
      >

        <VStack alignment="leading" spacing={7}>
          <RoundedRectangle
            cornerRadius={3}
            fill="quaternarySystemFill"
            frame={{ maxWidth: "infinity", height: 12 }}
          />
          <RoundedRectangle
            cornerRadius={3}
            fill="quaternarySystemFill"
            frame={{ maxWidth: "infinity", height: 12 }}
          />
          <RoundedRectangle
            cornerRadius={3}
            fill="quaternarySystemFill"
            frame={{ width: 240, height: 12 }}
          />
        </VStack>

        <VStack alignment="leading" spacing={7}>
          <RoundedRectangle
            cornerRadius={3}
            fill="quaternarySystemFill"
            frame={{ maxWidth: "infinity", height: 12 }}
          />
          <RoundedRectangle
            cornerRadius={3}
            fill="quaternarySystemFill"
            frame={{ maxWidth: "infinity", height: 12 }}
          />
          <RoundedRectangle
            cornerRadius={3}
            fill="quaternarySystemFill"
            frame={{ width: 280, height: 12 }}
          />
          <RoundedRectangle
            cornerRadius={3}
            fill="quaternarySystemFill"
            frame={{ width: 130, height: 12 }}
          />
        </VStack>

        <VStack alignment="leading" spacing={7}>
          <RoundedRectangle
            cornerRadius={3}
            fill="quaternarySystemFill"
            frame={{ maxWidth: "infinity", height: 12 }}
          />
          <RoundedRectangle
            cornerRadius={3}
            fill="quaternarySystemFill"
            frame={{ width: 180, height: 12 }}
          />
        </VStack>
      </VStack>

      <Spacer />
    </VStack>
  )
}

export default function MailDetailSkeletonPreview() {
  return (
    <VStack
      navigationTitle="邮件正文"
      navigationBarTitleDisplayMode="inline"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
    >
      <MailDetailSkeleton />
    </VStack>
  )
}
