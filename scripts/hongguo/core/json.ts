const BIG_INT_DIGITS = 16

function isDigit(ch: string): boolean {
  return ch >= "0" && ch <= "9"
}

function lastMeaningful(text: string): string {
  for (let i = text.length - 1; i >= 0; i--) {
    const ch = text[i]
    if (ch !== " " && ch !== "\n" && ch !== "\r" && ch !== "\t") return ch
  }
  return ""
}

export function parseJsonPreservingIds(text: string): unknown {
  let output = ""
  let index = 0
  let inString = false
  let escaped = false

  while (index < text.length) {
    const ch = text[index]

    if (inString) {
      output += ch
      if (escaped) escaped = false
      else if (ch === "\\") escaped = true
      else if (ch === '"') inString = false
      index++
      continue
    }

    if (ch === '"') {
      inString = true
      output += ch
      index++
      continue
    }

    if (isDigit(ch)) {
      const start = index
      while (index < text.length && isDigit(text[index])) index++
      const token = text.slice(start, index)
      const previous = lastMeaningful(output)
      const isValuePosition = previous === ":" || previous === "[" || previous === ","
      output += token.length >= BIG_INT_DIGITS && isValuePosition ? `"${token}"` : token
      continue
    }

    output += ch
    index++
  }

  return JSON.parse(output)
}
