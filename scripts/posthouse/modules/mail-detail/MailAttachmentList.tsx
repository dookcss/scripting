import { HStack, Image, ProgressView, ScrollView, Spacer, Text, VStack, useState } from "scripting"
import {
  TOOL_RAIL_CONTENT_RESERVE,
  formatBytes,
  resolveAttachmentGlyph,
} from "../../common"
import { ensureAttachmentPreviewPath } from "../../core"
import type { AttachmentScope, MailAttachment } from "../../core"

type MailAttachmentListProps = {
  attachments: MailAttachment[]
  scope?: AttachmentScope
  onResolveAttachment?: (
    attachment: MailAttachment,
    index: number,
  ) => Promise<MailAttachment | null>
}

const TRAILING_INSET = TOOL_RAIL_CONTENT_RESERVE

async function openQuickLookFile(filePath: string): Promise<void> {
  try {
    await QuickLook.previewURLs([filePath])
  } catch (error: unknown) {
    Dialog.alert({
      title: "预览失败",
      message: error instanceof Error ? error.message : String(error),
    })
  }
}

export function MailAttachmentList({
  attachments,
  scope,
  onResolveAttachment,
}: MailAttachmentListProps) {
  const [loadingIndex, setLoadingIndex] = useState<number | null>(null)

  if (attachments.length === 0) return null

  const handleTapAttachment = async (
    attachment: MailAttachment,
    index: number,
  ): Promise<void> => {
    if (loadingIndex !== null) return

    try {
      const localFilePath = await ensureAttachmentPreviewPath(
        attachment,
        scope,
        index,
        attachments,
      )
      if (localFilePath) {
        await openQuickLookFile(localFilePath)
        return
      }
    } catch (error: unknown) {
      Dialog.alert({
        title: "预览失败",
        message: error instanceof Error ? error.message : String(error),
      })
      return
    }

    if (!onResolveAttachment) {
      Dialog.alert({ title: "无法预览", message: "该附件内容为空" })
      return
    }

    setLoadingIndex(index)
    try {
      const resolved = await onResolveAttachment(attachment, index)
      if (!resolved) return
      const resolvedPath = await ensureAttachmentPreviewPath(
        resolved,
        scope,
        index,
        attachments,
      )
      if (!resolvedPath) {
        Dialog.alert({ title: "无法预览", message: "该附件内容为空" })
        return
      }
      await openQuickLookFile(resolvedPath)
    } catch (error: unknown) {
      Dialog.alert({
        title: "预览失败",
        message: error instanceof Error ? error.message : String(error),
      })
    } finally {
      setLoadingIndex(null)
    }
  }

  return (
    <VStack
      alignment="leading"
      spacing={8}
      padding={{ vertical: 12 }}
      background="systemGroupedBackground"
    >
      <HStack spacing={6} padding={{ horizontal: 16 }}>
        <Image systemName="paperclip" font={12} foregroundStyle="secondaryLabel" />
        <Text font={13} fontWeight="semibold" foregroundStyle="secondaryLabel">
          附件 {attachments.length} 个
        </Text>
        <Spacer />
        <Text font={11} foregroundStyle="tertiaryLabel">
          轻点卡片预览
        </Text>
      </HStack>

      <ScrollView axes="horizontal" scrollIndicator="hidden">
        <HStack spacing={10} padding={{ leading: 16, trailing: TRAILING_INSET }}>
          {attachments.map((attachment, index) => {
            const glyph = resolveAttachmentGlyph(attachment.filename)

            return (
              <HStack
                key={`${attachment.filename}-${index}`}
                spacing={10}
                alignment="center"
                padding={{ vertical: 9, horizontal: 12 }}
                background={{
                  style: "secondarySystemGroupedBackground",
                  shape: { type: "rect", cornerRadius: 12, style: "continuous" },
                }}
                shadow={{ color: "rgba(0,0,0,0.03)", radius: 6, x: 0, y: 2 }}
                onTapGesture={() => {
                  void handleTapAttachment(attachment, index)
                }}
              >
                <HStack
                  alignment="center"
                  frame={{ width: 30, height: 30 }}
                  background={{
                    style: "tertiarySystemGroupedBackground",
                    shape: { type: "rect", cornerRadius: 8, style: "continuous" },
                  }}
                >
                  {loadingIndex === index ? (
                    <ProgressView controlSize="mini" />
                  ) : (
                    <Image
                      systemName={glyph.systemImage}
                      font={14}
                      foregroundStyle={glyph.tint}
                    />
                  )}
                </HStack>

                <VStack alignment="leading" spacing={2} frame={{ maxWidth: 190, alignment: "leading" }}>
                  <Text font={13} fontWeight="medium" foregroundStyle="label" lineLimit={1}>
                    {attachment.filename}
                  </Text>
                  <Text font={11} foregroundStyle="secondaryLabel">
                    {loadingIndex === index ? "加载中…" : formatBytes(attachment.size)}
                  </Text>
                </VStack>
              </HStack>
            )
          })}
        </HStack>
      </ScrollView>
    </VStack>
  )
}
