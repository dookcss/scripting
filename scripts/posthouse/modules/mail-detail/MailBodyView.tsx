import { ScrollView, Text, VStack, WebView } from "scripting"
import { EmptyStateView, LoadingStateView, TOOL_RAIL_CONTENT_RESERVE } from "../../common"
import type { MailViewMode, MailWebViewController } from "./useMailDetailController"

type MailBodyViewProps = {
  viewMode: MailViewMode

  readableHtml: string | null
  plainText: string
  translating: boolean

  webViewController: MailWebViewController
}

const TEXT_BOTTOM_INSET = TOOL_RAIL_CONTENT_RESERVE

export function MailBodyView({
  viewMode,
  readableHtml,
  plainText,
  translating,
  webViewController,
}: MailBodyViewProps) {
  if (translating) {
    return <LoadingStateView message="正在翻译全文，请稍候…" fills={true} />
  }

  if (viewMode === "html" && readableHtml) {
    return (
      <VStack
        alignment="leading"
        spacing={0}
        frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
      >
        <WebView controller={webViewController} />
      </VStack>
    )
  }

  if (plainText) {
    return (
      <ScrollView
        scrollIndicator="never"
        padding={{ top: 16, horizontal: 16, bottom: TEXT_BOTTOM_INSET }}
      >
        <Text font={15} multilineTextAlignment="leading" textSelection={true}>
          {plainText}
        </Text>
      </ScrollView>
    )
  }

  return (
    <VStack
      alignment="center"
      spacing={0}
      frame={{ maxWidth: "infinity", maxHeight: "infinity" }}
    >
      <EmptyStateView systemImage="doc.plaintext" title="此邮件没有正文内容" />
    </VStack>
  )
}
