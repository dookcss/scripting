import { Buffer } from "node:buffer"
import type { MailAddress } from "../types"

const DATA_ENCODING_MAP: Record<string, Encoding> = {
  "utf-8": "utf-8",
  utf8: "utf-8",
  "us-ascii": "ascii",
  ascii: "ascii",
  gbk: "gbk",
  "x-gbk": "gbk",
  cp936: "gbk",
  gb2312: "gb18030",
  gb18030: "gb18030",
  "iso-8859-1": "isoLatin1",
  latin1: "isoLatin1",
  "windows-1250": "windowsCP1250",
  "windows-1251": "windowsCP1251",
  "windows-1252": "windowsCP1252",
  "windows-1253": "windowsCP1253",
  "windows-1254": "windowsCP1254",
  "shift-jis": "shiftJIS",
  shift_jis: "shiftJIS",
  "iso-2022-jp": "iso2022JP",
  "euc-jp": "japaneseEUC",
  "utf-16": "utf-16",
  "utf-16be": "utf16BigEndian",
  "utf-16le": "utf16LittleEndian",
}

export function normalizeCharset(rawCharset?: string): string {
  return (rawCharset || "utf-8").trim().replace(/^["']|["']$/g, "").toLowerCase()
}

export function decodeBytesWithCharset(bytes: Uint8Array, rawCharset?: string): string {
  if (bytes.length === 0) return ""
  const view = new Uint8Array(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const charset = normalizeCharset(rawCharset)
  const nativeEncoding = DATA_ENCODING_MAP[charset]

  if (typeof Data !== "undefined" && nativeEncoding) {
    const dataObj = Data.fromUint8Array(view)
    if (dataObj) {
      const decoded = dataObj.toRawString(nativeEncoding)
      if (decoded != null) return decoded
    }
  }

  try {
    return new TextDecoder(charset === "gb2312" ? "gb18030" : charset).decode(view)
  } catch {
    if (typeof Data !== "undefined") {
      const dataObj = Data.fromUint8Array(view)
      const fallback = dataObj?.toRawString("gb18030") ?? dataObj?.toRawString("utf-8")
      if (fallback != null) return fallback
    }
    return new TextDecoder("utf-8", { fatal: false }).decode(view)
  }
}

export function decodeMimeHeader(value: string): string {
  if (!value) return ""

  const collapsed = value.replace(/\?=\s+=\?/g, "?==?")
  return collapsed.replace(
    /=\?([^?]+)\?([QB])\?([^?]*)\?=/gi,
    (match, charset: string, encoding: string, payload: string) => {
      const mode = encoding.toUpperCase()
      if (mode === "B") {
        try {
          const bytes = Buffer.from(payload.replace(/\s+/g, ""), "base64")
          return decodeBytesWithCharset(new Uint8Array(bytes), charset)
        } catch {
          return match
        }
      }
      if (mode === "Q") {
        const bytes = decodeQuotedPrintableToBytes(payload.replace(/_/g, " "))
        return decodeBytesWithCharset(bytes, charset)
      }
      return match
    },
  )
}

export function decodeQuotedPrintableToBytes(input: string): Uint8Array {
  const unfolded = input.replace(/=\r?\n/g, "")
  const out: number[] = []

  for (let i = 0; i < unfolded.length; i++) {
    const ch = unfolded[i]
    if (
      ch === "=" &&
      i + 2 < unfolded.length &&
      /^[0-9A-Fa-f]{2}$/.test(unfolded.slice(i + 1, i + 3))
    ) {
      out.push(Number.parseInt(unfolded.slice(i + 1, i + 3), 16))
      i += 2
      continue
    }
    const code = unfolded.charCodeAt(i)
    if (code <= 0xff) {
      out.push(code)
    } else {
      const utf8Bytes = new TextEncoder().encode(unfolded[i])
      for (const byte of utf8Bytes) out.push(byte)
    }
  }

  return new Uint8Array(out)
}

export function parseRawHeaders(rawHeaderBlock: string): Record<string, string> {
  const map: Record<string, string> = {}
  const lines = rawHeaderBlock.split(/\r?\n/)
  let currentKey = ""

  for (const line of lines) {
    if (line.startsWith(" ") || line.startsWith("\t")) {
      if (currentKey) {
        map[currentKey] = `${map[currentKey]} ${line.trim()}`.trim()
      }
      continue
    }
    const colonIdx = line.indexOf(":")
    if (colonIdx > 0) {
      currentKey = line.slice(0, colonIdx).toLowerCase().trim()
      const value = line.slice(colonIdx + 1).trim()

      map[currentKey] = map[currentKey] ? `${map[currentKey]}, ${value}` : value
    }
  }
  return map
}

function splitAddressTokens(raw: string): string[] {
  const tokens: string[] = []
  let current = ""
  let inQuotes = false

  for (let i = 0; i < raw.length; i++) {
    const ch = raw[i]
    if (ch === '"' && raw[i - 1] !== "\\") {
      inQuotes = !inQuotes
      current += ch
    } else if (ch === "," && !inQuotes) {
      if (current.trim()) tokens.push(current.trim())
      current = ""
    } else {
      current += ch
    }
  }
  if (current.trim()) tokens.push(current.trim())
  return tokens
}

export function parseRawAddressHeader(raw: string): MailAddress[] {
  if (!raw.trim()) return []
  const addresses: MailAddress[] = []

  for (const token of splitAddressTokens(raw)) {
    const match = token.match(/^(.*)<([^>]+)>$/)
    if (match) {
      let name = match[1].trim()
      if (name.startsWith('"') && name.endsWith('"')) {
        name = name.slice(1, -1)
      }
      const decodedName = decodeMimeHeader(name).trim()
      addresses.push({
        name: decodedName || undefined,
        address: match[2].trim(),
      })
    } else {
      const cleaned = token.replace(/^<|>$/g, "").trim()
      if (cleaned) {
        addresses.push({ address: cleaned })
      }
    }
  }
  return addresses
}

function decodeRfc2231Param(rawValue: string): string {
  const match = rawValue.match(/^([^']*)'[^']*'(.*)$/)
  if (!match) {
    try {
      return decodeURIComponent(rawValue)
    } catch {
      return rawValue
    }
  }
  const charset = match[1] || "utf-8"
  const encoded = match[2]
  const bytes: number[] = []
  for (let i = 0; i < encoded.length; i++) {
    if (
      encoded[i] === "%" &&
      i + 2 < encoded.length &&
      /^[0-9A-Fa-f]{2}$/.test(encoded.slice(i + 1, i + 3))
    ) {
      bytes.push(Number.parseInt(encoded.slice(i + 1, i + 3), 16))
      i += 2
    } else {
      bytes.push(encoded.charCodeAt(i) & 0xff)
    }
  }
  return decodeBytesWithCharset(new Uint8Array(bytes), charset)
}

function extractFilename(disposition: string, contentType: string): string {
  const extMatch = disposition.match(/filename\*\s*=\s*("?)([^";\r\n]+)\1/i)
  if (extMatch) {
    return decodeMimeHeader(decodeRfc2231Param(extMatch[2].trim()))
  }

  const dispQuoted = disposition.match(/filename\s*=\s*"([^"\r\n]+)"/i)
  if (dispQuoted) {
    return decodeMimeHeader(dispQuoted[1])
  }

  const dispPlain = disposition.match(/filename\s*=\s*([^;\r\n]+)/i)
  if (dispPlain) {
    return decodeMimeHeader(dispPlain[1].trim().replace(/^"|"$/g, ""))
  }

  const ctypeExt = contentType.match(/name\*\s*=\s*("?)([^";\r\n]+)\1/i)
  if (ctypeExt) {
    return decodeMimeHeader(decodeRfc2231Param(ctypeExt[2].trim()))
  }

  const ctypeQuoted = contentType.match(/name\s*=\s*"([^"\r\n]+)"/i)
  if (ctypeQuoted) {
    return decodeMimeHeader(ctypeQuoted[1])
  }

  const ctypePlain = contentType.match(/name\s*=\s*([^;\r\n]+)/i)
  if (ctypePlain) {
    return decodeMimeHeader(ctypePlain[1].trim().replace(/^"|"$/g, ""))
  }

  return ""
}

export type ParsedMimeAttachment = {
  filename: string
  mimeType: string
  content: string
  size: number
  contentId?: string
  isInline: boolean
}

export type ParsedMimeMessage = {
  subject: string
  from: MailAddress[]
  to: MailAddress[]
  cc: MailAddress[]
  bcc: MailAddress[]
  replyTo: MailAddress[]
  date: string
  text: string
  html: string
  messageId: string
  inReplyTo: string
  references: string
  hasAttachment: boolean
  attachments: ParsedMimeAttachment[]
}

function findBytesSequence(haystack: Uint8Array, needle: Uint8Array, fromIndex = 0): number {
  if (needle.length === 0) return fromIndex
  const limit = haystack.length - needle.length
  for (let i = Math.max(0, fromIndex); i <= limit; i++) {
    let matched = true
    for (let j = 0; j < needle.length; j++) {
      if (haystack[i + j] !== needle[j]) {
        matched = false
        break
      }
    }
    if (matched) return i
  }
  return -1
}

function bytesToLatin1(bytes: Uint8Array): string {
  let out = ""
  const chunk = 8192
  for (let i = 0; i < bytes.length; i += chunk) {
    const slice = bytes.subarray(i, i + chunk)
    out += String.fromCharCode(...slice)
  }
  return out
}

function latin1ToBytes(text: string): Uint8Array {
  const out = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) {
    out[i] = text.charCodeAt(i) & 0xff
  }
  return out
}

function splitHeaderAndBody(rawBytes: Uint8Array): { headerText: string; bodyBytes: Uint8Array } {
  const crlfSep = findBytesSequence(rawBytes, new Uint8Array([0x0d, 0x0a, 0x0d, 0x0a]))
  const lfSep = findBytesSequence(rawBytes, new Uint8Array([0x0a, 0x0a]))

  let splitIdx = -1
  let sepLen = 0

  if (crlfSep >= 0 && (lfSep < 0 || crlfSep <= lfSep)) {
    splitIdx = crlfSep
    sepLen = 4
  } else if (lfSep >= 0) {
    splitIdx = lfSep
    sepLen = 2
  }

  if (splitIdx < 0) {
    return {
      headerText: bytesToLatin1(rawBytes),
      bodyBytes: new Uint8Array(0),
    }
  }

  return {
    headerText: bytesToLatin1(rawBytes.subarray(0, splitIdx)),
    bodyBytes: rawBytes.subarray(splitIdx + sepLen),
  }
}

function splitMultipartParts(bodyBytes: Uint8Array, boundary: string): Uint8Array[] {
  const marker = latin1ToBytes(`--${boundary}`)
  const parts: Uint8Array[] = []
  let pos = findBytesSequence(bodyBytes, marker)

  while (pos >= 0) {
    const afterMarker = pos + marker.length

    if (
      afterMarker + 2 <= bodyBytes.length &&
      bodyBytes[afterMarker] === 0x2d &&
      bodyBytes[afterMarker + 1] === 0x2d
    ) {
      break
    }

    let partStart = afterMarker
    if (bodyBytes[partStart] === 0x0d && bodyBytes[partStart + 1] === 0x0a) {
      partStart += 2
    } else if (bodyBytes[partStart] === 0x0a) {
      partStart += 1
    }

    const nextPos = findBytesSequence(bodyBytes, marker, partStart)
    if (nextPos < 0) {
      const tail = bodyBytes.subarray(partStart)
      if (tail.length > 0) parts.push(tail)
      break
    }

    let partEnd = nextPos
    if (partEnd >= 2 && bodyBytes[partEnd - 2] === 0x0d && bodyBytes[partEnd - 1] === 0x0a) {
      partEnd -= 2
    } else if (partEnd >= 1 && bodyBytes[partEnd - 1] === 0x0a) {
      partEnd -= 1
    }

    if (partEnd >= partStart) {
      parts.push(bodyBytes.subarray(partStart, partEnd))
    }
    pos = nextPos
  }

  return parts
}

function decodeTransferBytes(bodyBytes: Uint8Array, transferEncoding: string): Uint8Array {
  const mode = transferEncoding.toLowerCase().trim()
  if (mode === "base64") {
    const cleaned = bytesToLatin1(bodyBytes).replace(/[\r\n\s]+/g, "")
    return new Uint8Array(Buffer.from(cleaned, "base64"))
  }
  if (mode === "quoted-printable") {
    return decodeQuotedPrintableToBytes(bytesToLatin1(bodyBytes))
  }
  return bodyBytes
}

function parseBodyPartBytes(
  bodyBytes: Uint8Array,
  contentType: string,
  transferEncoding: string,
  result: ParsedMimeMessage,
): void {
  const lowerType = contentType.toLowerCase()

  if (lowerType.includes("multipart/")) {
    const boundaryMatch = contentType.match(/boundary\s*=\s*"?([^";\r\n]+)"?/i)
    if (!boundaryMatch) {
      if (!result.text) {
        result.text = decodeBytesWithCharset(bodyBytes, "utf-8")
      }
      return
    }

    const boundary = boundaryMatch[1].trim()
    const subParts = splitMultipartParts(bodyBytes, boundary)

    for (const subPart of subParts) {
      const { headerText, bodyBytes: subBodyBytes } = splitHeaderAndBody(subPart)
      if (!headerText.trim()) continue

      const subHeaders = parseRawHeaders(headerText)
      const subCType = subHeaders["content-type"] || "text/plain"
      const subCEncoding = subHeaders["content-transfer-encoding"] || ""
      const disposition = subHeaders["content-disposition"] || ""
      const dispositionLower = disposition.toLowerCase()
      const mimeType = subCType.split(";")[0].trim().toLowerCase()
      const rawCid = (subHeaders["content-id"] || "").trim()
      const contentId = rawCid.replace(/^<|>$/g, "").trim()

      if (mimeType.startsWith("multipart/") && !dispositionLower.includes("attachment")) {
        parseBodyPartBytes(subBodyBytes, subCType, subCEncoding, result)
        continue
      }

      let filename = extractFilename(disposition, subCType)
      const isNamedAttachment = dispositionLower.includes("attachment") || Boolean(filename)
      const isInlineImage =
        mimeType.startsWith("image/") &&
        (dispositionLower.includes("inline") || Boolean(contentId))
      const shouldCollect = isNamedAttachment || isInlineImage || Boolean(contentId)

      if (shouldCollect) {
        if (!filename) {
          const ext = mimeType.startsWith("image/")
            ? (mimeType.split("/")[1] || "bin").replace("jpeg", "jpg")
            : "bin"
          filename = `${isInlineImage || contentId ? "inline_" : "attachment_"}${result.attachments.length + 1}.${ext}`
        }

        const decodedBytes = decodeTransferBytes(subBodyBytes, subCEncoding)
        const isInline =
          isInlineImage ||
          dispositionLower.includes("inline") ||
          (Boolean(contentId) && !dispositionLower.includes("attachment"))

        if (!isInline) {
          result.hasAttachment = true
        }

        result.attachments.push({
          filename,
          mimeType: mimeType || "application/octet-stream",
          content: Buffer.from(decodedBytes).toString("base64"),
          size: decodedBytes.length,
          contentId: contentId || undefined,
          isInline,
        })
        continue
      }

      parseBodyPartBytes(subBodyBytes, subCType, subCEncoding, result)
    }
    return
  }

  const decodedBytes = decodeTransferBytes(bodyBytes, transferEncoding)
  const charsetMatch = contentType.match(/charset\s*=\s*"?([^";\s]+)"?/i)
  const charset = charsetMatch ? charsetMatch[1] : "utf-8"
  const decodedText = decodeBytesWithCharset(decodedBytes, charset)

  if (lowerType.includes("text/html")) {
    result.html = result.html ? `${result.html}\n${decodedText}` : decodedText
  } else if (lowerType.includes("text/plain") || !result.text) {
    result.text = result.text ? `${result.text}\n${decodedText}` : decodedText
  }
}

export function parseMimeBytes(rawBytes: Uint8Array): ParsedMimeMessage {
  const result: ParsedMimeMessage = {
    subject: "",
    from: [],
    to: [],
    cc: [],
    bcc: [],
    replyTo: [],
    date: "",
    text: "",
    html: "",
    messageId: "",
    inReplyTo: "",
    references: "",
    hasAttachment: false,
    attachments: [],
  }

  const { headerText, bodyBytes } = splitHeaderAndBody(rawBytes)
  const headers = parseRawHeaders(headerText)

  result.subject = decodeMimeHeader(headers["subject"] || "")
  result.messageId = headers["message-id"] || ""
  result.inReplyTo = headers["in-reply-to"] || ""
  result.references = headers["references"] || ""
  result.date = headers["date"] || ""

  if (headers["from"]) result.from = parseRawAddressHeader(headers["from"])
  if (headers["to"]) result.to = parseRawAddressHeader(headers["to"])
  if (headers["cc"]) result.cc = parseRawAddressHeader(headers["cc"])
  if (headers["bcc"]) result.bcc = parseRawAddressHeader(headers["bcc"])
  if (headers["reply-to"]) result.replyTo = parseRawAddressHeader(headers["reply-to"])

  const contentType = headers["content-type"] || "text/plain; charset=utf-8"
  const transferEncoding = headers["content-transfer-encoding"] || ""

  parseBodyPartBytes(bodyBytes, contentType, transferEncoding, result)
  return result
}

export function encodeMimeHeader(text: string): string {
  if (/^[ -~]*$/.test(text)) return text
  const b64 = Buffer.from(text, "utf8").toString("base64")
  return `=?UTF-8?B?${b64}?=`
}
