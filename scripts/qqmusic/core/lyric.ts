import { extractQrcContent } from "./qrc"

const MAX_DISPLAY_LINES = 40
const DEFAULT_LAST_LINE_DURATION = 5.0
const MAX_SYNTH_LINE_DURATION = 9.0
const MIN_SYNTH_LINE_DURATION = 0.6

export interface LyricWord {

  start: number

  duration: number

  text: string
}

export interface LyricLine {
  time: number
  endTime: number
  text: string
  words: LyricWord[]

  exactWords: boolean
}

export interface LyricSyncState {
  lineIndex: number

  sungWordCount: number
}

export function formatLyricForDisplay(raw: string): string {
  if (!raw) return ""

  const lines = raw
    .split(/\r?\n/)
    .map(line => line.replace(/\[[^\]]*\]/g, "").trim())
    .filter(line => line.length > 0)

  return lines.slice(0, MAX_DISPLAY_LINES).join("\n")
}

const TIME_TAG = /\[(\d{1,3}):(\d{1,2})(?:[.:](\d{1,3}))?\]/g

const QRC_LINE_HEAD = /^\[(\d+),(\d+)\](.*)$/

const QRC_WORD_TOKEN = /([^\(\r\n]*?)\((\d+),(\d+)\)/g

const PUNCTUATION_RE = /^[\s,.;:!?'"()\[\]{}，。！？、；：“”‘’（）《》【】—…·~～\-]+$/
const LATIN_WORD_RE = /^[A-Za-z0-9'’\-]+$/

export function tokenizeLyricText(text: string): string[] {
  if (!text) return []

  const rawTokens: string[] = []
  let i = 0
  while (i < text.length) {
    const ch = text[i]!

    if (/[A-Za-z0-9]/.test(ch)) {
      let j = i + 1
      while (j < text.length && /[A-Za-z0-9'’\-]/.test(text[j]!)) j++

      while (j < text.length && text[j] === " ") j++
      rawTokens.push(text.slice(i, j))
      i = j
      continue
    }

    if (PUNCTUATION_RE.test(ch)) {
      let j = i + 1
      while (j < text.length && PUNCTUATION_RE.test(text[j]!)) j++
      const punct = text.slice(i, j)
      if (rawTokens.length > 0) {
        rawTokens[rawTokens.length - 1] += punct
      } else {
        rawTokens.push(punct)
      }
      i = j
      continue
    }

    const cp = text.codePointAt(i)!
    const step = cp > 0xffff ? 2 : 1
    rawTokens.push(text.slice(i, i + step))
    i += step
  }

  return rawTokens
}

function wordWeight(token: string): number {
  const core = token.trim()
  if (!core || PUNCTUATION_RE.test(core)) return 0.25
  if (LATIN_WORD_RE.test(core)) {

    return Math.min(2.6, Math.max(0.85, core.length * 0.28))
  }

  const trailingExtra = token.length > core.length ? 0.18 : 0
  return 1.0 + trailingExtra
}

function synthesizeWordsForLines(rawLines: Array<{ time: number; text: string }>): LyricLine[] {
  return rawLines.map((item, idx) => {
    const nextLine = rawLines[idx + 1]
    const rawSpan = nextLine ? Math.max(MIN_SYNTH_LINE_DURATION, nextLine.time - item.time) : DEFAULT_LAST_LINE_DURATION
    const endTime = item.time + rawSpan

    const tokens = tokenizeLyricText(item.text)
    if (tokens.length === 0) {
      return {
        time: item.time,
        endTime,
        text: item.text,
        words: [],
        exactWords: false,
      }
    }

    const estimatedCap = Math.min(MAX_SYNTH_LINE_DURATION, Math.max(1.2, tokens.length * 0.30))
    const activeDuration = Math.min(rawSpan * 0.82, estimatedCap)
    const weights = tokens.map(wordWeight)
    const totalWeight = weights.reduce((acc, w) => acc + w, 0) || tokens.length

    const words: LyricWord[] = []
    let cursor = item.time
    for (let k = 0; k < tokens.length; k++) {
      const dur = Math.max(0.04, (activeDuration * weights[k]!) / totalWeight)
      words.push({
        start: cursor,
        duration: dur,
        text: tokens[k]!,
      })
      cursor += dur
    }

    return {
      time: item.time,
      endTime,
      text: item.text,
      words,
      exactWords: false,
    }
  })
}

export function parseQrc(raw: string): LyricLine[] {
  if (!raw) return []
  const content = extractQrcContent(raw)
  if (!content) return []

  const parsed: LyricLine[] = []

  for (const rawLine of content.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    const head = line.match(QRC_LINE_HEAD)
    if (!head) continue

    const lineStart = Number(head[1]) / 1000
    const lineDuration = Math.max(0.1, Number(head[2]) / 1000)
    const body = head[3] ?? ""

    const words: LyricWord[] = []
    let text = ""
    QRC_WORD_TOKEN.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = QRC_WORD_TOKEN.exec(body)) !== null) {
      const wordText = match[1] ?? ""
      if (!wordText) continue
      const wordStart = Number(match[2]) / 1000
      const wordDur = Math.max(0.02, Number(match[3]) / 1000)
      words.push({ start: wordStart, duration: wordDur, text: wordText })
      text += wordText
    }

    if (words.length === 0) {

      const plain = body.replace(/\(\d+,\d+\)/g, "").trim()
      if (!plain) continue
      const tokens = tokenizeLyricText(plain)
      const step = lineDuration / Math.max(1, tokens.length)
      tokens.forEach((tok, idx) => {
        words.push({ start: lineStart + idx * step, duration: step, text: tok })
      })
      text = plain
    }

    parsed.push({
      time: lineStart,
      endTime: lineStart + lineDuration,
      text: text.trim() ? text : "",
      words,
      exactWords: true,
    })
  }

  return parsed
    .map((line, index) => ({ line, index }))
    .sort((a, b) => a.line.time - b.line.time || a.index - b.index)
    .map(item => item.line)
}

export function parseLrc(raw: string): LyricLine[] {
  if (!raw) return []

  const result: Array<{ time: number; text: string }> = []

  for (const rawLine of raw.split(/\r?\n/)) {
    if (!rawLine) continue

    const stamps: number[] = []
    TIME_TAG.lastIndex = 0
    let match: RegExpExecArray | null
    while ((match = TIME_TAG.exec(rawLine)) !== null) {
      const minutes = Number(match[1])
      const seconds = Number(match[2])
      const fraction = match[3] ?? ""
      const scale = fraction.length === 0 ? 0 : fraction.length === 1 ? 10 : fraction.length === 2 ? 100 : 1000
      const sub = fraction.length === 0 ? 0 : Number(fraction) / scale
      stamps.push(minutes * 60 + seconds + sub)
    }

    if (stamps.length === 0) continue

    const text = rawLine.replace(TIME_TAG, "").trim()
    for (const time of stamps) {
      result.push({ time, text })
    }
  }

  const sorted = result
    .map((line, index) => ({ line, index }))
    .sort((a, b) => a.line.time - b.line.time || a.index - b.index)
    .map(item => item.line)

  return synthesizeWordsForLines(sorted)
}

export function parseLyric(raw: string, format?: "qrc" | "lrc"): LyricLine[] {
  if (!raw) return []
  const looksQrc = format === "qrc" || /LyricContent\s*=/i.test(raw) || /^\[\d+,\d+\]/m.test(raw)
  if (looksQrc) {
    const qrcLines = parseQrc(raw)
    if (qrcLines.length > 0) return qrcLines
  }
  return parseLrc(raw)
}

export function findActiveLine(lines: LyricLine[], currentTime: number): number {
  if (lines.length === 0) return -1

  let low = 0
  let high = lines.length - 1
  let answer = -1

  while (low <= high) {
    const mid = (low + high) >> 1
    if (lines[mid]!.time <= currentTime) {
      answer = mid
      low = mid + 1
    } else {
      high = mid - 1
    }
  }

  return answer
}

export function computeLyricSync(lines: LyricLine[], currentTime: number): LyricSyncState {
  const lineIndex = findActiveLine(lines, currentTime)
  if (lineIndex < 0) {
    return { lineIndex: -1, sungWordCount: 0 }
  }

  const line = lines[lineIndex]
  if (!line || line.words.length === 0) {
    return { lineIndex, sungWordCount: 0 }
  }

  let sungWordCount = 0
  for (let i = 0; i < line.words.length; i++) {
    if (currentTime >= line.words[i]!.start) {
      sungWordCount = i + 1
    } else {
      break
    }
  }

  return { lineIndex, sungWordCount }
}

export function splitLineByWords(
  line: LyricLine,
  sungWordCount: number,
): { sung: string; unsung: string } {
  if (!line.words.length) {
    return sungWordCount > 0 ? { sung: line.text, unsung: "" } : { sung: "", unsung: line.text }
  }
  const clamped = Math.max(0, Math.min(line.words.length, sungWordCount))
  if (clamped === 0) return { sung: "", unsung: line.text }
  if (clamped >= line.words.length) return { sung: line.text, unsung: "" }

  let sung = ""
  let unsung = ""
  for (let i = 0; i < line.words.length; i++) {
    if (i < clamped) sung += line.words[i]!.text
    else unsung += line.words[i]!.text
  }
  return { sung, unsung }
}
