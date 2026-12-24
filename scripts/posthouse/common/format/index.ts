const BYTE_UNITS = ["B", "KB", "MB", "GB", "TB"] as const
const BYTE_STEP = 1024

export function formatBytes(bytes: number | undefined | null): string {
  const value = Number(bytes)
  if (!Number.isFinite(value) || value <= 0) return "0 B"

  const exponent = Math.min(
    Math.floor(Math.log(value) / Math.log(BYTE_STEP)),
    BYTE_UNITS.length - 1,
  )
  const scaled = value / Math.pow(BYTE_STEP, exponent)
  const text = exponent === 0 ? String(Math.round(scaled)) : scaled.toFixed(2)
  return `${Number.parseFloat(text)} ${BYTE_UNITS[exponent]}`
}

function pad2(value: number): string {
  return value < 10 ? `0${value}` : String(value)
}

export function formatMailDate(value: string, now: Date = new Date()): string {
  if (!value) return ""

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value

  const sameDay =
    date.getFullYear() === now.getFullYear() &&
    date.getMonth() === now.getMonth() &&
    date.getDate() === now.getDate()
  if (sameDay) {
    return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`
  }

  if (date.getFullYear() === now.getFullYear()) {
    return `${date.getMonth() + 1}/${date.getDate()}`
  }
  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()}`
}

export function formatMailDateTime(value: string): string {
  if (!value) return ""

  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return value

  return `${date.getFullYear()}/${date.getMonth() + 1}/${date.getDate()} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

export function formatDueDate(iso: string): string {
  if (!iso) return ""

  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso

  const datePart = `${date.getFullYear()}年${date.getMonth() + 1}月${date.getDate()}日`
  if (!iso.includes("T")) return datePart
  return `${datePart} ${pad2(date.getHours())}:${pad2(date.getMinutes())}`
}

export type DisplayAddress = {
  name?: string
  address: string
}

export function formatAddressLabel(
  address: DisplayAddress | undefined,
  fallback = "",
): string {
  if (!address) return fallback
  return address.name?.trim() || address.address?.trim() || fallback
}

export function formatAddressList(
  addresses: readonly DisplayAddress[] | undefined,
): string {
  if (!addresses?.length) return ""
  return addresses
    .map(item => (item.name ? `${item.name} <${item.address}>` : item.address))
    .join(", ")
}

export function formatAvatarChar(
  address: DisplayAddress | undefined,
): string {
  const source = formatAddressLabel(address, "?")
  return source.trim().charAt(0).toUpperCase() || "?"
}

export function parseRecipients(input: string): string[] {
  if (!input.trim()) return []

  const seen = new Set<string>()
  const result: string[] = []
  for (const raw of input.split(/[,，;；\n]/)) {
    const value = raw.trim()
    if (!value || seen.has(value.toLowerCase())) continue
    seen.add(value.toLowerCase())
    result.push(value)
  }
  return result
}

const SIMPLE_EMAIL_PATTERN = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]{2,}$/

export function extractEmailAddress(token: string): string {
  const trimmed = token.trim()
  const bracket = trimmed.match(/<([^<>]+)>$/)
  return (bracket ? bracket[1] : trimmed).trim()
}

export function isValidEmailAddress(token: string): boolean {
  return SIMPLE_EMAIL_PATTERN.test(extractEmailAddress(token))
}

export function validateRecipientList(input: string): {
  valid: string[]
  invalid: string[]
} {
  const tokens = parseRecipients(input)
  const valid: string[] = []
  const invalid: string[] = []
  for (const item of tokens) {
    if (isValidEmailAddress(item)) {
      valid.push(item)
    } else {
      invalid.push(item)
    }
  }
  return { valid, invalid }
}

export function appendRecipientAddress(current: string, email: string): string {
  const targetEmail = extractEmailAddress(email).toLowerCase()
  const existing = parseRecipients(current)
  if (existing.some(item => extractEmailAddress(item).toLowerCase() === targetEmail)) {
    return existing.join(", ")
  }
  return [...existing, email.trim()].filter(Boolean).join(", ")
}

export function removeRecipientAddress(current: string, target: string): string {
  const targetEmail = extractEmailAddress(target).toLowerCase()
  return parseRecipients(current)
    .filter(item => extractEmailAddress(item).toLowerCase() !== targetEmail)
    .join(", ")
}

export function parseRecipientChips(input: string): {
  raw: string
  email: string
  display: string
  valid: boolean
}[] {
  return parseRecipients(input).map(raw => {
    const email = extractEmailAddress(raw)
    const bracket = raw.match(/^(.+?)\s*<[^<>]+>$/)
    const label = bracket
      ? bracket[1].trim().replace(/^["']|["']$/g, "")
      : email.split("@")[0] || email
    return {
      raw,
      email,
      display: label,
      valid: isValidEmailAddress(raw),
    }
  })
}
