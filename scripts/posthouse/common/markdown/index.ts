const MAIL_BODY_STYLE =
  "font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 16px; line-height: 1.5; color: #222;"

export function normalizeLineBreaks(text: string): string {
  return text
    .replace(/\r\n?/g, "\n")
    .replace(/\u2029/g, "\n\n")
    .replace(/[\u2028\u0085]/g, "\n")
}

function isBlankLine(line: string): boolean {
  return line.replace(/[\s\u200B]/g, "") === ""
}

export function escapeHtml(text: string): string {
  return text
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
}

function formatInline(text: string): string {
  let html = escapeHtml(text)
  html = html.replace(/`([^`]+)`/g, "<code>$1</code>")
  html = html.replace(/\[([^\]]+)\]\(([^)]+)\)/g, '<a href="$2">$1</a>')
  html = html.replace(/~~(.+?)~~/g, "<del>$1</del>")
  html = html.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>")
  html = html.replace(/__(.+?)__/g, "<strong>$1</strong>")
  html = html.replace(/\*(.+?)\*/g, "<em>$1</em>")
  html = html.replace(/_(.+?)_/g, "<em>$1</em>")
  return html
}

type ListTag = "ul" | "ol"

export function markdownToHtml(markdown: string): string {
  if (!markdown.trim()) return ""

  const lines = normalizeLineBreaks(markdown).split("\n")
  const html: string[] = []

  let listTag: ListTag = "ul"
  let inList = false
  let inCodeBlock = false
  let codeLines: string[] = []

  const closeList = () => {
    if (!inList) return
    html.push(`</${listTag}>`)
    inList = false
  }

  const flushCodeBlock = () => {
    html.push(`<pre><code>${escapeHtml(codeLines.join("\n"))}</code></pre>`)
    codeLines = []
    inCodeBlock = false
  }

  for (const line of lines) {
    const trimmed = line.trim()

    if (trimmed.startsWith("```")) {
      closeList()
      if (inCodeBlock) {
        flushCodeBlock()
      } else {
        inCodeBlock = true
      }
      continue
    }

    if (inCodeBlock) {
      codeLines.push(line)
      continue
    }

    if (isBlankLine(line)) {
      closeList()
      html.push("<br>")
      continue
    }

    const heading = trimmed.match(/^(#{1,3})\s+(.+)$/)
    if (heading) {
      closeList()
      const level = heading[1].length
      html.push(`<h${level}>${formatInline(heading[2])}</h${level}>`)
      continue
    }

    if (/^---+$/.test(trimmed)) {
      closeList()
      html.push("<hr>")
      continue
    }

    const unordered = trimmed.match(/^[-*]\s+(.+)$/)
    const ordered = trimmed.match(/^\d+\.\s+(.+)$/)
    if (unordered || ordered) {
      const nextTag: ListTag = unordered ? "ul" : "ol"
      if (!inList || listTag !== nextTag) {
        closeList()
        listTag = nextTag
        html.push(`<${listTag}>`)
        inList = true
      }
      const item = (unordered ?? ordered)![1]
      html.push(`<li>${formatInline(item)}</li>`)
      continue
    }

    const quote = trimmed.match(/^>\s?(.+)$/)
    if (quote) {
      closeList()
      html.push(`<blockquote>${formatInline(quote[1])}</blockquote>`)
      continue
    }

    closeList()
    html.push(`${formatInline(line)}<br>`)
  }

  closeList()
  if (inCodeBlock) {
    flushCodeBlock()
  }

  return `<div style="${MAIL_BODY_STYLE}">\n${html.join("\n")}\n</div>`
}

export function preserveMarkdownLineBreaks(markdown: string): string {
  const lines = normalizeLineBreaks(markdown).split("\n")
  const last = lines.length - 1
  return lines
    .map((line, index) => {

      if (isBlankLine(line)) return ""
      if (index === last) return line
      return line.endsWith("  ") ? line : `${line}  `
    })
    .join("\n")
}

export function appendInlineSnippet(source: string, snippet: string): string {
  const spacing = source.length > 0 && !source.endsWith("\n") ? " " : ""
  return source + spacing + snippet
}

export function appendBlockSnippet(source: string, snippet: string): string {
  const prefix = source.trim().length > 0 && !source.endsWith("\n") ? "\n\n" : ""
  return source + prefix + snippet
}
