import { Button, HStack, Image, Spacer, Text, VStack, useState } from "scripting"
import {
  AvatarBadge,
  TagBadge,
  formatAddressLabel,
  formatAddressList,
  formatAvatarChar,
  formatMailDateTime,
} from "../../common"
import type { MailMessageDetail } from "../../core"

type MailHeaderProps = {
  mail: MailMessageDetail
  translatedSubject: string | null
  showingTranslation: boolean
}

function formatReceiverSummary(mail: MailMessageDetail): string {
  const list = mail.to ?? []
  const first = formatAddressLabel(list[0])
  if (!first) return ""
  return list.length > 1 ? `${first}等 ${list.length} 人` : first
}

export function MailHeader({
  mail,
  translatedSubject,
  showingTranslation,
}: MailHeaderProps) {
  const [expanded, setExpanded] = useState(false)

  const subject =
    (showingTranslation ? translatedSubject : null) || mail.subject || "无主题"
  const senderLabel = formatAddressLabel(mail.from?.[0], "未知发件人")
  const senderAddress = mail.from?.[0]?.address?.trim() ?? ""
  const receiverSummary = formatReceiverSummary(mail)
  const hasCc = (mail.cc?.length ?? 0) > 0

  return (
    <VStack
      alignment="leading"
      spacing={12}
      padding={{ horizontal: 16, top: 12, bottom: 10 }}
      background="systemGroupedBackground"
    >
      <VStack
        alignment="leading"
        spacing={12}
        padding={14}
        frame={{ maxWidth: "infinity", alignment: "leading" }}
        background={{
          style: "secondarySystemGroupedBackground",
          shape: { type: "rect", cornerRadius: 16, style: "continuous" },
        }}
        shadow={{ color: "rgba(0,0,0,0.03)", radius: 8, x: 0, y: 2 }}
      >
        <HStack spacing={12} alignment="top">
          <Text font={19} fontWeight="bold" lineLimit={3} foregroundStyle="label">
            {subject}
          </Text>
          <Spacer />
          {showingTranslation ? <TagBadge text="已翻译" tone="info" /> : null}
          {mail.flagged ? (
            <Image systemName="star.fill" font={15} foregroundStyle="systemOrange" />
          ) : null}
        </HStack>

        <HStack spacing={11} alignment="center">
          <AvatarBadge text={formatAvatarChar(mail.from?.[0])} size={40} />

          <VStack alignment="leading" spacing={2} frame={{ maxWidth: "infinity", alignment: "leading" }}>
            <HStack spacing={6} alignment="center">
              <Text font={15} fontWeight="semibold" foregroundStyle="label" lineLimit={1}>
                {senderLabel}
              </Text>
              <Spacer />
              <Text font={12} foregroundStyle="tertiaryLabel" lineLimit={1}>
                {mail.date ? formatMailDateTime(mail.date) : ""}
              </Text>
            </HStack>

            <HStack spacing={6} alignment="center">
              <Text font={12} foregroundStyle="secondaryLabel" lineLimit={1}>
                {receiverSummary ? `发至 ${receiverSummary}` : senderAddress}
              </Text>
              <Spacer />
              <HStack buttonStyle="borderless">
                <Button action={() => setExpanded(prev => !prev)}>
                  <Text font={12} foregroundStyle="systemBlue">
                    {expanded ? "收起" : "详情"}
                  </Text>
                </Button>
              </HStack>
            </HStack>
          </VStack>
        </HStack>

        {expanded ? (
          <VStack
            alignment="leading"
            spacing={5}
            padding={10}
            frame={{ maxWidth: "infinity", alignment: "leading" }}
            background={{
              style: "tertiarySystemGroupedBackground",
              shape: { type: "rect", cornerRadius: 10, style: "continuous" },
            }}
          >
            {senderAddress ? (
              <Text font={12} foregroundStyle="secondaryLabel" textSelection={true}>
                发件人：{senderLabel !== senderAddress ? `${senderLabel} <${senderAddress}>` : senderAddress}
              </Text>
            ) : null}
            {(mail.to?.length ?? 0) > 0 ? (
              <Text font={12} foregroundStyle="secondaryLabel" textSelection={true}>
                收件人：{formatAddressList(mail.to)}
              </Text>
            ) : null}
            {hasCc ? (
              <Text font={12} foregroundStyle="secondaryLabel" textSelection={true}>
                抄送：{formatAddressList(mail.cc)}
              </Text>
            ) : null}
            {mail.date ? (
              <Text font={12} foregroundStyle="tertiaryLabel">
                时间：{formatMailDateTime(mail.date)}
              </Text>
            ) : null}
          </VStack>
        ) : null}
      </VStack>
    </VStack>
  )
}
