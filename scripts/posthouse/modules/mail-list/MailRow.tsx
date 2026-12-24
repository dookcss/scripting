import { HStack, Image, Spacer, Text, VStack } from "scripting"
import {
  AvatarBadge,
  avatarInitial,
  formatAddressLabel,
  formatMailDate,
} from "../../common"
import type { MailMessageSummary } from "../../core"

type MailRowProps = {
  message: MailMessageSummary
  selecting: boolean
  selected: boolean
}

export function MailRow({ message, selecting, selected }: MailRowProps) {
  const sender = formatAddressLabel(message.from?.[0], "未知发件人")
  const snippet = message.snippet?.trim() ?? ""
  const unread = !message.seen

  return (
    <HStack spacing={12} alignment="top" padding={{ vertical: 4 }}>
      {selecting ? (
        <VStack
          alignment="center"
          frame={{ width: 38, height: 38 }}
        >
          <Image
            systemName={selected ? "checkmark.circle.fill" : "circle"}
            font={24}
            foregroundStyle={selected ? "systemBlue" : "tertiaryLabel"}
          />
        </VStack>
      ) : (
        <VStack
          alignment="center"
          frame={{ width: 38, height: 38 }}
          overlay={
            unread
              ? {
                  alignment: "topTrailing",
                  content: (
                    <Image
                      systemName="circle.fill"
                      font={10}
                      foregroundStyle="systemBlue"
                      background={{
                        style: "secondarySystemGroupedBackground",
                        shape: { type: "capsule", style: "continuous" },
                      }}
                    />
                  ),
                }
              : undefined
          }
        >
          <AvatarBadge text={avatarInitial(sender)} size={36} />
        </VStack>
      )}

      <VStack alignment="leading" spacing={4} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        <HStack spacing={8} alignment="center">
          <Text
            font={15}
            fontWeight={unread ? "bold" : "semibold"}
            foregroundStyle="label"
            lineLimit={1}
          >
            {sender}
          </Text>
          <Spacer />
          <Text
            font={12}
            fontWeight={unread ? "medium" : "regular"}
            foregroundStyle={unread ? "systemBlue" : "tertiaryLabel"}
            lineLimit={1}
          >
            {formatMailDate(message.date)}
          </Text>
        </HStack>

        <HStack spacing={6} alignment="center">
          <Text
            font={14}
            fontWeight={unread ? "semibold" : "regular"}
            foregroundStyle={unread ? "label" : "secondaryLabel"}
            lineLimit={1}
          >
            {message.subject || "无主题"}
          </Text>
          <Spacer />
          {message.flagged ? (
            <Image systemName="star.fill" font={12} foregroundStyle="systemOrange" />
          ) : null}
          {message.hasAttachment ? (
            <Image systemName="paperclip" font={12} foregroundStyle="tertiaryLabel" />
          ) : null}
        </HStack>

        {snippet ? (
          <Text font={13} foregroundStyle="secondaryLabel" lineLimit={2}>
            {snippet}
          </Text>
        ) : null}
      </VStack>
    </HStack>
  )
}
