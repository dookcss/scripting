export type MailFolderRole =
  | "inbox"
  | "sent"
  | "drafts"
  | "trash"
  | "junk"
  | "archive"
  | "all"
  | "important"
  | "starred"
  | "custom"

export function decodeImapUtf7(value: string): string {
  if (!value.includes("&")) return value

  return value.replace(/&([^-]*)-/g, (match, encoded: string) => {
    if (encoded === "") return "&"

    try {
      const base64 = encoded.replace(/,/g, "/")
      const bytes = atob(base64)
      let decoded = ""

      for (let index = 0; index + 1 < bytes.length; index += 2) {
        decoded += String.fromCharCode(
          (bytes.charCodeAt(index) << 8) | bytes.charCodeAt(index + 1),
        )
      }
      return decoded || match
    } catch {

      return match
    }
  })
}

const FOLDER_DISPLAY_NAMES: Record<string, string> = {
  INBOX: "收件箱",
  "[Gmail]/所有邮件": "所有邮件",
  "[Gmail]/All Mail": "所有邮件",
  "[Gmail]/已发送邮件": "已发送",
  "[Gmail]/Sent Mail": "已发送",
  "[Gmail]/垃圾邮件": "垃圾邮件",
  "[Gmail]/Spam": "垃圾邮件",
  "[Gmail]/草稿": "草稿箱",
  "[Gmail]/Drafts": "草稿箱",
  "[Gmail]/已删除邮件": "垃圾桶",
  "[Gmail]/Trash": "垃圾桶",
  "[Gmail]/重要": "重要邮件",
  "[Gmail]/Important": "重要邮件",
  "[Gmail]/星标": "星标邮件",
  "[Gmail]/Starred": "星标邮件",
  Sent: "已发送",
  "Sent Items": "已发送",
  "Sent Messages": "已发送",
  Trash: "垃圾桶",
  "Deleted Messages": "垃圾桶",
  Drafts: "草稿箱",
  Junk: "垃圾邮件",
  Spam: "垃圾邮件",
  Archive: "归档",
  Starred: "星标邮件",
  Flagged: "星标邮件",
  Important: "重要邮件",
  "All Mail": "所有邮件",
}

const FLAG_ROLES: Record<string, MailFolderRole> = {
  "\\inbox": "inbox",
  "\\sent": "sent",
  "\\drafts": "drafts",
  "\\trash": "trash",
  "\\junk": "junk",
  "\\archive": "archive",
  "\\all": "all",
  "\\important": "important",
  "\\flagged": "starred",
}

const NAME_ROLE_PATTERNS: readonly (readonly [RegExp, MailFolderRole])[] = [
  [/^inbox$/i, "inbox"],
  [/sent|已发送/i, "sent"],
  [/draft|草稿/i, "drafts"],
  [/trash|deleted|垃圾桶|已删除/i, "trash"],
  [/junk|spam|垃圾邮件/i, "junk"],
  [/archive|归档/i, "archive"],
  [/all mail|所有邮件/i, "all"],
  [/important|重要/i, "important"],
  [/starred|星标/i, "starred"],
]

export function formatFolderName(rawName: string): string {
  const decoded = decodeImapUtf7(rawName)
  const mapped = FOLDER_DISPLAY_NAMES[decoded]
  if (mapped) return mapped
  return decoded.replace(/^\[Gmail\]\//, "")
}

export function resolveFolderRole(
  rawName: string,
  flags: readonly string[] = [],
): MailFolderRole {
  for (const flag of flags) {
    const role = FLAG_ROLES[flag.trim().toLowerCase()]
    if (role) return role
  }

  const decoded = decodeImapUtf7(rawName)
  const plain = decoded.replace(/^\[Gmail\]\//, "")
  for (const [pattern, role] of NAME_ROLE_PATTERNS) {
    if (pattern.test(plain)) return role
  }
  return "custom"
}

const ROLE_ORDER: readonly MailFolderRole[] = [
  "inbox",
  "starred",
  "important",
  "drafts",
  "sent",
  "archive",
  "all",
  "junk",
  "trash",
  "custom",
]

export function compareFolderRole(
  left: MailFolderRole,
  right: MailFolderRole,
): number {
  return ROLE_ORDER.indexOf(left) - ROLE_ORDER.indexOf(right)
}
