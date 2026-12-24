import { decodeHtmlEntities } from "./entities"
import { normalizeText } from "./normalize"

export function htmlToReadableText(html: string): string {
  const text = html
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<(script|style|noscript)[^>]*>[\s\S]*?<\/\1>/gi, " ")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<\/(p|div|section|article|header|footer|li|tr|h[1-6])>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
  return normalizeText(decodeHtmlEntities(text).replace(/[ \t]{2,}/g, " "))
}
