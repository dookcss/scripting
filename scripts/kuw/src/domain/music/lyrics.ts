export type LyricLine = {
  time: number
  text: string
}

export function parseLrc(lrcText: string): LyricLine[] {
  const result: LyricLine[] = []
  const timePattern = /\[(\d+):(\d+)(?:\.(\d+))?\]/g
  const metadataPattern = /^\[[a-zA-Z][\w$]*:/

  for (const line of lrcText.split("\n")) {
    if (metadataPattern.test(line)) continue
    const text = line.replace(timePattern, "").trim()
    if (!text) continue

    line.replace(timePattern, (_match, minutes, seconds, fractions) => {
      const fractionValue = fractions
        ? Number(fractions) / Math.pow(10, String(fractions).length)
        : 0
      result.push({
        time: Number(minutes) * 60 + Number(seconds) + fractionValue,
        text,
      })
      return ""
    })
  }

  return result.sort((a, b) => a.time - b.time)
}
