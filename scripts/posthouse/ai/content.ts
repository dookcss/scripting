import { htmlToReadableText, truncateContent } from "../common"
import type { MailMessageDetail } from "../core/types"
import type { PreparedAiContent } from "./types"

export const AI_CONTENT_LIMITS = {
  summary: 12_0000,
  rewrite: 12_0000,
  reply: 8_000,
} as const

function formatAddresses(addresses: MailMessageDetail["from"]): string {
  return addresses
    .map(item => item.name ? `${item.name} <${item.address}>` : item.address)
    .join(", ")
}

export function prepareSummaryContent(mail: MailMessageDetail): PreparedAiContent {
  const body = mail.text.trim() || htmlToReadableText(mail.html)
  const source = [
    `主题：${mail.subject || "(无主题)"}`,
    `发件人：${formatAddresses(mail.from) || "(未知)"}`,
    mail.date ? `日期：${mail.date}` : "",
    "正文：",
    body,
  ].filter(Boolean).join("\n")
  return truncateContent(source, AI_CONTENT_LIMITS.summary)
}

export function prepareReplyContent(mail: MailMessageDetail): PreparedAiContent {
  const body = mail.text.trim() || htmlToReadableText(mail.html)
  const source = [
    `主题：${mail.subject || "(无主题)"}`,
    `发件人：${formatAddresses(mail.from) || "(未知)"}`,
    "正文：",
    body,
  ].filter(Boolean).join("\n")
  return truncateContent(source, AI_CONTENT_LIMITS.reply)
}

export function prepareRewriteContent(content: string): PreparedAiContent {
  return truncateContent(content, AI_CONTENT_LIMITS.rewrite)
}

export function cleanTextResult(value: string): string {
  return value.trim()
}
