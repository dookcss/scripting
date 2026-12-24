import {
  HStack,
  ProgressView,
  ScrollView,
  ScrollViewReader,
  Text,
  VStack,
  ZStack,
  useEffect,
  useRef,
} from "scripting"
import {
  normalizeMailSubject,
  resolveReplyRecipientLabel,
} from "../../core"
import type { AppResult } from "../../common"
import type { MailMessageDetail, ThreadMessageItem } from "../../core"
import { MailQuickReplyBar, MailThreadActionChips } from "./MailQuickReplyBar"
import { MailThreadBubble } from "./MailThreadBubble"
import type { MailAiTask } from "./useMailDetailController"

type MailThreadViewProps = {
  accountId: string
  subject: string
  selfEmail: string
  anchorMail: MailMessageDetail
  anchorUid: number
  anchorFolder: string
  items: ThreadMessageItem[]
  syncing: boolean
  quickReplyText: string
  sending: boolean
  flagged: boolean
  showingTranslation: boolean
  activeAiTask: MailAiTask | null
  onQuickReplyTextChanged: (value: string) => void
  onSendQuickReply: () => void
  onForward: () => void
  onReplyAll: () => void
  onExpandCompose: () => void
  onRefreshThread: () => void
  onSummarize: () => void
  onTranslate: () => void
  onSuggestReplies: () => void
  onExtractTasks: () => void
  onToggleFlagged: () => void
  onDelete: () => void
  onSwitchSingleView: () => void
  onOpenRichOriginal: (item: ThreadMessageItem) => void
  onReplyMessage: (mail: MailMessageDetail) => void
  onForwardMessage: (mail: MailMessageDetail) => void
  onLoadItemDetail: (item: ThreadMessageItem) => Promise<AppResult<MailMessageDetail>>
  onRetryFailed: (localId: string) => void
}

const SCROLL_BOTTOM_ID = "__thread_bottom_anchor__"

export function MailThreadView({
  accountId,
  subject,
  selfEmail,
  anchorMail,
  anchorUid,
  anchorFolder,
  items,
  syncing,
  quickReplyText,
  sending,
  flagged,
  showingTranslation,
  activeAiTask,
  onQuickReplyTextChanged,
  onSendQuickReply,
  onForward,
  onReplyAll,
  onExpandCompose,
  onRefreshThread,
  onSummarize,
  onTranslate,
  onSuggestReplies,
  onExtractTasks,
  onToggleFlagged,
  onDelete,
  onSwitchSingleView,
  onOpenRichOriginal,
  onReplyMessage,
  onForwardMessage,
  onLoadItemDetail,
  onRetryFailed,
}: MailThreadViewProps) {
  const scrollProxyRef = useRef<{
    scrollTo: (id: string | number, anchor?: "bottom") => void
  } | null>(null)
  const displaySubject = normalizeMailSubject(subject) || subject || "无主题"
  const replyTargetLabel = resolveReplyRecipientLabel(items, selfEmail, anchorMail)

  useEffect(() => {
    if (items.length === 0) return
    const timer = setTimeout(() => {
      scrollProxyRef.current?.scrollTo(SCROLL_BOTTOM_ID, "bottom")
    }, 60)
    return () => {
      clearTimeout(timer)
    }
  }, [items.length])

  return (
    <VStack
      alignment="leading"
      spacing={0}
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
    >
      <ZStack
        alignment="bottom"
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      >
        <ScrollViewReader>
          {proxy => {
            scrollProxyRef.current = proxy
            return (
              <ScrollView
                scrollIndicator="never"
                scrollDismissesKeyboard="interactively"
                frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
              >
                <VStack
                  alignment="leading"
                  spacing={14}
                  padding={{ top: 8, bottom: 58 }}
                  frame={{ maxWidth: "infinity", alignment: "leading" }}
                >
                  <VStack
                    alignment="leading"
                    spacing={5}
                    padding={{ horizontal: 16, bottom: 2 }}
                    frame={{ maxWidth: "infinity", alignment: "leading" }}
                  >
                    <Text
                      font={22}
                      fontWeight="bold"
                      foregroundStyle="label"
                      lineLimit={3}
                    >
                      {displaySubject}
                    </Text>
                    {syncing ? (
                      <HStack spacing={6} alignment="center">
                        <ProgressView controlSize="mini" />
                        <Text font={12} foregroundStyle="tertiaryLabel">
                          同步往来邮件中…
                        </Text>
                      </HStack>
                    ) : null}
                  </VStack>

                  {items.map(item => {
                    const isCurrentAnchor =
                      item.uid === anchorUid && item.folder === anchorFolder

                    return (
                      <MailThreadBubble
                        key={item.key}
                        accountId={accountId}
                        item={item}
                        isCurrentAnchor={isCurrentAnchor}
                        onOpenRichOriginal={onOpenRichOriginal}
                        onReplyMessage={onReplyMessage}
                        onForwardMessage={onForwardMessage}
                        onLoadItemDetail={onLoadItemDetail}
                        onRetryFailed={onRetryFailed}
                      />
                    )
                  })}

                  <VStack
                    key={SCROLL_BOTTOM_ID}
                    frame={{ maxWidth: "infinity", minHeight: 1 }}
                  />
                </VStack>
              </ScrollView>
            )
          }}
        </ScrollViewReader>

        <MailThreadActionChips
          flagged={flagged}
          showingTranslation={showingTranslation}
          activeAiTask={activeAiTask}
          onSummarize={onSummarize}
          onTranslate={onTranslate}
          onSuggestReplies={onSuggestReplies}
          onExtractTasks={onExtractTasks}
          onToggleFlagged={onToggleFlagged}
          onDelete={onDelete}
          onSwitchSingleView={onSwitchSingleView}
        />
      </ZStack>

      <MailQuickReplyBar
        replyTargetLabel={replyTargetLabel}
        text={quickReplyText}
        sending={sending}
        onTextChanged={onQuickReplyTextChanged}
        onSend={onSendQuickReply}
        onForward={onForward}
        onReplyAll={onReplyAll}
        onExpandCompose={onExpandCompose}
        onRefreshThread={onRefreshThread}
      />
    </VStack>
  )
}
