import {
  Button,
  Group,
  HStack,
  Image,
  Menu,
  ProgressView,
  Spacer,
  Text,
  VStack,
  useState,
} from "scripting"
import type { DynamicShapeStyle } from "scripting"
import {
  AvatarBadge,
  formatAddressLabel,
  formatAvatarChar,
  formatBytes,
  resolveAttachmentGlyph,
  selectVisibleAttachments,
} from "../../common"
import type { AppResult } from "../../common"
import { ensureAttachmentPreviewPath } from "../../core"
import type {
  AttachmentScope,
  MailAttachment,
  MailMessageDetail,
  ThreadMessageItem,
} from "../../core"

type MailThreadBubbleProps = {
  accountId: string
  item: ThreadMessageItem
  isCurrentAnchor: boolean
  onOpenRichOriginal: (item: ThreadMessageItem) => void
  onReplyMessage: (mail: MailMessageDetail) => void
  onForwardMessage: (mail: MailMessageDetail) => void
  onLoadItemDetail?: (item: ThreadMessageItem) => Promise<AppResult<MailMessageDetail>>
  onRetryFailed?: (localId: string) => void
}

const SELF_BUBBLE_BG: DynamicShapeStyle = {
  light: "#D9EAFF",
  dark: "#1B3352",
}

const SELF_SUBCARD_BG: DynamicShapeStyle = {
  light: "#F5F9FF",
  dark: "#264368",
}

const BUBBLE_CORNER_RADIUS = 16

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value)
}

function formatCompactHeaderTime(dateString: string | undefined): string {
  if (!dateString) return ""
  const date = new Date(dateString)
  if (Number.isNaN(date.getTime())) return ""

  const now = new Date()
  const monthDay = `${date.getMonth() + 1}/${date.getDate()}`
  const time = `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
  if (date.getFullYear() === now.getFullYear()) {
    return `${monthDay} ${time}`
  }
  return `${String(date.getFullYear()).slice(-2)}/${monthDay} ${time}`
}

function formatSelfDisplayName(mail: MailMessageDetail): string {
  const first = mail.from?.[0]
  if (!first) return "我"
  const address = first.address?.trim() || ""
  const name = first.name?.trim()
  if (name && name.toLowerCase() !== address.toLowerCase()) return name
  return address.split("@")[0] || address || "我"
}

function hasAttachmentPayload(attachment: MailAttachment): boolean {
  return Boolean(attachment.content || attachment.localPath)
}

function findMatchingAttachment(
  attachments: MailMessageDetail["attachments"],
  target: MailAttachment,
  visibleIndex: number,
): MailAttachment | null {
  const visible = selectVisibleAttachments(attachments)
  const exact = visible.find(
    entry =>
      entry.filename === target.filename &&
      entry.size === target.size &&
      hasAttachmentPayload(entry),
  )
  if (exact) return exact
  const byName = visible.find(
    entry => entry.filename === target.filename && hasAttachmentPayload(entry),
  )
  if (byName) return byName
  const byIndex = visible[visibleIndex]
  return byIndex && hasAttachmentPayload(byIndex) ? byIndex : null
}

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

async function copyBubbleText(text: string): Promise<void> {
  try {
    await Pasteboard.setString(text)
    Haptics.transient(0.5, 0.4).catch(() => {})
  } catch (error: unknown) {
    console.warn("[thread-bubble] 复制正文失败:", error)
  }
}

export function MailThreadBubble({
  accountId,
  item,
  isCurrentAnchor,
  onOpenRichOriginal,
  onReplyMessage,
  onForwardMessage,
  onLoadItemDetail,
  onRetryFailed,
}: MailThreadBubbleProps) {
  const [quoteExpanded, setQuoteExpanded] = useState(false)
  const [attachmentsExpanded, setAttachmentsExpanded] = useState(false)
  const [loadingAttachmentIndex, setLoadingAttachmentIndex] = useState<number | null>(null)
  const attachmentScope: AttachmentScope = {
    accountId,
    folder: item.folder,
    uid: item.uid,
  }

  const handlePreviewAttachment = async (
    attachment: MailAttachment,
    index: number,
  ): Promise<void> => {
    if (loadingAttachmentIndex !== null) return

    try {
      const cachedPath = await ensureAttachmentPreviewPath(
        attachment,
        attachmentScope,
        index,
        item.mail.attachments,
      )
      if (cachedPath) {
        await openQuickLookFile(cachedPath)
        return
      }
    } catch (error: unknown) {
      Dialog.alert({
        title: "预览失败",
        message: error instanceof Error ? error.message : String(error),
      })
      return
    }

    if (!onLoadItemDetail) {
      Dialog.alert({ title: "无法预览", message: "附件内容尚未加载" })
      return
    }

    setLoadingAttachmentIndex(index)
    try {
      const result = await onLoadItemDetail(item)
      if (!result.ok) {
        Dialog.alert({
          title: "附件加载失败",
          message: result.error.message,
        })
        return
      }

      const resolved = findMatchingAttachment(result.data.attachments, attachment, index)
      if (!resolved) {
        Dialog.alert({ title: "无法预览", message: "未能在原邮件中找到该附件内容。" })
        return
      }

      const resolvedPath = await ensureAttachmentPreviewPath(
        resolved,
        attachmentScope,
        index,
        result.data.attachments,
      )
      if (!resolvedPath) {
        Dialog.alert({ title: "无法预览", message: "未能在原邮件中找到该附件内容。" })
        return
      }

      await openQuickLookFile(resolvedPath)
    } catch (error: unknown) {
      Dialog.alert({
        title: "预览失败",
        message: error instanceof Error ? error.message : String(error),
      })
    } finally {
      setLoadingAttachmentIndex(null)
    }
  }

  const {
    mail,
    isFromSelf,
    cleanBody,
    quotedText,
    hasQuotedHistory,
    isRichHtml,
    status,
  } = item

  const senderLabel = isFromSelf
    ? formatSelfDisplayName(mail)
    : formatAddressLabel(mail.from?.[0], "未知发件人")
  const timeText =
    status === "sending"
      ? "发送中…"
      : status === "failed"
        ? "发送失败"
        : formatCompactHeaderTime(mail.date)
  const visibleAttachments = selectVisibleAttachments(mail.attachments)
  const displayText =
    cleanBody || (isRichHtml ? "包含富文本排版内容，点击下方查看原件" : "（无文本正文）")

  const subCardBg = isFromSelf ? SELF_SUBCARD_BG : "tertiarySystemGroupedBackground"
  const firstAttachment = visibleAttachments[0]
  const firstGlyph = firstAttachment
    ? resolveAttachmentGlyph(firstAttachment.filename)
    : null

  const actionMenuItems = (
    <Group>
      <Button
        title="查看原件排版"
        systemImage="doc.richtext"
        action={() => onOpenRichOriginal(item)}
      />
      <Button
        title="复制正文"
        systemImage="doc.on.doc"
        action={() => {
          void copyBubbleText(displayText)
        }}
      />
      <Button
        title="回复此条"
        systemImage="arrowshape.turn.up.left"
        action={() => onReplyMessage(mail)}
      />
      <Button
        title="转发此条"
        systemImage="arrowshape.turn.up.right"
        action={() => onForwardMessage(mail)}
      />
    </Group>
  )

  const moreMenuTrigger = (
    <Menu
      label={
        <HStack
          alignment="center"
          frame={{ width: 22, height: 20 }}
          contentShape={{ type: "rect", cornerRadius: 4 }}
        >
          <Image
            systemName="ellipsis"
            font={12}
            foregroundStyle="tertiaryLabel"
          />
        </HStack>
      }
    >
      {actionMenuItems}
    </Menu>
  )

  const headerRow = isFromSelf ? (
    <HStack spacing={6} alignment="center" frame={{ maxWidth: "infinity" }}>
      {moreMenuTrigger}
      <Text
        font={12}
        foregroundStyle={status === "failed" ? "systemRed" : "secondaryLabel"}
        lineLimit={1}
      >
        {timeText}
      </Text>
      {isCurrentAnchor ? (
        <Text font={11} foregroundStyle="systemBlue" lineLimit={1}>
          · 当前
        </Text>
      ) : null}
      <Spacer minLength={6} />
      {status === "sending" ? (
        <ProgressView controlSize="mini" />
      ) : status === "failed" && item.localId && onRetryFailed ? (
        <Button
          buttonStyle="plain"
          accessibilityLabel="重新发送"
          action={() => onRetryFailed(item.localId!)}
        >
          <HStack spacing={3} alignment="center">
            <Image
              systemName="exclamationmark.circle.fill"
              font={13}
              foregroundStyle="systemRed"
            />
            <Text font={12} fontWeight="medium" foregroundStyle="systemRed">
              重试
            </Text>
          </HStack>
        </Button>
      ) : (
        <HStack spacing={4} alignment="center">
          <Image
            systemName="checkmark.circle"
            font={12}
            foregroundStyle="secondaryLabel"
          />
          <Text
            font={13}
            fontWeight="medium"
            foregroundStyle="secondaryLabel"
            lineLimit={1}
          >
            {senderLabel}
          </Text>
        </HStack>
      )}
    </HStack>
  ) : (
    <HStack spacing={6} alignment="center" frame={{ maxWidth: "infinity" }}>
      <Text
        font={13}
        fontWeight="medium"
        foregroundStyle="secondaryLabel"
        lineLimit={1}
      >
        {senderLabel}
      </Text>
      {isCurrentAnchor ? (
        <Text font={11} foregroundStyle="systemBlue" lineLimit={1}>
          · 当前
        </Text>
      ) : null}
      <Spacer minLength={6} />
      <Text font={12} foregroundStyle="tertiaryLabel" lineLimit={1}>
        {timeText}
      </Text>
      {moreMenuTrigger}
    </HStack>
  )

  const attachmentSection =
    firstAttachment && firstGlyph ? (
      <VStack alignment="leading" spacing={6} frame={{ maxWidth: "infinity", alignment: "leading" }}>
        {attachmentsExpanded && visibleAttachments.length > 1 ? (
          <VStack alignment="leading" spacing={6} frame={{ maxWidth: "infinity", alignment: "leading" }}>
            {visibleAttachments.map((attachment, index) => {
              const glyph = resolveAttachmentGlyph(attachment.filename)
              return (
                <HStack
                  key={`${attachment.filename}-${index}`}
                  spacing={8}
                  alignment="center"
                  padding={{ horizontal: 10, vertical: 7 }}
                  frame={{ maxWidth: "infinity", alignment: "leading" }}
                  background={{
                    style: subCardBg,
                    shape: { type: "rect", cornerRadius: 10, style: "continuous" },
                  }}
                  contentShape={{ type: "rect", cornerRadius: 10 }}
                  onTapGesture={() => {
                    void handlePreviewAttachment(attachment, index)
                  }}
                >
                  {loadingAttachmentIndex === index ? (
                    <ProgressView controlSize="mini" />
                  ) : (
                    <Image
                      systemName={glyph.systemImage}
                      font={14}
                      foregroundStyle={glyph.tint}
                    />
                  )}
                  <Text
                    font={13}
                    foregroundStyle="label"
                    lineLimit={1}
                  >
                    {attachment.filename}
                  </Text>
                  <Spacer minLength={4} />
                  <Text font={11} foregroundStyle="tertiaryLabel" lineLimit={1}>
                    {loadingAttachmentIndex === index
                      ? "加载中…"
                      : formatBytes(attachment.size)}
                  </Text>
                </HStack>
              )
            })}
            <Button
              buttonStyle="plain"
              action={() => setAttachmentsExpanded(false)}
            >
              <Text font={12} foregroundStyle="secondaryLabel">
                收起附件
              </Text>
            </Button>
          </VStack>
        ) : (
          <HStack spacing={8} alignment="center">
            <HStack
              spacing={6}
              alignment="center"
              padding={{ horizontal: 10, vertical: 7 }}
              background={{
                style: subCardBg,
                shape: { type: "rect", cornerRadius: 10, style: "continuous" },
              }}
              contentShape={{ type: "rect", cornerRadius: 10 }}
              onTapGesture={() => {
                void handlePreviewAttachment(firstAttachment, 0)
              }}
            >
              {loadingAttachmentIndex === 0 ? (
                <ProgressView controlSize="mini" />
              ) : (
                <Image
                  systemName={firstGlyph.systemImage}
                  font={14}
                  foregroundStyle={firstGlyph.tint}
                />
              )}
              <Text
                font={13}
                foregroundStyle="secondaryLabel"
                lineLimit={1}
              >
                {loadingAttachmentIndex === 0 ? "加载中…" : firstAttachment.filename}
              </Text>
            </HStack>
            {visibleAttachments.length > 1 ? (
              <Button
                buttonStyle="plain"
                action={() => setAttachmentsExpanded(true)}
              >
                <Text font={13} foregroundStyle="secondaryLabel" lineLimit={1}>
                  等 {visibleAttachments.length} 个附件
                </Text>
              </Button>
            ) : null}
          </HStack>
        )}
      </VStack>
    ) : null

  const bubbleCard = (
    <VStack
      alignment="leading"
      spacing={9}
      padding={{ horizontal: 14, vertical: 11 }}
      frame={{ maxWidth: "infinity", alignment: "leading" }}
      background={{
        style: isFromSelf ? SELF_BUBBLE_BG : "secondarySystemGroupedBackground",
        shape: {
          type: "rect",
          cornerRadius: BUBBLE_CORNER_RADIUS,
          style: "continuous",
        },
      }}
      shadow={{ color: "rgba(0,0,0,0.03)", radius: 6, x: 0, y: 1 }}
      contextMenu={{ menuItems: actionMenuItems }}
    >
      {headerRow}

      <Text
        font={15}
        lineSpacing={4}
        foregroundStyle="label"
        multilineTextAlignment="leading"
      >
        {displayText}
      </Text>

      {hasQuotedHistory ? (
        <VStack alignment="leading" spacing={6} frame={{ maxWidth: "infinity", alignment: "leading" }}>
          <Button
            buttonStyle="plain"
            accessibilityLabel={quoteExpanded ? "收起历史引用" : "展开历史引用"}
            action={() => setQuoteExpanded(prev => !prev)}
          >
            <HStack
              spacing={4}
              alignment="center"
              padding={{ horizontal: 8 }}
              frame={{ height: 20 }}
              background={{
                style: subCardBg,
                shape: { type: "capsule", style: "continuous" },
              }}
            >
              <Image
                systemName={quoteExpanded ? "chevron.up" : "ellipsis"}
                font={10}
                foregroundStyle="secondaryLabel"
              />
              {quoteExpanded ? (
                <Text font={11} foregroundStyle="secondaryLabel">
                  收起引用
                </Text>
              ) : null}
            </HStack>
          </Button>

          {quoteExpanded ? (
            <VStack
              alignment="leading"
              spacing={0}
              padding={{ horizontal: 10, vertical: 7 }}
              frame={{ maxWidth: "infinity", alignment: "leading" }}
              background={{
                style: subCardBg,
                shape: { type: "rect", cornerRadius: 10, style: "continuous" },
              }}
            >
              <Text
                font={12}
                lineSpacing={2}
                foregroundStyle="secondaryLabel"
                multilineTextAlignment="leading"
              >
                {quotedText}
              </Text>
            </VStack>
          ) : null}
        </VStack>
      ) : null}

      {attachmentSection}

      {isRichHtml ? (
        <VStack alignment="leading" spacing={6} frame={{ maxWidth: "infinity", alignment: "leading" }}>
          <VStack
            frame={{ maxWidth: "infinity", minHeight: 0.5 }}
            background="separator"
          />
          <Button
            buttonStyle="plain"
            action={() => onOpenRichOriginal(item)}
          >
            <HStack spacing={5} alignment="center">
              <Image
                systemName="doc.richtext"
                font={12}
                foregroundStyle="systemBlue"
              />
              <Text font={12} fontWeight="medium" foregroundStyle="systemBlue">
                查看完整富文本排版
              </Text>
              <Image
                systemName="chevron.right"
                font={10}
                foregroundStyle="tertiaryLabel"
              />
            </HStack>
          </Button>
        </VStack>
      ) : null}
    </VStack>
  )

  if (isFromSelf) {
    return (
      <HStack
        alignment="top"
        spacing={0}
        padding={{ leading: 54, trailing: 14 }}
        frame={{ maxWidth: "infinity" }}
      >
        {bubbleCard}
      </HStack>
    )
  }

  return (
    <HStack
      alignment="top"
      spacing={9}
      padding={{ leading: 12, trailing: 34 }}
      frame={{ maxWidth: "infinity" }}
    >
      <AvatarBadge text={formatAvatarChar(mail.from?.[0])} size={32} />
      {bubbleCard}
    </HStack>
  )
}
