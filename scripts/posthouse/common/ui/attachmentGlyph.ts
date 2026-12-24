import type { Color } from "scripting"

export type AttachmentGlyph = {
  systemImage: string
  tint: Color
}

const DEFAULT_GLYPH: AttachmentGlyph = { systemImage: "doc.fill", tint: "systemBlue" }

const GLYPH_GROUPS: readonly { exts: readonly string[]; glyph: AttachmentGlyph }[] = [
  {
    exts: ["jpg", "jpeg", "png", "gif", "heic", "heif", "webp", "bmp", "tiff"],
    glyph: { systemImage: "photo", tint: "systemGreen" },
  },
  { exts: ["pdf"], glyph: { systemImage: "doc.richtext", tint: "systemRed" } },
  {
    exts: ["zip", "rar", "7z", "tar", "gz", "bz2"],
    glyph: { systemImage: "doc.zipper", tint: "systemOrange" },
  },
  {
    exts: ["xls", "xlsx", "csv", "numbers"],
    glyph: { systemImage: "tablecells", tint: "systemGreen" },
  },
  {
    exts: ["doc", "docx", "pages", "txt", "md", "rtf"],
    glyph: { systemImage: "doc.text", tint: "systemBlue" },
  },
  {
    exts: ["mp3", "wav", "m4a", "aac", "flac"],
    glyph: { systemImage: "waveform", tint: "systemPurple" },
  },
  {
    exts: ["mp4", "mov", "avi", "mkv", "m4v"],
    glyph: { systemImage: "film", tint: "systemPurple" },
  },
]

export function resolveAttachmentGlyph(filename: string): AttachmentGlyph {
  const ext = filename.split(".").pop()?.toLowerCase() ?? ""
  if (!ext) return DEFAULT_GLYPH

  const matched = GLYPH_GROUPS.find(group => group.exts.includes(ext))
  return matched?.glyph ?? DEFAULT_GLYPH
}

export function safeAttachmentFileName(filename: string): string {
  const value = filename.trim().replace(/[/\\:]/g, "_")
  return value || "attachment"
}
