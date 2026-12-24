import { Button, HStack, Image, Menu, Navigation, VStack, ZStack } from "scripting"
import { ErrorStateView, ToolRail } from "../../common"
import type { AppError, RailAction } from "../../common"
import type {
  EmailAccount,
  MailMessageSummary,
  ThreadMessageItem,
} from "../../core"
import { MailComposeView } from "../compose/MailComposeView"
import { TaskImportView } from "../tasks/TaskImportView"
import { SettingsView } from "../settings/SettingsView"
import { AiResultView } from "./AiResultView"
import { MailAttachmentList } from "./MailAttachmentList"
import { MailBodyView } from "./MailBodyView"
import { MailDetailSkeleton } from "./MailDetailSkeleton"
import { MailHeader } from "./MailHeader"
import { MailRichOriginalSheet } from "./MailRichOriginalSheet"
import { MailThreadView } from "./MailThreadView"
import { buildForwardDraft, buildReplyAllDraft, buildReplyDraft, withSuggestedBody } from "./replyDraftBuilder"
import { useMailDetailController } from "./useMailDetailController"
import { useMailThreadController } from "./useMailThreadController"
import type { ReplyDraft } from "./replyDraftBuilder"

type MailDetailViewProps = {
  account: EmailAccount
  uid: number
  folder: string
  siblingMessages?: readonly MailMessageSummary[]

  onMailChanged?: () => void
}

const TRANSLATION_FIELD_NAMES: Record<string, string> = {
  subject: "主题",
  html: "富文本正文",
  text: "纯文本正文",
}

export function MailDetailView({
  account,
  uid,
  folder,
  siblingMessages,
  onMailChanged,
}: MailDetailViewProps) {
  const dismiss = Navigation.useDismiss()
  const controller = useMailDetailController({
    account,
    uid,
    folder,
    onMailChanged,
  })
  const { state } = controller
  const threadController = useMailThreadController({
    account,
    anchorMail: state.mail,
    anchorFolder: folder,
    siblingMessages,
    onMailChanged,
  })
  const threadState = threadController.state

  const ensureAiReady = async (feature: string): Promise<boolean> => {
    if (controller.checkAiReady() === "ready") return true

    const goSettings = await Dialog.confirm({
      title: "AI 尚未配置",
      message: `使用${feature}需要先配置 AI 接口，是否立即前往设置？`,
      confirmLabel: "前往",
      cancelLabel: "取消",
    })
    if (goSettings) {
      Navigation.present(<SettingsView />)
    }
    return false
  }

  const alertError = (title: string, error: AppError) => {
    Dialog.alert({ title, message: error.message })
  }

  const openCompose = (draft: ReplyDraft) => {
    Navigation.present({
      element: (
        <MailComposeView
          accountId={account.id}
          initial={{
            to: draft.to,
            cc: draft.cc,
            subject: draft.subject,
            body: draft.body,
            quotedText: draft.quotedText,
            inReplyTo: draft.inReplyTo,
            references: draft.references,
            forwardedAttachments: draft.forwardedAttachments,
          }}
        />
      ),
      modalPresentationStyle: "fullScreen",
    })
  }

  const handleReply = () => {
    if (!state.mail) return
    openCompose(buildReplyDraft(state.mail))
  }

  const handleReplyAll = () => {
    if (!state.mail) return

    openCompose(buildReplyAllDraft(state.mail, account.email))
  }

  const handleForward = () => {
    if (!state.mail) return
    openCompose(buildForwardDraft(state.mail))
  }

  const handleOpenRichOriginal = (targetItem: ThreadMessageItem) => {
    Navigation.present(
      <MailRichOriginalSheet
        mail={targetItem.mail}
        scope={{
          accountId: account.id,
          folder: targetItem.folder,
          uid: targetItem.uid,
        }}
        onLoadFullDetail={() => threadController.loadItemDetail(targetItem)}
      />,
    )
  }

  const handleSendQuickReply = async () => {
    const error = await threadController.sendQuickReply()
    if (error) {
      alertError("发送失败", error)
    }
  }

  const handleRetryQuickReply = async (localId: string) => {
    const error = await threadController.retryFailedReply(localId)
    if (error) {
      alertError("重发失败", error)
    }
  }

  const handleExpandQuickCompose = () => {
    const draft = threadController.buildExpandedReplyDraft()
    if (!draft) return
    openCompose(draft)
  }

  const handleToggleFlagged = async () => {
    const error = await controller.toggleFlagged()
    if (error) alertError("操作失败", error)
  }

  const handleDelete = async () => {
    const confirmed = await Dialog.confirm({
      title: "删除邮件",
      message: "确认删除这封邮件？此操作不可撤销。",
      confirmLabel: "删除",
      cancelLabel: "保留",
    })
    if (!confirmed) return

    const error = await controller.deleteMail()
    if (error) {
      alertError("删除失败", error)
      return
    }
    dismiss()
  }

  const handleSummarize = async () => {
    if (!(await ensureAiReady("邮件总结"))) return

    const { result, error } = await controller.runSummary()
    if (error) {
      alertError("总结失败", error)
      return
    }
    if (!result) return

    Navigation.present(
      <AiResultView
        title="邮件摘要"
        systemImage="sparkles"
        heading="智能总结"
        content={result.text}
        truncated={result.truncated}
      />,
    )
  }

  const handleTranslate = async () => {

    const needsRequest = !state.showingTranslation && !controller.hasTranslationCache()
    if (needsRequest) {
      const readiness = controller.checkTranslationReady()

      if (!readiness.ready && !readiness.fallbackEngineId) {
        const goSettings = await Dialog.confirm({
          title: "翻译不可用",
          message: `${readiness.reason ?? "当前没有可用的翻译引擎。"}是否立即前往设置？`,
          confirmLabel: "前往",
          cancelLabel: "取消",
        })
        if (goSettings) {
          Navigation.present(<SettingsView />)
        }
        return
      }
    }

    const { result, error, cached } = await controller.runTranslation()
    if (error) {
      alertError("翻译失败", error)
      return
    }
    if (cached || !result) return

    if (result.truncated) {
      const labels = result.truncatedFields.map(field => TRANSLATION_FIELD_NAMES[field] ?? field)
      Dialog.alert({
        title: "内容已截断",
        message: `${labels.join("、")}较长，本次仅翻译了限制范围内的内容。`,
      })
    }
  }

  const handleSuggestReplies = async () => {
    if (!(await ensureAiReady("智能回复"))) return

    const { result, error } = await controller.runReplySuggestions()
    if (error) {
      alertError("生成失败", error)
      return
    }
    if (!result?.length || !state.mail) return

    const index = await Dialog.actionSheet({
      title: "选择回复语气",
      message: "选中的内容将带入写信页。",
      actions: result.map(item => ({
        label: `${item.tone}：${
          item.text.length > 24 ? `${item.text.slice(0, 24)}…` : item.text
        }`,
      })),
    })
    if (index == null) return

    const picked = result[index]
    if (!picked) return

    openCompose(withSuggestedBody(buildReplyDraft(state.mail), picked.text))
  }

  const handleExtractTasks = async () => {
    if (!(await ensureAiReady("待办提取"))) return

    const { result, error } = await controller.runTaskExtraction()
    if (error) {
      alertError("提取失败", error)
      return
    }
    if (!result?.length) return

    Navigation.present(
      <TaskImportView tasks={result} sourceSubject={state.mail?.subject ?? ""} />,
    )
  }

  if (state.loading) {
    return (
      <ZStack
        navigationTitle="邮件正文"
        navigationBarTitleDisplayMode="inline"
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        toolbar={{

          topBarTrailing: (
            <HStack spacing={16} foregroundStyle="tertiaryLabel">
              <Image systemName="arrowshape.turn.up.left" />
              <Image systemName="star" />
              <Image systemName="trash" />
            </HStack>
          ),
        }}
      >
        <VStack
          spacing={0}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          background="systemGroupedBackground"
          ignoresSafeArea={{ regions: "all", edges: "all" }}
        />
        <VStack
          alignment="leading"
          spacing={0}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        >
          <MailDetailSkeleton />
        </VStack>
      </ZStack>
    )
  }

  if (state.error) {
    return (
      <ZStack
        navigationTitle="邮件正文"
        navigationBarTitleDisplayMode="inline"
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      >
        <VStack
          spacing={0}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
          background="systemGroupedBackground"
          ignoresSafeArea={{ regions: "all", edges: "all" }}
        />
        <VStack
          alignment="center"
          spacing={0}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        >
          <ErrorStateView
            title="邮件加载失败"
            error={state.error}
            onRetry={controller.reload}
            onConfigure={() => Navigation.present(<SettingsView />)}
          />
        </VStack>
      </ZStack>
    )
  }

  const mail = state.mail
  if (!mail) {
    return (
      <VStack
        alignment="center"
        navigationTitle="邮件正文"
        navigationBarTitleDisplayMode="inline"
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      >
        <ErrorStateView
          title="邮件不存在"
          error={{ kind: "notFound", message: "该邮件可能已被移动或删除。" }}
        />
      </VStack>
    )
  }

  const railActions: RailAction[] = [
    {
      id: "summary",
      systemImage: "sparkles",
      label: "总结",
      group: "ai",
      action: handleSummarize,
    },
    {
      id: "translate",
      systemImage: "globe",
      label: "翻译",
      group: "ai",
      active: state.showingTranslation,
      activeSystemImage: "arrow.uturn.left",
      activeLabel: "原文",
      action: handleTranslate,
    },
    {
      id: "reply",
      systemImage: "text.bubble",
      label: "回复",
      group: "ai",
      action: handleSuggestReplies,
    },
    {
      id: "tasks",
      systemImage: "checklist",
      label: "待办",
      group: "ai",
      action: handleExtractTasks,
    },
    {
      id: "viewMode",
      systemImage: state.viewMode === "html" ? "doc.plaintext" : "doc.richtext",
      label: state.viewMode === "html" ? "纯文本" : "富文本",
      group: "view",
      disabled: !controller.canToggleViewMode,
      action: controller.toggleViewMode,
    },
  ]

  const showingThread =
    threadState.hasThread && threadState.displayMode === "thread"

  return (
    <ZStack
      navigationTitle={showingThread ? "" : "邮件正文"}
      navigationBarTitleDisplayMode="inline"
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      {...(controller.translationHost
        ? { translationHost: controller.translationHost }
        : {})}
      {...(showingThread
        ? {}
        : {
            overlay: {
              alignment: "bottom",
              content: (
                <ToolRail
                  systemImage="sparkles"
                  accessibilityLabel="AI 工具"
                  storageKey="mail_rail_anchor_detail"
                  actions={railActions}
                  activeId={state.activeTask}
                />
              ),
            },
          })}
      toolbar={{
        topBarTrailing: showingThread ? (
          <HStack spacing={14} alignment="center" buttonStyle="borderless">
            <Button
              accessibilityLabel="切换单封原件"
              action={threadController.toggleDisplayMode}
            >
              <Image
                systemName="doc.text"
                font={16}
                foregroundStyle="secondaryLabel"
              />
            </Button>
          </HStack>
        ) : (
          <HStack spacing={14} alignment="center" buttonStyle="borderless">
            {threadController.canSwitchDisplayMode ? (
              <Button
                accessibilityLabel="切换往来对话"
                action={threadController.toggleDisplayMode}
              >
                <Image
                  systemName="bubble.left.and.bubble.right"
                  font={16}
                  foregroundStyle="systemBlue"
                />
              </Button>
            ) : null}
            <Menu
              label={
                <Image
                  systemName="arrowshape.turn.up.left"
                  font={16}
                  foregroundStyle="systemBlue"
                />
              }
            >
              <Button
                title="回复"
                systemImage="arrowshape.turn.up.left"
                action={handleReply}
              />
              <Button
                title="全部回复"
                systemImage="arrowshape.turn.up.left.2"
                action={handleReplyAll}
              />
              <Button
                title="转发"
                systemImage="arrowshape.turn.up.right"
                action={handleForward}
              />
            </Menu>
            <Button
              accessibilityLabel={mail.flagged ? "取消星标" : "星标"}
              action={handleToggleFlagged}
            >
              <Image
                systemName={mail.flagged ? "star.fill" : "star"}
                font={16}
                foregroundStyle={mail.flagged ? "systemOrange" : "secondaryLabel"}
              />
            </Button>
            <Button
              accessibilityLabel="删除邮件"
              action={handleDelete}
            >
              <Image
                systemName="trash"
                font={16}
                foregroundStyle="systemRed"
              />
            </Button>
          </HStack>
        ),
      }}
    >
      <VStack
        spacing={0}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        background="systemGroupedBackground"
        ignoresSafeArea={{ regions: "all", edges: "all" }}
      />

      {showingThread ? (
        <MailThreadView
          accountId={account.id}
          subject={mail.subject}
          selfEmail={account.email}
          anchorMail={mail}
          anchorUid={uid}
          anchorFolder={folder}
          items={threadState.items}
          syncing={threadState.syncing}
          quickReplyText={threadState.quickReplyText}
          sending={threadState.sending}
          flagged={mail.flagged}
          showingTranslation={state.showingTranslation}
          activeAiTask={state.activeTask}
          onQuickReplyTextChanged={threadController.setQuickReplyText}
          onSendQuickReply={() => {
            void handleSendQuickReply()
          }}
          onForward={handleForward}
          onReplyAll={handleReplyAll}
          onExpandCompose={handleExpandQuickCompose}
          onRefreshThread={() => {
            void threadController.refreshThread()
          }}
          onSummarize={() => {
            void handleSummarize()
          }}
          onTranslate={() => {
            void handleTranslate()
          }}
          onSuggestReplies={() => {
            void handleSuggestReplies()
          }}
          onExtractTasks={() => {
            void handleExtractTasks()
          }}
          onToggleFlagged={() => {
            void handleToggleFlagged()
          }}
          onDelete={() => {
            void handleDelete()
          }}
          onSwitchSingleView={threadController.toggleDisplayMode}
          onOpenRichOriginal={handleOpenRichOriginal}
          onReplyMessage={target => openCompose(buildReplyDraft(target))}
          onForwardMessage={target => openCompose(buildForwardDraft(target))}
          onLoadItemDetail={threadController.loadItemDetail}
          onRetryFailed={localId => {
            void handleRetryQuickReply(localId)
          }}
        />
      ) : (
        <VStack
          alignment="leading"
          spacing={0}
          frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        >
          <MailHeader
            mail={mail}
            translatedSubject={state.translatedSubject}
            showingTranslation={state.showingTranslation}
          />

          <VStack
            spacing={0}
            frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
            padding={{ horizontal: 12, bottom: 8 }}
          >
            <VStack
              spacing={0}
              frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
              background={{
                style: "secondarySystemGroupedBackground",
                shape: { type: "rect", cornerRadius: 16, style: "continuous" },
              }}
              clipShape={{ type: "rect", cornerRadius: 16, style: "continuous" }}
            >
              <MailBodyView
                viewMode={state.viewMode}
                readableHtml={controller.readableHtml}
                plainText={controller.plainText}
                translating={state.activeTask === "translate"}
                webViewController={controller.webViewController}
              />
            </VStack>
          </VStack>

          <MailAttachmentList
            attachments={controller.visibleAttachments}
            scope={{ accountId: account.id, folder, uid }}
          />
        </VStack>
      )}
    </ZStack>
  )
}
