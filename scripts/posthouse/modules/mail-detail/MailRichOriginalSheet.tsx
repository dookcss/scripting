import {
  Button,
  HStack,
  Image,
  Navigation,
  NavigationStack,
  VStack,
  ZStack,
  useEffect,
  useMemo,
  useState,
} from "scripting"
import {
  buildReadableHtml,
  htmlToReadableText,
  selectVisibleAttachments,
} from "../../common"
import type { AppResult } from "../../common"
import { hydrateInlineAttachments } from "../../core"
import type { AttachmentScope, MailAttachment, MailMessageDetail } from "../../core"
import { MailAttachmentList } from "./MailAttachmentList"
import { MailBodyView } from "./MailBodyView"
import { MailHeader } from "./MailHeader"
import type { MailViewMode } from "./useMailDetailController"

type MailRichOriginalSheetProps = {
  mail: MailMessageDetail
  scope?: AttachmentScope
  onLoadFullDetail?: () => Promise<AppResult<MailMessageDetail>>
}

export function MailRichOriginalSheet({
  mail,
  scope,
  onLoadFullDetail,
}: MailRichOriginalSheetProps) {
  const dismiss = Navigation.useDismiss()
  const [resolvedMail, setResolvedMail] = useState(mail)
  const [viewMode, setViewMode] = useState<MailViewMode>(() =>
    mail.html?.trim() ? "html" : "text",
  )

  const [webViewController] = useState(() => {
    const controller = new WebViewController()
    controller.shouldAllowRequest = async request => {
      const url = request.url
      if (!url || url === "about:blank" || url.startsWith("data:")) {
        return true
      }
      if (request.navigationType === "linkActivated") {
        try {
          await Safari.openURL(url)
        } catch (error: unknown) {
          console.warn("[rich-sheet] 唤起浏览器失败:", error)
        }
        return false
      }
      return true
    }
    return controller
  })

  const readableHtml = useMemo(() => {
    if (!resolvedMail.html?.trim()) return null
    return buildReadableHtml(
      resolvedMail.html,
      hydrateInlineAttachments(resolvedMail.attachments),
    )
  }, [resolvedMail])

  const plainText = useMemo(() => {
    return (
      resolvedMail.text?.trim() ||
      (resolvedMail.html ? htmlToReadableText(resolvedMail.html) : "")
    )
  }, [resolvedMail])

  const visibleAttachments = useMemo(
    () => selectVisibleAttachments(resolvedMail.attachments),
    [resolvedMail],
  )

  const handleResolveAttachment = async (
    target: MailAttachment,
    index: number,
  ): Promise<MailAttachment | null> => {
    if (!onLoadFullDetail) {
      Dialog.alert({ title: "无法预览", message: "该附件内容为空" })
      return null
    }

    const result = await onLoadFullDetail()
    if (!result.ok) {
      Dialog.alert({ title: "附件加载失败", message: result.error.message })
      return null
    }

    setResolvedMail(result.data)
    const nextVisible = selectVisibleAttachments(result.data.attachments)
    const matched =
      nextVisible.find(
        entry =>
          entry.filename === target.filename &&
          entry.size === target.size &&
          Boolean(entry.content || entry.localPath),
      ) ??
      nextVisible.find(
        entry => entry.filename === target.filename && Boolean(entry.content || entry.localPath),
      ) ??
      nextVisible[index]

    if (!matched || (!matched.content && !matched.localPath)) {
      Dialog.alert({ title: "无法预览", message: "未能在原邮件中找到该附件内容。" })
      return null
    }
    return matched
  }

  const canToggleMode = Boolean(readableHtml && plainText)

  useEffect(() => {
    void webViewController
      .setSettings({
        showsVerticalScrollIndicator: false,
        showsHorizontalScrollIndicator: false,
      })
      .catch(error => {
        console.warn("[rich-sheet] 配置 WebView 滚动条失败:", error)
      })
    return () => {
      webViewController.dispose()
    }
  }, [])

  useEffect(() => {
    if (!readableHtml) return
    webViewController.loadHTML(readableHtml)
  }, [readableHtml])

  return (
    <NavigationStack>
      <ZStack
        navigationTitle="原件排版"
        navigationBarTitleDisplayMode="inline"
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
        toolbar={{
          cancellationAction: (
            <Button title="关闭" action={() => dismiss()} />
          ),
          topBarTrailing: canToggleMode ? (
            <Button
              title={viewMode === "html" ? "纯文本" : "富文本"}
              action={() =>
                setViewMode(prev => (prev === "html" ? "text" : "html"))
              }
            />
          ) : (
            <HStack spacing={0}>
              <Image systemName="doc.text" font={14} foregroundStyle="clear" />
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
          <MailHeader
            mail={resolvedMail}
            translatedSubject={null}
            showingTranslation={false}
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
                viewMode={viewMode}
                readableHtml={readableHtml}
                plainText={plainText}
                translating={false}
                webViewController={webViewController}
              />
            </VStack>
          </VStack>

          <MailAttachmentList
            attachments={visibleAttachments}
            scope={scope}
            onResolveAttachment={onLoadFullDetail ? handleResolveAttachment : undefined}
          />
        </VStack>
      </ZStack>
    </NavigationStack>
  )
}
