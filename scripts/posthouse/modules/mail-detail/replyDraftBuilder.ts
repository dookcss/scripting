import {
  formatMailDateTime,
  htmlToReadableText,
  selectVisibleAttachments,
} from "../../common"
import { readAttachmentBase64Sync } from "../../core"
import type { MailMessageDetail } from "../../core"

export type ForwardedAttachmentSource = {
  filename: string
  content: string
  mimeType: string
  size: number
}

export type ReplyDraft = {
  to: string
  cc: string
  subject: string
  body: string
  quotedText: string
  inReplyTo: string
  references: string
  forwardedAttachments?: ForwardedAttachmentSource[]
}

const REPLY_PREFIX = "Re: "
const FORWARD_PREFIX = "Fwd: "

function withPrefix(subject: string, prefix: string): string {
  const value = subject.trim()
  if (!value) return prefix.trim()
  if (value.toLowerCase().startsWith(prefix.trim().toLowerCase())) return value
  return `${prefix}${value}`
}

function quoteBody(mail: MailMessageDetail): string {
  const source = mail.text?.trim()
    ? mail.text.trim()
    : mail.html?.trim()
      ? htmlToReadableText(mail.html)
      : ""
  if (!source) return ""
  return source
    .split("\n")
    .map(line => `> ${line}`)
    .join("\n")
}

function buildQuoteHeader(mail: MailMessageDetail): string {
  const sender =
    mail.from?.[0]?.name || mail.from?.[0]?.address || "对方"
  const time = mail.date ? formatMailDateTime(mail.date) : ""
  return time ? `${time}，${sender} 写道：` : `${sender} 写道：`
}

function buildQuotedBlock(mail: MailMessageDetail): string {
  const quote = quoteBody(mail)
  if (!quote) return ""
  return `${buildQuoteHeader(mail)}\n${quote}`
}

function buildReferences(mail: MailMessageDetail): string {
  const messageId = mail.messageId?.trim() || ""
  const existing = mail.references?.trim() || ""
  if (!existing) return messageId
  if (!messageId) return existing
  return `${existing} ${messageId}`.trim()
}

function resolveReplyTarget(mail: MailMessageDetail): string {
  return (
    mail.replyTo?.[0]?.address?.trim() ||
    mail.from?.[0]?.address?.trim() ||
    ""
  )
}

export function buildReplyDraft(mail: MailMessageDetail): ReplyDraft {
  return {
    to: resolveReplyTarget(mail),
    cc: "",
    subject: withPrefix(mail.subject || "", REPLY_PREFIX),
    body: "",
    quotedText: buildQuotedBlock(mail),
    inReplyTo: mail.messageId?.trim() || "",
    references: buildReferences(mail),
  }
}

export function buildReplyAllDraft(
  mail: MailMessageDetail,
  selfAddress: string,
): ReplyDraft {
  const base = buildReplyDraft(mail)
  const self = selfAddress.trim().toLowerCase()
  const primary = base.to.trim().toLowerCase()

  const seen = new Set<string>([self, primary].filter(Boolean))
  const others: string[] = []

  for (const item of [...(mail.to ?? []), ...(mail.cc ?? [])]) {
    const address = item.address?.trim()
    if (!address) continue

    const key = address.toLowerCase()
    if (seen.has(key)) continue
    seen.add(key)
    others.push(address)
  }

  return { ...base, cc: others.join(", ") }
}

export function withSuggestedBody(
  draft: ReplyDraft,
  body: string,
): ReplyDraft {
  return { ...draft, body }
}

export function buildForwardDraft(mail: MailMessageDetail): ReplyDraft {
  const visibleAttachments = selectVisibleAttachments(mail.attachments)
  const forwardedAttachments: ForwardedAttachmentSource[] = visibleAttachments
    .map(item => {
      const content = readAttachmentBase64Sync(item)
      if (!content) return null
      return {
        filename: item.filename,
        content,
        mimeType: item.mimeType || "application/octet-stream",
        size: item.size || Math.round((content.length * 3) / 4),
      }
    })
    .filter((item): item is ForwardedAttachmentSource => item !== null)

  return {
    to: "",
    cc: "",
    subject: withPrefix(mail.subject || "", FORWARD_PREFIX),
    body: "",
    quotedText: buildQuotedBlock(mail),

    inReplyTo: "",
    references: "",
    forwardedAttachments,
  }
}
