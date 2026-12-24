export type CodeColorScheme = "light" | "dark"

const SOURCE_CODE_INK = { light: "#24292F", dark: "#E6EDF3" } as const
const SOURCE_CODE_RULE = { light: "#D0D7DE", dark: "#48484A" } as const

const KEYWORDS = new Set([
  "break", "case", "catch", "class", "const", "continue", "debugger", "default",
  "delete", "do", "else", "export", "extends", "false", "finally", "for",
  "function", "if", "import", "in", "instanceof", "let", "new", "null",
  "return", "super", "switch", "this", "throw", "true", "try", "typeof",
  "undefined", "var", "void", "while", "with", "yield", "async", "await",
  "of", "from", "as", "static", "get", "set", "constructor",
])

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
}

function isRegexpStart(code: string, i: number): boolean {
  let k = i - 1
  while (k >= 0 && /[ \t\r\n]/.test(code[k]!)) k--
  if (k < 0) return true
  const ch = code[k]!
  if (/[(=:,;[!&|?+\-%~^{}]/.test(ch)) return true
  let wordEnd = k + 1
  let wordStart = k
  while (wordStart >= 0 && /[A-Za-z0-9_$]/.test(code[wordStart]!)) wordStart--
  wordStart++
  const prevWord = code.slice(wordStart, wordEnd)
  if (["return", "case", "typeof", "void", "delete", "yield", "await", "else"].includes(prevWord)) {
    return true
  }
  return false
}

export type CodeTokenKind = "kw" | "str" | "re" | "cmt" | "num" | "fn"

export const SOURCE_CODE_COLORS = {
  light: { kw: "#7940A2", str: "#216749", re: "#216749", cmt: "#657184", num: "#176485", fn: "#215C9D" },
  dark: { kw: "#DCB8FF", str: "#8FD7AE", re: "#8FD7AE", cmt: "#98A5B9", num: "#8DCEF5", fn: "#A0C7FF" },
} as const satisfies Record<CodeColorScheme, Record<CodeTokenKind, `#${string}`>>

export const SOURCE_PAGE_BACKGROUND = { light: "#FAFBFE", dark: "#101520" } as const

const CODE_LINE_BREAK = /\r\n|[\n\r]/
const MAX_SOURCE_PAGE_CHARS = 64 * 1024
const MAX_SOURCE_PAGE_BREAKS = 1200

export interface SourcePage {
  start: number
  end: number
  firstLine: number
  lineCount: number
}

export function getCodeLineCount(code: string): number {
  if (!code) return 0

  let lineCount = 1
  for (let index = 0; index < code.length; index++) {
    const character = code.charCodeAt(index)
    if (character === 13 || (character === 10 && code.charCodeAt(index - 1) !== 13)) lineCount++
  }
  return lineCount
}

export function splitCodeLines(code: string, limit: number): string[] {
  return code ? code.split(CODE_LINE_BREAK, limit) : []
}

function getSourcePageEnd(code: string, start: number): number {
  const end = Math.min(code.length, start + MAX_SOURCE_PAGE_CHARS)
  const previous = code.charCodeAt(end - 1)
  const next = code.charCodeAt(end)
  const isSplitPair = previous >= 0xd800 && previous <= 0xdbff && next >= 0xdc00 && next <= 0xdfff
  const isSplitCRLF = previous === 13 && next === 10
  return isSplitPair || isSplitCRLF ? end - 1 : end
}

export function getSourcePages(code: string): SourcePage[] {
  const pages: SourcePage[] = []
  const lineBreaks = new RegExp(CODE_LINE_BREAK, "g")
  let nextBreak = lineBreaks.exec(code)
  let start = 0
  let firstLine = 1

  while (start < code.length) {
    let end = getSourcePageEnd(code, start)
    let breaks = 0
    let lastBreakEnd = start
    while (nextBreak && breaks < MAX_SOURCE_PAGE_BREAKS) {
      const breakEnd = nextBreak.index + nextBreak[0].length
      if (breakEnd > end) break
      lastBreakEnd = breakEnd
      breaks++
      nextBreak = lineBreaks.exec(code)
    }

    if ((end < code.length || breaks === MAX_SOURCE_PAGE_BREAKS) && lastBreakEnd > start) {
      end = lastBreakEnd
    }
    const endsAtNextPage = end < code.length && end === lastBreakEnd
    const lineCount = breaks + (endsAtNextPage ? 0 : 1)
    pages.push({ start, end, firstLine, lineCount })
    start = end
    firstLine += breaks
  }

  return pages
}

function isCodeLineEnd(char: string | undefined): boolean {
  return char === "\n" || char === "\r"
}

export function visitCodeTokens(
  code: string,
  visit: (text: string, kind?: CodeTokenKind) => void,
): void {
  let i = 0
  let plainStart = 0
  const n = code.length

  function emit(end: number, kind: CodeTokenKind) {
    if (plainStart < i) visit(code.slice(plainStart, i))
    visit(code.slice(i, end), kind)
    plainStart = i = end
  }

  while (i < n) {
    if (code[i] === "/" && code[i + 1] === "/") {
      let j = i + 2
      while (j < n && !isCodeLineEnd(code[j])) j++
      emit(j, "cmt")
      continue
    }
    if (code[i] === "/" && code[i + 1] === "*") {
      let j = i + 2
      while (j < n && !(code[j] === "*" && code[j + 1] === "/")) j++
      j = Math.min(n, j + 2)
      emit(j, "cmt")
      continue
    }

    if (code[i] === "/" && isRegexpStart(code, i)) {
      let j = i + 1
      let inCharClass = false
      while (j < n) {
        if (code[j] === "\\") { j += 2; continue }
        if (code[j] === "[") { inCharClass = true; j++; continue }
        if (code[j] === "]" && inCharClass) { inCharClass = false; j++; continue }
        if (code[j] === "/" && !inCharClass) { j++; break }
        if (isCodeLineEnd(code[j])) break
        j++
      }
      while (j < n && /[a-z]/i.test(code[j]!)) j++
      emit(Math.min(n, j), "re")
      continue
    }

    if (code[i] === "'" || code[i] === '"' || code[i] === "`") {
      const q = code[i]
      let j = i + 1
      while (j < n) {
        if (code[j] === "\\") { j += 2; continue }
        if (code[j] === q) { j++; break }
        if (q === "`" && code[j] === "$" && code[j + 1] === "{") {
          j += 2
          let depth = 1
          while (j < n && depth > 0) {
            if (code[j] === "{") depth++
            else if (code[j] === "}") depth--
            else if (code[j] === "\\") { j++; }
            j++
          }
          continue
        }
        if (q !== "`" && isCodeLineEnd(code[j])) break
        j++
      }
      emit(Math.min(n, j), "str")
      continue
    }

    if (/[0-9]/.test(code[i]!) && (i === 0 || /[^\w$]/.test(code[i - 1]!))) {
      let j = i
      while (j < n && /[0-9_xXa-fA-F.n]/.test(code[j]!)) j++
      emit(j, "num")
      continue
    }

    if (/[A-Za-z_$]/.test(code[i]!)) {
      let j = i + 1
      while (j < n && /[A-Za-z0-9_$]/.test(code[j]!)) j++
      const word = code.slice(i, j)
      let k = j
      while (k < n && /[ \t]/.test(code[k]!)) k++
      if (KEYWORDS.has(word)) {
        emit(j, "kw")
      } else if (code[k] === "(") {
        emit(j, "fn")
      } else {
        i = j
      }
      continue
    }

    i++
  }

  if (plainStart < n) visit(code.slice(plainStart))
}

function highlightJs(code: string): string {
  const parts: string[] = []
  visitCodeTokens(code, (text, kind) => {
    const escaped = escapeHtml(text)
    parts.push(kind ? `<span class="${kind}">${escaped}</span>` : escaped)
  })
  return parts.join("")
}

export function buildSourceHtml(code: string, options: {
  colorScheme: CodeColorScheme
  page: SourcePage
  shouldHighlight: boolean
}): string {
  const { colorScheme, page, shouldHighlight } = options
  const background = SOURCE_PAGE_BACKGROUND[colorScheme]
  const source = code.slice(page.start, page.end)
  const markup = shouldHighlight ? highlightJs(source) : escapeHtml(source)
  const lineNumbers = Array.from({ length: page.lineCount }, (_, index) => String(page.firstLine + index)).join("\n")
  const tokenCss = Object.entries(SOURCE_CODE_COLORS[colorScheme])
    .map(([kind, color]) => `.${kind} { color: ${color}; font-weight: inherit; }`)
    .join("\n")

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'" />
<style>
  :root {
    color-scheme: ${colorScheme}; background: ${background}; color: ${SOURCE_CODE_INK[colorScheme]};
    -webkit-text-size-adjust: none; text-size-adjust: none;
  }
  body { margin: 0; }
  .source { display: flex; align-items: stretch; min-width: 100%; width: max-content; }
  pre { font: 12px/20px Menlo, ui-monospace, monospace; tab-size: 2; white-space: pre; }
  code { font: inherit; -webkit-text-size-adjust: none; }
  .text code::after { content: '\\200b'; }
  pre { margin: 0; padding-block: 12px 20px; }
  .numbers {
    position: sticky; left: 0; z-index: 1; padding-inline: 12px 10px;
    border-right: 1px solid ${SOURCE_CODE_RULE[colorScheme]}; text-align: right;
    background: ${background}; color: ${SOURCE_CODE_COLORS[colorScheme].cmt};
    -webkit-user-select: none; user-select: none;
  }
  .text { padding-inline: 12px 18px; }
  ${tokenCss}
</style>
</head>
<body>
  <main class="source">
    <pre class="numbers" aria-hidden="true">${lineNumbers}</pre>
    <pre class="text"><code>${markup}</code></pre>
  </main>
</body>
</html>`
}
