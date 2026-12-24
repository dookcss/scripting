import { paths } from "../../core/paths"

export interface ChangelogSection {
  title: string
  items: string[]
}

export interface ChangelogEntry {
  version: string
  date: string
  isCurrent: boolean
  isUnreleased: boolean
  sections: ChangelogSection[]
}

export type ChangelogTone = "green" | "orange" | "blue" | "neutral"

export function sectionTone(title: string): ChangelogTone {
  if (/新增|新功能/.test(title)) return "green"
  if (/修复|修正/.test(title)) return "orange"
  if (/优化|重构/.test(title)) return "blue"
  return "neutral"
}

export function stripInlineMarkdown(text: string): string {
  return text
    .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
    .replace(/\*\*([^*]+)\*\*/g, "$1")
    .replace(/__([^_]+)__/g, "$1")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/[ \t]+/g, " ")
    .trim()
}

export function parseChangelog(markdown: string, currentVersion = ""): ChangelogEntry[] {
  const normalized = markdown.replace(/\r\n/g, "\n").replace(/\r/g, "\n")
  const lines = normalized.split("\n")
  const entries: ChangelogEntry[] = []

  let currentEntry: ChangelogEntry | null = null
  let currentSection: ChangelogSection | null = null
  let lastItemKind: "bullet" | "table" | "prose" | null = null

  const ensureSection = (title = "更新内容"): ChangelogSection => {
    if (!currentSection) {
      currentSection = { title, items: [] }
      currentEntry!.sections.push(currentSection)
    }
    return currentSection
  }

  for (const rawLine of lines) {
    const line = rawLine.replace(/[ \t]+$/, "")
    const trimmed = line.trim()

    if (!trimmed) {
      lastItemKind = null
      continue
    }

    if (trimmed.startsWith("# ") && !trimmed.startsWith("## ")) {
      lastItemKind = null
      continue
    }

    const versionMatch = trimmed.match(/^##\s+(.+)$/)
    if (versionMatch) {
      const heading = versionMatch[1].trim()
      const sepIndex = heading.indexOf(" - ")
      const version = sepIndex >= 0 ? heading.slice(0, sepIndex).trim() : heading
      const date = sepIndex >= 0 ? heading.slice(sepIndex + 3).trim() : ""
      currentEntry = {
        version,
        date,
        isCurrent: Boolean(currentVersion) && version === currentVersion,
        isUnreleased: version === "未发布",
        sections: [],
      }
      entries.push(currentEntry)
      currentSection = null
      lastItemKind = null
      continue
    }

    if (!currentEntry) continue

    const sectionMatch = trimmed.match(/^###\s+(.+)$/)
    if (sectionMatch) {
      currentSection = { title: stripInlineMarkdown(sectionMatch[1]), items: [] }
      currentEntry.sections.push(currentSection)
      lastItemKind = null
      continue
    }

    const indent = line.length - line.trimStart().length
    if (indent >= 2 && lastItemKind === "bullet" && currentSection && currentSection.items.length > 0) {
      const nestedBullet = trimmed.match(/^[-*]\s+(.+)$/)
      const content = stripInlineMarkdown(nestedBullet ? nestedBullet[1] : trimmed)
      if (content) {
        const lastIndex = currentSection.items.length - 1
        currentSection.items[lastIndex] = nestedBullet
          ? `${currentSection.items[lastIndex]}\n• ${content}`
          : `${currentSection.items[lastIndex]} ${content}`
      }
      continue
    }

    const bulletMatch = trimmed.match(/^[-*]\s+(.+)$/)
    if (bulletMatch) {
      const content = stripInlineMarkdown(bulletMatch[1])
      if (content) {
        ensureSection().items.push(content)
        lastItemKind = "bullet"
      }
      continue
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const content = stripInlineMarkdown(trimmed)
      if (content) {
        ensureSection().items.push(content)
        lastItemKind = "bullet"
      }
      continue
    }

    if (trimmed.startsWith("|") && trimmed.endsWith("|")) {
      if (/^\|[\s:|-]+\|$/.test(trimmed)) continue
      const cells = trimmed
        .slice(1, -1)
        .split("|")
        .map(cell => stripInlineMarkdown(cell))
        .filter(Boolean)
      if (cells.length > 0) {
        ensureSection().items.push(cells.join(" · "))
        lastItemKind = "table"
      }
      continue
    }

    const content = stripInlineMarkdown(trimmed)
    if (content) {
      ensureSection().items.push(content)
      lastItemKind = "prose"
    }
  }

  for (const entry of entries) {
    entry.sections = entry.sections.filter(section => section.items.length > 0)
  }

  return entries
}

export interface ChangelogLoadResult {
  entries: ChangelogEntry[]
  error: string
}

export function loadChangelogEntries(currentVersion: string): ChangelogLoadResult {
  try {
    if (!FileManager.existsSync(paths.changelog)) {
      return { entries: [], error: "未找到更新日志文件（CHANGELOG.md）。" }
    }
    const content = FileManager.readAsStringSync(paths.changelog)
    if (!content || !content.trim()) {
      return { entries: [], error: "更新日志内容为空。" }
    }
    const entries = parseChangelog(content, currentVersion)
    if (entries.length === 0) {
      return { entries: [], error: "未能解析出版本记录。" }
    }
    return { entries, error: "" }
  } catch (error) {
    return {
      entries: [],
      error: `读取更新日志失败：${error instanceof Error ? error.message : String(error)}`,
    }
  }
}
