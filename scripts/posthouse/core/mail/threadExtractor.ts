import { htmlToReadableText } from "../../common"
import type { MailAddress, MailMessageDetail, MailMessageSummary } from "../types"

export type ThreadMessageStatus = "synced" | "sending" | "failed"

export type ThreadMessageItem = {
  key: string
  uid: number
  folder: string
  mail: MailMessageDetail
  isFromSelf: boolean
  cleanBody: string
  quotedText: string
  hasQuotedHistory: boolean
  isRichHtml: boolean
  status: ThreadMessageStatus
  localId?: string
  isQuotedFallback?: boolean
  sortOrderHint?: number
}

export type ExtractedReplyContent = {
  cleanBody: string
  quotedText: string
  hasQuotedHistory: boolean
}

const SUBJECT_PREFIX_PATTERN =
  /^(?:\s*(?:re|fwd|fw|aw|sv|antw|回复|答复|转发)\s*[:：]\s*)+/i

const SEPARATOR_LINE_PATTERNS: readonly RegExp[] = [
  /^[-—_=*]{2,}\s*(?:原始邮件|回复的原邮件|原邮件|Original Message|Forwarded message|转发的邮件)\s*[-—_=*]{2,}\s*$/i,
  /^[-_]{6,}\s*$/,
]

const WROTE_LINE_PATTERN = /^.{0,160}(?:写道|說道|wrote)\s*[:：]\s*$/i
const WROTE_ON_START_PATTERN = /^(?:On\s+.{4,}|在\s*.{4,})$/i
const INVISIBLE_CHAR_PATTERN = /[\s\u200B-\u200D\u2060\uFEFF\u00A0]+/g
const NEUTRAL_FALLBACK_MIN_CHARS = 12
const EMAIL_ADDRESS_PATTERN =
  /[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)+/

const CN_HEADER_START = /^(?:\|\s*)?(?:发件人|来自|寄件人)\s*(?:\|\s*|[:：])/
const CN_HEADER_FOLLOW = /^(?:\|\s*)?(?:发送时间|发送日期|时间|日期|收件人|主题)\s*(?:\|\s*|[:：])/
const EN_HEADER_START = /^From\s*:/i
const EN_HEADER_FOLLOW = /^(?:Sent|Date|To|Subject)\s*:/i

const SIGNATURE_PATTERNS: readonly RegExp[] = [
  /^--\s*$/,
  /^发自我的\s*(?:iPhone|iPad|Mac|手机|邮箱)/i,
  /^Sent from my\s+(?:iPhone|iPad|Mac|Android|Mail)/i,
  /^Get Outlook for\s+/i,
]

const INLINE_QUOTE_PATTERNS: readonly RegExp[] = [
  /\s+>\s*(?:\d{4}[年/\-.]\s*\d{1,2}[月/\-.]\s*\d{1,2}日?|\d{1,2}[月/]\d{1,2})[^>\n]{0,100}(?:写道|說道|wrote)\s*[:：]/i,
  /\s+(?:On\s+(?:Mon|Tue|Wed|Thu|Fri|Sat|Sun|[A-Z][a-z]{2})[^\n]{4,140}wrote\s*:)/i,
  /\s+[-—_=*]{2,}\s*(?:原始邮件|回复的原邮件|原邮件|Original Message|Forwarded message)\s*[-—_=*]{2,}/i,
]

const TRAILING_SIGNATURE_PATTERNS: readonly RegExp[] = [
  /(?:\s+|[\u3002.!！?？])(发自我的\s*(?:iPhone|iPad|Mac|华为手机|小米手机|手机|邮箱).*)$/i,
  /(?:\s+)(Sent from my\s+(?:iPhone|iPad|Mac|Android|Mail).*)$/i,
  /(?:\s+)(Get Outlook for\s+(?:iOS|Android).*)$/i,
]

const RICH_HTML_PATTERN =
  /<(?:table|img|svg|iframe)\b|style\s*=\s*["'][^"']*(?:background-color\s*:\s*(?!transparent|inherit|initial|#fff(?:fff)?\b|white\b)|display\s*:\s*(?:flex|grid))/i

const HTML_QUOTE_CUT_PATTERNS: readonly RegExp[] = [
  /<blockquote\b/i,
  /<div[^>]+(?:class|id)\s*=\s*["'][^"']*(?:gmail_quote|netease_mail_quote|qqmail_quote|yahoo_quoted|divRplyFwdMsg|mail-quote|reply_quote)[^"']*["']/i,
  /[-—_=*]{2,}\s*(?:原始邮件|回复的原邮件|Original Message)\s*[-—_=*]{2,}/i,
]

const TIME_DIVIDER_GAP_MS = 5 * 60 * 1000
const LOCAL_SENT_FOLDER = "SENT_LOCAL"
const LOCAL_SENT_BACKWARD_SKEW_MS = 60 * 1000
const LOCAL_SENT_FORWARD_WINDOW_MS = 5 * 60 * 1000

export function normalizeMailSubject(subject: string): string {
  let current = subject.trim()
  while (current) {
    const next = current.replace(SUBJECT_PREFIX_PATTERN, "").trim()
    if (next === current) break
    current = next
  }
  return current.replace(/\s+/g, " ").trim()
}

export function parseMessageIdList(header: string | undefined): string[] {
  if (!header?.trim()) return []
  const result: string[] = []
  const seen = new Set<string>()
  const bracketMatches = header.match(/<[^<>\s]+>/g)
  if (bracketMatches && bracketMatches.length > 0) {
    for (const token of bracketMatches) {
      const normalized = token.trim().toLowerCase()
      if (!normalized || seen.has(normalized)) continue
      seen.add(normalized)
      result.push(normalized)
    }
    return result
  }

  for (const part of header.split(/\s+/)) {
    const trimmed = part.trim().toLowerCase()
    if (!trimmed || seen.has(trimmed)) continue
    seen.add(trimmed)
    result.push(trimmed)
  }
  return result
}

export function collectMessageThreadIds(mail: {
  messageId?: string
  inReplyTo?: string
  references?: string
}): string[] {
  const combined = [
    ...parseMessageIdList(mail.messageId),
    ...parseMessageIdList(mail.inReplyTo),
    ...parseMessageIdList(mail.references),
  ]
  return Array.from(new Set(combined))
}

export function collectParticipantEmails(
  mail: Pick<MailMessageSummary, "from" | "to"> & { cc?: MailAddress[] },
): Set<string> {
  const result = new Set<string>()
  for (const list of [mail.from, mail.to, mail.cc]) {
    if (!list) continue
    for (const item of list) {
      const address = item.address?.trim().toLowerCase()
      if (address) result.add(address)
    }
  }
  return result
}

export function isMailFromSelf(
  mail: Pick<MailMessageSummary, "from">,
  selfEmail: string,
): boolean {
  const self = selfEmail.trim().toLowerCase()
  if (!self) return false
  return (mail.from ?? []).some(
    item => item.address?.trim().toLowerCase() === self,
  )
}

export function detectRichHtml(html: string | undefined): boolean {
  if (!html?.trim()) return false
  let activeSlice = html
  let earliestCut = activeSlice.length
  for (const pattern of HTML_QUOTE_CUT_PATTERNS) {
    const match = pattern.exec(activeSlice)
    if (match && match.index < earliestCut) {
      earliestCut = match.index
    }
  }
  activeSlice = activeSlice.slice(0, earliestCut)
  if (!activeSlice.trim()) return false
  return RICH_HTML_PATTERN.test(activeSlice)
}

function stripLeadingQuoteMarkers(line: string): string {
  return line
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, "")
    .replace(/^(?:\s*>\s*)+/, "")
    .trim()
}

function findQuoteSplitIndex(lines: readonly string[]): number {
  let hasNonEmptyBefore = false

  for (let i = 0; i < lines.length; i++) {
    const trimmed = lines[i].trim()
    if (!trimmed) continue
    const normalized = stripLeadingQuoteMarkers(trimmed)

    if (hasNonEmptyBefore) {
      if (normalized && SEPARATOR_LINE_PATTERNS.some(pattern => pattern.test(normalized))) {
        return i
      }

      if (normalized && WROTE_LINE_PATTERN.test(normalized)) {
        const prevNormalized = i > 0 ? stripLeadingQuoteMarkers(lines[i - 1]) : ""
        if (prevNormalized && WROTE_ON_START_PATTERN.test(prevNormalized)) {
          return i - 1
        }
        return i
      }

      if (normalized && CN_HEADER_START.test(normalized)) {
        const window = lines.slice(i + 1, i + 4)
        if (window.some(line => CN_HEADER_FOLLOW.test(stripLeadingQuoteMarkers(line)))) {
          return i
        }
      }

      if (normalized && EN_HEADER_START.test(normalized)) {
        const window = lines.slice(i + 1, i + 4)
        if (window.some(line => EN_HEADER_FOLLOW.test(stripLeadingQuoteMarkers(line)))) {
          return i
        }
      }

      if (trimmed.startsWith(">")) {
        const tail = lines.slice(i).filter(line => line.trim().length > 0)
        const quotedLines = tail.filter(line => line.trim().startsWith(">"))
        if (quotedLines.length > 0 && quotedLines.length / tail.length >= 0.6) {
          return i
        }
      }

      if (normalized && SIGNATURE_PATTERNS.some(pattern => pattern.test(normalized))) {
        return i
      }
    }

    hasNonEmptyBefore = true
  }

  return -1
}

function stripTrailingInlineSignature(text: string): string {
  let result = text.trim()
  for (const pattern of TRAILING_SIGNATURE_PATTERNS) {
    const match = result.match(pattern)
    if (!match || match.index == null) continue
    const sigPart = match[1]
    const cutIndex = result.lastIndexOf(sigPart)
    if (cutIndex > 0) {
      const candidate = result.slice(0, cutIndex).trim()
      if (candidate) {
        result = candidate
      }
    }
  }
  return result
}

function splitInlineQuote(text: string): { body: string; quoted: string } | null {
  for (const pattern of INLINE_QUOTE_PATTERNS) {
    const match = pattern.exec(text)
    if (!match || match.index <= 0) continue
    const body = text.slice(0, match.index).trim()
    const quoted = text.slice(match.index).trim()
    if (body && quoted) {
      return { body, quoted }
    }
  }
  return null
}

export function extractReplyText(
  text: string | undefined,
  html: string | undefined,
): ExtractedReplyContent {
  const rawSource = text?.trim()
    ? text
    : html?.trim()
      ? htmlToReadableText(html)
      : ""
  const normalized = rawSource
    .replace(/\r\n/g, "\n")
    .replace(/\r/g, "\n")
    .trim()

  if (!normalized) {
    return { cleanBody: "", quotedText: "", hasQuotedHistory: false }
  }

  const lines = normalized.split("\n")
  const splitIndex = findQuoteSplitIndex(lines)

  let rawBody = normalized
  let quotedText = ""
  if (splitIndex > 0) {
    rawBody = lines.slice(0, splitIndex).join("\n").trim()
    quotedText = lines.slice(splitIndex).join("\n").trim()
  }

  const inlineSplit = splitInlineQuote(rawBody)
  if (inlineSplit) {
    rawBody = inlineSplit.body
    quotedText = quotedText
      ? `${inlineSplit.quoted}\n${quotedText}`
      : inlineSplit.quoted
  }

  const cleanBody = stripTrailingInlineSignature(
    rawBody.replace(/\n{3,}/g, "\n\n").trim(),
  )

  if (!cleanBody) {
    return {
      cleanBody: stripTrailingInlineSignature(normalized.replace(/\n{3,}/g, "\n\n")),
      quotedText: "",
      hasQuotedHistory: false,
    }
  }

  return {
    cleanBody,
    quotedText,
    hasQuotedHistory: quotedText.length > 0,
  }
}

export function isSummaryCandidateForThread(
  candidate: MailMessageSummary,
  normalizedAnchorSubject: string,
  anchorParticipants: ReadonlySet<string>,
  selfEmail: string,
): boolean {
  if (!normalizedAnchorSubject) return false
  const candidateSubject = normalizeMailSubject(candidate.subject)
  if (candidateSubject.toLowerCase() !== normalizedAnchorSubject.toLowerCase()) {
    return false
  }

  const candidateParticipants = collectParticipantEmails(candidate)
  const self = selfEmail.trim().toLowerCase()
  const anchorCounterparts = Array.from(anchorParticipants).filter(
    email => email !== self,
  )

  if (anchorCounterparts.length === 0) {
    return candidateParticipants.has(self)
  }

  return anchorCounterparts.some(email => candidateParticipants.has(email))
}

export function isDetailRelatedToThread(
  candidate: MailMessageDetail,
  knownThreadIds: ReadonlySet<string>,
  normalizedAnchorSubject: string,
  anchorParticipants: ReadonlySet<string>,
  selfEmail: string,
): boolean {
  const candidateIds = collectMessageThreadIds(candidate)
  if (candidateIds.some(id => knownThreadIds.has(id))) {
    return true
  }
  return isSummaryCandidateForThread(
    candidate,
    normalizedAnchorSubject,
    anchorParticipants,
    selfEmail,
  )
}

export function parseMailTimestamp(dateString: string | undefined): number {
  if (!dateString) return 0
  const parsed = Date.parse(dateString)
  return Number.isFinite(parsed) ? parsed : 0
}

export function createThreadMessageItem(
  mail: MailMessageDetail,
  folder: string,
  selfEmail: string,
  status: ThreadMessageStatus = "synced",
  localId?: string,
): ThreadMessageItem {
  const extracted = extractReplyText(mail.text, mail.html)
  const messageId = parseMessageIdList(mail.messageId)[0]
  const key = localId
    ? `local:${localId}`
    : messageId
      ? `mid:${messageId}`
      : `${folder}:${mail.uid}`

  return {
    key,
    uid: mail.uid,
    folder,
    mail,
    isFromSelf: isMailFromSelf(mail, selfEmail),
    cleanBody: extracted.cleanBody,
    quotedText: extracted.quotedText,
    hasQuotedHistory: extracted.hasQuotedHistory,
    isRichHtml: detectRichHtml(mail.html),
    status,
    localId,
  }
}

function countLoadedAttachments(mail: MailMessageDetail): number {
  if (!mail.attachments?.length) return 0
  let score = 0
  for (const attachment of mail.attachments) {
    if (attachment.content) {
      score += 2
    } else if (attachment.localPath) {
      score += 1
    }
  }
  return score
}

function isLocalOptimisticItem(item: ThreadMessageItem): boolean {
  return (
    !item.isQuotedFallback &&
    (item.folder === LOCAL_SENT_FOLDER || item.uid <= 0 || Boolean(item.localId))
  )
}

function dedupeLocalOptimisticItems(
  items: readonly ThreadMessageItem[],
): ThreadMessageItem[] {
  const serverItems: ThreadMessageItem[] = []
  const localItems: ThreadMessageItem[] = []

  for (const item of items) {
    if (isLocalOptimisticItem(item)) {
      localItems.push(item)
    } else {
      serverItems.push(item)
    }
  }

  if (localItems.length === 0 || serverItems.length === 0) {
    return [...items]
  }

  const serverByFp = new Map<string, ThreadMessageItem[]>()
  for (const item of serverItems) {
    const fp = buildBodyFingerprint(item.isFromSelf, item.cleanBody)
    if (!fp) continue
    const list = serverByFp.get(fp)
    if (list) {
      list.push(item)
    } else {
      serverByFp.set(fp, [item])
    }
  }

  const matchedServerKeys = new Set<string>()
  const retainedLocalItems: ThreadMessageItem[] = []

  for (const localItem of localItems) {
    if (localItem.status !== "synced") {
      retainedLocalItems.push(localItem)
      continue
    }

    const fp = buildBodyFingerprint(localItem.isFromSelf, localItem.cleanBody)
    const candidates = fp ? serverByFp.get(fp) : undefined
    const localTs = parseMailTimestamp(localItem.mail.date)

    if (!candidates || candidates.length === 0 || localTs <= 0) {
      retainedLocalItems.push(localItem)
      continue
    }

    let bestMatch: ThreadMessageItem | null = null
    let bestAbsDelta = Number.POSITIVE_INFINITY

    for (const candidate of candidates) {
      if (matchedServerKeys.has(candidate.key)) continue
      const serverTs = parseMailTimestamp(candidate.mail.date)
      if (serverTs <= 0) continue
      const delta = serverTs - localTs
      if (
        delta < -LOCAL_SENT_BACKWARD_SKEW_MS ||
        delta > LOCAL_SENT_FORWARD_WINDOW_MS
      ) {
        continue
      }
      const absDelta = Math.abs(delta)
      if (absDelta < bestAbsDelta) {
        bestAbsDelta = absDelta
        bestMatch = candidate
      }
    }

    if (bestMatch) {
      matchedServerKeys.add(bestMatch.key)
    } else {
      retainedLocalItems.push(localItem)
    }
  }

  return [...serverItems, ...retainedLocalItems]
}

export function sortAndDedupeThreadItems(
  items: readonly ThreadMessageItem[],
): ThreadMessageItem[] {
  const realByIdentity = new Map<string, ThreadMessageItem>()
  const fallbackItems: ThreadMessageItem[] = []

  for (const item of items) {
    if (item.isQuotedFallback) {
      fallbackItems.push(item)
      continue
    }

    const messageId = parseMessageIdList(item.mail.messageId)[0]
    const dedupeKey = messageId || item.key
    const existing = realByIdentity.get(dedupeKey)
    if (!existing) {
      realByIdentity.set(dedupeKey, item)
      continue
    }

    const existingIsReal = !isLocalOptimisticItem(existing)
    const itemIsReal = !isLocalOptimisticItem(item)
    const existingAttachmentsLoaded = countLoadedAttachments(existing.mail)
    const itemAttachmentsLoaded = countLoadedAttachments(item.mail)
    const shouldReplace =
      (!existingIsReal && itemIsReal) ||
      (existingIsReal === itemIsReal &&
        ((existing.status !== "synced" && item.status === "synced") ||
          itemAttachmentsLoaded > existingAttachmentsLoaded ||
          (itemAttachmentsLoaded === existingAttachmentsLoaded &&
            existing.mail.html.length === 0 &&
            item.mail.html.length > 0)))
    if (shouldReplace) {
      const mergedSortHint = item.sortOrderHint ?? existing.sortOrderHint
      realByIdentity.set(
        dedupeKey,
        mergedSortHint != null && item.sortOrderHint == null
          ? { ...item, sortOrderHint: mergedSortHint }
          : item,
      )
    }
  }

  const realItems = dedupeLocalOptimisticItems(Array.from(realByIdentity.values()))
  const realByFingerprint = new Map<string, ThreadMessageItem>()
  const realByNeutralFingerprint = new Map<string, ThreadMessageItem>()
  for (const item of realItems) {
    const fp = buildBodyFingerprint(item.isFromSelf, item.cleanBody)
    if (fp && !realByFingerprint.has(fp)) {
      realByFingerprint.set(fp, item)
    }
    const neutralFp = buildNeutralBodyFingerprint(item.cleanBody)
    if (neutralFp && !realByNeutralFingerprint.has(neutralFp)) {
      realByNeutralFingerprint.set(neutralFp, item)
    }
  }

  const inheritedHintByKey = new Map<string, number>()
  const dedupedFallbacks: ThreadMessageItem[] = []
  const seenFallbackFingerprints = new Set<string>()
  for (const item of fallbackItems) {
    const fp = buildBodyFingerprint(item.isFromSelf, item.cleanBody)
    const neutralFp = buildNeutralBodyFingerprint(item.cleanBody)
    const matchedReal =
      (fp ? realByFingerprint.get(fp) : undefined) ??
      (neutralFp ? realByNeutralFingerprint.get(neutralFp) : undefined)
    if (matchedReal) {
      if (
        matchedReal.sortOrderHint == null &&
        item.sortOrderHint != null &&
        !inheritedHintByKey.has(matchedReal.key)
      ) {
        inheritedHintByKey.set(matchedReal.key, item.sortOrderHint)
      }
      continue
    }
    const fallbackDedupeFp = neutralFp || fp
    if (fallbackDedupeFp && seenFallbackFingerprints.has(fallbackDedupeFp)) {
      continue
    }
    if (fallbackDedupeFp) seenFallbackFingerprints.add(fallbackDedupeFp)
    dedupedFallbacks.push(item)
  }

  const mergedItems = [
    ...realItems.map(item => {
      const inherited = inheritedHintByKey.get(item.key)
      return inherited != null ? { ...item, sortOrderHint: inherited } : item
    }),
    ...dedupedFallbacks,
  ]

  return mergedItems.sort((left, right) => {
    const leftTs = parseMailTimestamp(left.mail.date)
    const rightTs = parseMailTimestamp(right.mail.date)
    const minuteDiff = Math.floor(leftTs / 60000) - Math.floor(rightTs / 60000)
    if (minuteDiff !== 0) return leftTs - rightTs

    const leftHint = left.sortOrderHint ?? 0
    const rightHint = right.sortOrderHint ?? 0
    if (leftHint !== rightHint) return leftHint - rightHint

    if (leftTs !== rightTs) return leftTs - rightTs
    return left.uid - right.uid
  })
}

function normalizeBodyForFingerprint(cleanBody: string): string {
  return cleanBody.replace(INVISIBLE_CHAR_PATTERN, "").toLowerCase().slice(0, 64)
}

function buildBodyFingerprint(isFromSelf: boolean, cleanBody: string): string {
  const compact = normalizeBodyForFingerprint(cleanBody)
  if (!compact) return ""
  return `${isFromSelf ? "self" : "other"}::${compact}`
}

function buildNeutralBodyFingerprint(cleanBody: string): string {
  const compact = normalizeBodyForFingerprint(cleanBody)
  if (compact.length < NEUTRAL_FALLBACK_MIN_CHARS) return ""
  return compact
}

function parseFlexibleQuoteDate(rawDate: string, fallbackMs: number): string {
  const isPm = /(?:下午|晚上|\bPM\b)/i.test(rawDate)
  const isAm = /(?:上午|凌晨|\bAM\b)/i.test(rawDate)
  const cleaned = rawDate
    .trim()
    .replace(/年|\./g, "/")
    .replace(/月/g, "/")
    .replace(/日/g, " ")
    .replace(/[,，]/g, " ")
    .replace(/(?:星期|周)[一二三四五六日天]/g, " ")
    .replace(/(?:上午|下午|凌晨|中午|晚上|\bAM\b|\bPM\b)/gi, " ")
    .replace(/\s+/g, " ")
    .trim()

  const cnMatch = cleaned.match(
    /(\d{4})\/(\d{1,2})\/(\d{1,2})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/,
  )
  if (cnMatch) {
    const year = Number(cnMatch[1])
    const month = Number(cnMatch[2]) - 1
    const day = Number(cnMatch[3])
    let hour = cnMatch[4] ? Number(cnMatch[4]) : 0
    if (cnMatch[4]) {
      if (isPm && hour < 12) hour += 12
      else if (isAm && hour === 12) hour = 0
    }
    const minute = cnMatch[5] ? Number(cnMatch[5]) : 0
    const second = cnMatch[6] ? Number(cnMatch[6]) : 0
    const date = new Date(year, month, day, hour, minute, second)
    if (!Number.isNaN(date.getTime())) return date.toISOString()
  }

  const parsed = Date.parse(cleaned)
  if (Number.isFinite(parsed)) return new Date(parsed).toISOString()
  return new Date(fallbackMs).toISOString()
}

function parseSenderToken(rawSender: string): MailAddress {
  const trimmed = rawSender
    .replace(/[\u200B-\u200D\u2060\uFEFF]/g, "")
    .trim()
    .replace(/^["']|["']$/g, "")
  const bracketMatch = trimmed.match(/^(.*?)\s*<([^<>\s]+@[^<>\s]+)>$/)
  if (bracketMatch) {
    return {
      name: bracketMatch[1].trim().replace(/^["']|["']$/g, "") || undefined,
      address: bracketMatch[2].trim(),
    }
  }
  const emailMatch = trimmed.match(EMAIL_ADDRESS_PATTERN)
  if (emailMatch) {
    const address = emailMatch[0].trim()
    const beforeEmail = trimmed.slice(0, emailMatch.index).trim()
    const name = beforeEmail.replace(/[<>()\[\]"',，:：]/g, "").trim()
    return { name: name || undefined, address }
  }
  return { name: trimmed || "对方", address: trimmed }
}

function parseQuotedBlockHeader(lines: readonly string[]): {
  sender: MailAddress
  dateRaw: string
  bodyStartLine: number
} | null {
  let firstIdx = 0
  while (firstIdx < lines.length && !stripLeadingQuoteMarkers(lines[firstIdx])) {
    firstIdx++
  }
  if (firstIdx >= lines.length) return null

  const firstLine = stripLeadingQuoteMarkers(lines[firstIdx])
  const secondLine = lines[firstIdx + 1] ? stripLeadingQuoteMarkers(lines[firstIdx + 1]) : ""
  const cnWrotePattern =
    /^(?:在\s*)?(\d{4}[年/\-.]\s*\d{1,2}[月/\-.]\s*\d{1,2}日?(?:\s*(?:[,，]\s*|\s+)(?:(?:星期|周)[一二三四五六日天]\s*)?(?:上午|下午|凌晨|中午|晚上)?\s*\d{1,2}:\d{2}(?::\d{2})?(?:\s*(?:AM|PM))?)?)\s*[,，]?\s*(.+?)\s*(?:写道|說道|wrote)\s*[:：]\s*$/i

  const cnWroteMatch = firstLine.match(cnWrotePattern)
  if (cnWroteMatch) {
    return {
      dateRaw: cnWroteMatch[1],
      sender: parseSenderToken(cnWroteMatch[2]),
      bodyStartLine: firstIdx + 1,
    }
  }

  const combinedWrote = secondLine ? `${firstLine} ${secondLine}` : firstLine
  const combinedCnWroteMatch = combinedWrote.match(cnWrotePattern)
  if (combinedCnWroteMatch && secondLine && WROTE_LINE_PATTERN.test(secondLine)) {
    return {
      dateRaw: combinedCnWroteMatch[1],
      sender: parseSenderToken(combinedCnWroteMatch[2]),
      bodyStartLine: firstIdx + 2,
    }
  }

  const enWroteMatch = combinedWrote.match(
    /^On\s+(.{6,60}?)\s*,?\s+(.{2,100}?)\s+wrote\s*:\s*$/i,
  )
  if (enWroteMatch && WROTE_LINE_PATTERN.test(firstLine)) {
    return {
      dateRaw: enWroteMatch[1],
      sender: parseSenderToken(enWroteMatch[2]),
      bodyStartLine: firstIdx + 1,
    }
  }
  if (enWroteMatch && WROTE_LINE_PATTERN.test(secondLine)) {
    return {
      dateRaw: enWroteMatch[1],
      sender: parseSenderToken(enWroteMatch[2]),
      bodyStartLine: firstIdx + 2,
    }
  }

  const shortWroteMatch = firstLine.match(/^(.{1,80}?)\s*(?:写道|說道|wrote)\s*[:：]\s*$/i)
  if (shortWroteMatch) {
    return {
      dateRaw: "",
      sender: parseSenderToken(shortWroteMatch[1]),
      bodyStartLine: firstIdx + 1,
    }
  }

  let scanIdx = firstIdx
  if (SEPARATOR_LINE_PATTERNS.some(pattern => pattern.test(firstLine))) {
    scanIdx++
  }
  let senderRaw = ""
  let dateRaw = ""
  let consumedHeaders = 0
  while (scanIdx < Math.min(lines.length, firstIdx + 8)) {
    const line = stripLeadingQuoteMarkers(lines[scanIdx])
    if (!line) {
      if (consumedHeaders > 0) {
        scanIdx++
        break
      }
      scanIdx++
      continue
    }
    const fromMatch = line.match(/^(?:\|\s*)?(?:发件人|来自|寄件人|From)\s*(?:\|\s*|[:：])\s*(.+?)\s*\|?$/i)
    const dateMatch = line.match(/^(?:\|\s*)?(?:发送时间|发送日期|时间|日期|Sent|Date)\s*(?:\|\s*|[:：])\s*(.+?)\s*\|?$/i)
    const otherHeader = /^(?:\|\s*)?(?:收件人|抄送|主题|To|Cc|Subject)\s*(?:\|\s*|[:：])/i.test(line)
    if (fromMatch) {
      senderRaw = fromMatch[1].trim()
      consumedHeaders++
      scanIdx++
      continue
    }
    if (dateMatch) {
      dateRaw = dateMatch[1].trim()
      consumedHeaders++
      scanIdx++
      continue
    }
    if (otherHeader) {
      consumedHeaders++
      scanIdx++
      continue
    }
    break
  }

  if (senderRaw) {
    return {
      sender: parseSenderToken(senderRaw),
      dateRaw,
      bodyStartLine: scanIdx,
    }
  }

  return null
}

function stripOneQuoteLevel(lines: readonly string[]): string[] {
  return lines.map(line => line.replace(/^\s*>\s?/, ""))
}

function matchesSelfSender(
  sender: MailAddress,
  selfEmail: string,
  selfName?: string,
): boolean {
  const self = selfEmail.trim().toLowerCase()
  const selfLocal = self.split("@")[0] || ""
  const addr = sender.address?.trim().toLowerCase() || ""
  const name = sender.name?.trim().toLowerCase() || ""

  if (self && (addr === self || name === self)) return true
  if (selfLocal && (addr === selfLocal || name === selfLocal)) return true
  if (selfName?.trim() && name === selfName.trim().toLowerCase()) return true
  return false
}

export function extractQuotedThreadFallbacks(
  anchorMail: MailMessageDetail,
  selfEmail: string,
  selfName?: string,
): ThreadMessageItem[] {
  const topExtracted = extractReplyText(anchorMail.text, anchorMail.html)
  if (!topExtracted.hasQuotedHistory || !topExtracted.quotedText) {
    return []
  }

  const results: ThreadMessageItem[] = []
  let currentQuoted = topExtracted.quotedText
  const anchorMs = parseMailTimestamp(anchorMail.date) || Date.now()
  const maxDepth = 12

  for (let depth = 1; depth <= maxDepth; depth++) {
    const rawLines = currentQuoted.split("\n")
    const header = parseQuotedBlockHeader(rawLines)
    if (!header) break

    const remainingLines = stripOneQuoteLevel(rawLines.slice(header.bodyStartLine))
    const remainingText = remainingLines.join("\n").trim()
    if (!remainingText) break

    const layerExtracted = extractReplyText(remainingText, "")
    if (!layerExtracted.cleanBody) break

    const dateIso = parseFlexibleQuoteDate(
      header.dateRaw,
      anchorMs - depth * 60_000,
    )
    const fromSelf = matchesSelfSender(header.sender, selfEmail, selfName)
    const normalizedSender: MailAddress = fromSelf
      ? { name: selfName || header.sender.name || selfEmail, address: selfEmail }
      : header.sender

    const syntheticMail: MailMessageDetail = {
      uid: -(depth + 100),
      seq: 0,
      subject: anchorMail.subject,
      from: [normalizedSender],
      to: fromSelf ? anchorMail.from : [{ address: selfEmail }],
      cc: [],
      bcc: [],
      replyTo: [],
      date: dateIso,
      seen: true,
      flagged: false,
      hasAttachment: false,
      snippet: layerExtracted.cleanBody.slice(0, 100),
      size: layerExtracted.cleanBody.length,
      text: layerExtracted.cleanBody,
      html: "",
      messageId: "",
      inReplyTo: "",
      references: "",
      attachments: [],
    }

    results.push({
      key: `quoted:${anchorMail.uid}:${depth}`,
      uid: syntheticMail.uid,
      folder: "QUOTED_HISTORY",
      mail: syntheticMail,
      isFromSelf: fromSelf,
      cleanBody: layerExtracted.cleanBody,
      quotedText: "",
      hasQuotedHistory: false,
      isRichHtml: false,
      status: "synced",
      isQuotedFallback: true,
      sortOrderHint: -depth,
    })

    if (!layerExtracted.hasQuotedHistory || !layerExtracted.quotedText) {
      break
    }
    currentQuoted = layerExtracted.quotedText
  }

  return results
}

export function shouldShowThreadTimeDivider(
  previousDate: string | undefined,
  currentDate: string | undefined,
): boolean {
  if (!currentDate) return false
  if (!previousDate) return true

  const prevMs = parseMailTimestamp(previousDate)
  const currMs = parseMailTimestamp(currentDate)
  if (prevMs === 0 || currMs === 0) return false
  if (Math.abs(currMs - prevMs) >= TIME_DIVIDER_GAP_MS) return true

  const prev = new Date(prevMs)
  const curr = new Date(currMs)
  return (
    prev.getFullYear() !== curr.getFullYear() ||
    prev.getMonth() !== curr.getMonth() ||
    prev.getDate() !== curr.getDate()
  )
}

export function resolveQuickReplyTarget(
  items: readonly ThreadMessageItem[],
  selfEmail: string,
  fallbackMail: MailMessageDetail,
): {
  anchorMail: MailMessageDetail
  toAddress: string
  references: string
} {
  const self = selfEmail.trim().toLowerCase()
  const syncedItems = items.filter(item => item.status !== "failed")
  const latestFromOther = [...syncedItems]
    .reverse()
    .find(item => !item.isFromSelf)
  const latestItem = syncedItems[syncedItems.length - 1]
  const anchorMail = latestFromOther?.mail ?? latestItem?.mail ?? fallbackMail

  const otherRecipient =
    latestFromOther?.mail.replyTo?.[0]?.address?.trim() ||
    latestFromOther?.mail.from?.[0]?.address?.trim() ||
    anchorMail.to?.find(
      item => item.address?.trim().toLowerCase() !== self,
    )?.address?.trim() ||
    anchorMail.from?.[0]?.address?.trim() ||
    ""

  const allMessageIds: string[] = []
  const seen = new Set<string>()
  for (const item of syncedItems) {
    for (const id of [
      ...parseMessageIdList(item.mail.references),
      ...parseMessageIdList(item.mail.messageId),
    ]) {
      if (seen.has(id)) continue
      seen.add(id)
      allMessageIds.push(id)
    }
  }
  const latestRefIds = allMessageIds.slice(-12)

  return {
    anchorMail: latestItem?.mail ?? anchorMail,
    toAddress: otherRecipient,
    references: latestRefIds.join(" "),
  }
}

export function hasMultipleSenders(
  items: readonly ThreadMessageItem[],
): boolean {
  const externalSenders = new Set<string>()
  for (const item of items) {
    if (item.isFromSelf) continue
    const address = item.mail.from?.[0]?.address?.trim().toLowerCase()
    if (address) externalSenders.add(address)
  }
  return externalSenders.size > 1
}

export function resolveReplyRecipientLabel(
  items: readonly ThreadMessageItem[],
  selfEmail: string,
  fallbackMail: MailMessageDetail,
): string {
  const self = selfEmail.trim().toLowerCase()
  const latestFromOther = [...items]
    .reverse()
    .find(item => !item.isFromSelf && item.status !== "failed")
  const candidate =
    latestFromOther?.mail.from?.[0] ??
    fallbackMail.to?.find(
      item => item.address?.trim().toLowerCase() !== self,
    ) ??
    fallbackMail.from?.[0]

  if (!candidate) return "对方"
  if (candidate.name?.trim()) return candidate.name.trim()
  const address = candidate.address?.trim() || ""
  return address.split("@")[0] || address || "对方"
}
