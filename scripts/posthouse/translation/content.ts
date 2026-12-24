import { decodeHtmlEntities, truncateContent } from "../common"
import type { MailMessageDetail } from "../core/types"

export const TRANSLATION_LIMITS = {
  subject: 5000,
  text: 30_0000,
  htmlText: 40_0000,
} as const

export type PreparedTranslation = {
  subject: string
  subjectTruncated: boolean
  text: string | null
  textTruncated: boolean
  plan: HtmlTranslationPlan | null
}

export function prepareTranslationInput(mail: MailMessageDetail): PreparedTranslation {
  const subject = truncateContent(
    (mail.subject || "").replace(/[\r\n]+/g, " "),
    TRANSLATION_LIMITS.subject,
  )
  const text = mail.text ? truncateContent(mail.text, TRANSLATION_LIMITS.text) : null
  const plan = mail.html ? prepareTranslationHtml(mail.html) : null

  return {
    subject: subject.content,
    subjectTruncated: subject.truncated,
    text: text?.content ?? null,
    textTruncated: text?.truncated ?? false,
    plan,
  }
}

export function hasTranslatableContent(prepared: PreparedTranslation): boolean {
  return Boolean(
    prepared.subject ||
      prepared.text ||
      prepared.plan?.segments.length,
  )
}

export type HtmlTranslationSegment = {
  id: number
  start: number
  end: number
  leadingWhitespace: string
  trailingWhitespace: string
  text: string
}

export type HtmlTranslationPlan = {
  html: string
  segments: HtmlTranslationSegment[]
  truncated: boolean
}

type HtmlStackEntry = {
  name: string
  excluded: boolean
}

const HTML_TRANSLATION_EXCLUDED_TAGS = new Set([
  "canvas",
  "code",
  "head",
  "iframe",
  "kbd",
  "math",
  "noscript",
  "object",
  "pre",
  "samp",
  "script",
  "style",
  "svg",
  "template",
  "textarea",
])

const HTML_VOID_TAGS = new Set([
  "area",
  "base",
  "br",
  "col",
  "embed",
  "hr",
  "img",
  "input",
  "link",
  "meta",
  "param",
  "source",
  "track",
  "wbr",
])

function readMarkupEnd(html: string, start: number): number {
  if (html.startsWith("<!--", start)) {
    const end = html.indexOf("-->", start + 4)
    return end < 0 ? html.length : end + 3
  }
  if (html.startsWith("<![CDATA[", start)) {
    const end = html.indexOf("]]>", start + 9)
    return end < 0 ? html.length : end + 3
  }

  let quote = ""
  for (let index = start + 1; index < html.length; index++) {
    const character = html[index]
    if (quote) {
      if (character === quote) quote = ""
      continue
    }
    if (character === '"' || character === "'") {
      quote = character
      continue
    }
    if (character === ">") return index + 1
  }
  return html.length
}

function isMarkupStart(html: string, index: number): boolean {
  const rest = html.slice(index)
  return (
    rest.startsWith("<!--") ||
    rest.startsWith("<![CDATA[") ||
    /^<![A-Za-z]/.test(rest) ||
    /^<\?/.test(rest) ||
    /^<\/?[A-Za-z][\w:-]*/.test(rest)
  )
}

function getTagName(markup: string): string {
  return markup.match(/^<\s*\/?\s*([A-Za-z][\w:-]*)/)?.[1]?.toLowerCase() || ""
}

function hasHiddenPresentation(markup: string): boolean {
  if (/(?:\s|<)hidden(?:\s|=|\/?>)/i.test(markup)) return true
  if (/\saria-hidden\s*=\s*(?:"true"|'true'|true)(?=\s|\/?>)/i.test(markup)) return true

  const styleMatch = markup.match(/\sstyle\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/i)
  const style = styleMatch?.[1] || styleMatch?.[2] || styleMatch?.[3] || ""
  return /(?:display\s*:\s*none|visibility\s*:\s*hidden|mso-hide\s*:\s*all)/i.test(style)
}

function chooseTextChunkEnd(raw: string, start: number, maxCharacters: number): number {
  const hardEnd = Math.min(raw.length, start + maxCharacters)
  if (hardEnd >= raw.length) return raw.length

  const minimum = start + Math.floor((hardEnd - start) * 0.7)
  let end = hardEnd
  for (let index = hardEnd - 1; index >= minimum; index--) {
    if (/[\s。！？；，.!?;,]/.test(raw[index])) {
      end = index + 1
      break
    }
  }

  const ampersand = raw.lastIndexOf("&", end - 1)
  const semicolon = raw.lastIndexOf(";", end - 1)
  if (ampersand > semicolon) {
    if (ampersand > start) {
      end = ampersand
    } else {
      const entityEnd = raw.indexOf(";", end)
      if (entityEnd >= 0) end = entityEnd + 1
    }
  }

  return end > start ? end : hardEnd
}

function createTranslationSegment(
  id: number,
  raw: string,
  start: number,
  end: number,
): HtmlTranslationSegment | null {
  const leadingWhitespace = raw.match(/^\s*/)?.[0] || ""
  const trailingWhitespace = raw.match(/\s*$/)?.[0] || ""
  const coreEnd = raw.length - trailingWhitespace.length
  const core = raw.slice(leadingWhitespace.length, coreEnd)
  const text = decodeHtmlEntities(core).trim()
  if (!text) return null

  return {
    id,
    start,
    end,
    leadingWhitespace,
    trailingWhitespace,
    text,
  }
}

export function prepareTranslationHtml(html: string): HtmlTranslationPlan {
  const segments: HtmlTranslationSegment[] = []
  const stack: HtmlStackEntry[] = []
  let translatedCharacterCount = 0
  let truncated = false
  let cursor = 0

  const appendText = (start: number, end: number) => {
    if (stack[stack.length - 1]?.excluded) return

    const raw = html.slice(start, end)
    if (!decodeHtmlEntities(raw).trim()) return

    let offset = 0
    while (offset < raw.length) {
      const remaining = TRANSLATION_LIMITS.htmlText - translatedCharacterCount
      if (remaining <= 0) {
        truncated = true
        return
      }

      const chunkEnd = chooseTextChunkEnd(raw, offset, remaining)
      const chunk = raw.slice(offset, chunkEnd)
      const segment = createTranslationSegment(
        segments.length,
        chunk,
        start + offset,
        start + chunkEnd,
      )

      if (segment) {
        if (segment.text.length > remaining) {
          truncated = true
          return
        }
        segments.push(segment)
        translatedCharacterCount += segment.text.length
      }
      offset = chunkEnd
    }
  }

  while (cursor < html.length) {
    if (html[cursor] !== "<" || !isMarkupStart(html, cursor)) {
      const nextMarkup = html.indexOf("<", cursor + 1)
      const end = nextMarkup < 0 ? html.length : nextMarkup
      appendText(cursor, end)
      cursor = end
      continue
    }

    const end = readMarkupEnd(html, cursor)
    const markup = html.slice(cursor, end)
    const tagName = getTagName(markup)

    if (tagName) {
      if (/^<\s*\//.test(markup)) {
        for (let index = stack.length - 1; index >= 0; index--) {
          if (stack[index].name === tagName) {
            stack.length = index
            break
          }
        }
      } else {
        const parentExcluded = stack[stack.length - 1]?.excluded || false
        const excluded = (
          parentExcluded ||
          HTML_TRANSLATION_EXCLUDED_TAGS.has(tagName) ||
          hasHiddenPresentation(markup)
        )
        const selfClosing = /\/\s*>$/.test(markup) || HTML_VOID_TAGS.has(tagName)
        if (!selfClosing) stack.push({ name: tagName, excluded })
      }
    }

    cursor = end
  }

  return { html, segments, truncated }
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
}

export function applyTranslatedSegments(
  plan: HtmlTranslationPlan,
  translations: ReadonlyMap<number, string>,
): string | null {
  if (translations.size !== plan.segments.length) return null

  let result = plan.html
  const descending = plan.segments.slice().sort((left, right) => right.start - left.start)
  for (const segment of descending) {
    const translated = translations.get(segment.id)?.trim()
    if (!translated) return null
    const replacement = (
      segment.leadingWhitespace +
      escapeHtmlText(translated) +
      segment.trailingWhitespace
    )
    result = result.slice(0, segment.start) + replacement + result.slice(segment.end)
  }
  return result
}

export function cleanTranslatedSubject(value: string): string {
  return value
    .trim()
    .replace(/[\r\n]+/g, " ")
    .replace(/^["'“‘]+|["'”’]+$/g, "")
    .trim()
}
