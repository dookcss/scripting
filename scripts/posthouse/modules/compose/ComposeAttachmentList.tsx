import { Button, HStack, Image, ProgressView, ScrollView, Spacer, Text, VStack } from "scripting"
import { resolveAttachmentGlyph } from "../../common"
import { MAX_TOTAL_ATTACHMENT_BYTES } from "./attachmentService"
import type { PendingAttachment } from "./attachmentService"

type ComposeAttachmentListProps = {
  attachments: PendingAttachment[]
  totalBytes: number
  totalLabel: string
  overLimit: boolean
  onRemove: (index: number) => void
}

const SHOW_QUOTA_BAR_THRESHOLD = 5 * 1024 * 1024

export function ComposeAttachmentList({
  attachments,
  totalBytes,
  totalLabel,
  overLimit,
  onRemove,
}: ComposeAttachmentListProps) {
  if (attachments.length === 0) return null

  const showQuotaBar = totalBytes >= SHOW_QUOTA_BAR_THRESHOLD || overLimit
  const ratio = Math.min(1, totalBytes / MAX_TOTAL_ATTACHMENT_BYTES)

  return (
    <VStack alignment="leading" spacing={8}>
      <HStack spacing={6} alignment="center" padding={{ horizontal: 16 }}>
        <Image
          systemName="paperclip"
          font={12}
          foregroundStyle={overLimit ? "systemRed" : "secondaryLabel"}
        />
        <Text
          font={12}
          fontWeight="medium"
          foregroundStyle={overLimit ? "systemRed" : "secondaryLabel"}
        >
          {showQuotaBar
            ? `${attachments.length} 个附件 · ${totalLabel} / 25 MB`
            : `${attachments.length} 个附件 · ${totalLabel}`}
        </Text>
        <Spacer />
        {overLimit ? (
          <Text font={11} fontWeight="semibold" foregroundStyle="systemRed">
            已超 25 MB 上限
          </Text>
        ) : null}
      </HStack>

      {showQuotaBar ? (
        <VStack padding={{ horizontal: 16 }}>
          <ProgressView
            value={ratio}
            total={1}
            tint={overLimit ? "systemRed" : "systemOrange"}
          />
        </VStack>
      ) : null}

      <ScrollView axes="horizontal" scrollIndicator="hidden">
        <HStack spacing={8} padding={{ horizontal: 16, vertical: 2 }}>
          {attachments.map((attachment, index) => {
            const glyph = resolveAttachmentGlyph(attachment.name)

            return (
              <HStack
                key={`${attachment.path}-${index}`}
                spacing={9}
                alignment="center"
                padding={{ horizontal: 10, vertical: 8 }}
                background={{
                  style: "tertiarySystemGroupedBackground",
                  shape: { type: "rect", cornerRadius: 12, style: "continuous" },
                }}
              >
                <HStack
                  alignment="center"
                  frame={{ width: 28, height: 28 }}
                  background={{
                    style: "secondarySystemGroupedBackground",
                    shape: { type: "rect", cornerRadius: 8, style: "continuous" },
                  }}
                >
                  <Image
                    systemName={glyph.systemImage}
                    font={14}
                    foregroundStyle={glyph.tint}
                  />
                </HStack>

                <VStack
                  alignment="leading"
                  spacing={1}
                  frame={{ maxWidth: 210, alignment: "leading" }}
                >
                  <Text font={13} fontWeight="medium" lineLimit={1}>
                    {attachment.name}
                  </Text>
                  <Text font={11} foregroundStyle="secondaryLabel">
                    {attachment.sizeLabel}
                  </Text>
                </VStack>

                <HStack buttonStyle="borderless">
                  <Button
                    accessibilityLabel={`移除附件 ${attachment.name}`}
                    action={() => onRemove(index)}
                  >
                    <Image
                      systemName="xmark.circle.fill"
                      font={15}
                      foregroundStyle="tertiaryLabel"
                    />
                  </Button>
                </HStack>
              </HStack>
            )
          })}
        </HStack>
      </ScrollView>
    </VStack>
  )
}
