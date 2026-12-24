import { Buffer } from "node:buffer"
import type {
  ConnectionProfile,
  ListMessagesInput,
  ListMessagesResult,
  MailAction,
  MailAddress,
  MailFolder,
  MailMessageDetail,
  MailMessageSummary,
} from "../types"
import { DirectMailError, DirectSocketClient } from "./directSocket"
import { decodeMimeHeader, parseMimeBytes } from "./mimeCodec"

type ImapLineToken = {
  text: string
  literals: Uint8Array[]
}

type ImapCommandResponse = {
  lines: ImapLineToken[]
  taggedLine: string
  status: "OK" | "NO" | "BAD" | "UNKNOWN"
}

const DEFAULT_PAGE_SIZE = 30

function escapeImapQuoted(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"')
}

function encodeImapArg(value: string): { text: string; trailing?: Uint8Array } {
  const bytes = new TextEncoder().encode(value)
  const hasNonAsciiOrCtrl = bytes.some(byte => byte < 0x20 || byte >= 0x7f)
  if (!hasNonAsciiOrCtrl) {
    return { text: `"${escapeImapQuoted(value)}"` }
  }
  return { text: `{${bytes.length}}`, trailing: bytes }
}

async function readImapCommandResponse(
  socket: DirectSocketClient,
  tag: string,
): Promise<ImapCommandResponse> {
  const lines: ImapLineToken[] = []
  const utf8 = new TextDecoder("utf-8")

  while (true) {
    const lineBytes = await socket.readLineBytes()
    let lineText = utf8.decode(lineBytes)
    const literals: Uint8Array[] = []

    while (true) {
      const litMatch = lineText.match(/\{(\d+)\}\r?\n$/)
      if (!litMatch) break

      const byteCount = Number.parseInt(litMatch[1], 10)
      const literalBytes = await socket.readExactBytes(byteCount)
      literals.push(literalBytes)

      const continuationBytes = await socket.readLineBytes()
      lineText += utf8.decode(continuationBytes)
    }

    lines.push({ text: lineText, literals })

    if (lineText.startsWith(`${tag} `)) {
      const rest = lineText.slice(tag.length + 1).trimStart().toUpperCase()
      const status = rest.startsWith("OK")
        ? "OK"
        : rest.startsWith("NO")
          ? "NO"
          : rest.startsWith("BAD")
            ? "BAD"
            : "UNKNOWN"
      return { lines, taggedLine: lineText.trim(), status }
    }
  }
}

function mapImapAuthMessage(serverReply: string): string {
  const lower = serverReply.toLowerCase()
  if (lower.includes("unsafe login") || lower.includes("kefu.163.com")) {
    return "邮箱服务器拒绝连接（可能需要开启 IMAP 服务并发送客户端 ID，或改用授权码登录）"
  }
  if (lower.includes("auth") || lower.includes("password") || lower.includes("login")) {
    return `邮箱认证失败，请检查账号和授权码/应用专用密码（服务端返回：${serverReply}）`
  }
  return `IMAP 登录失败：${serverReply}`
}

type ImapSessionContext = {
  socket: DirectSocketClient
  capabilities: Set<string>
  nextTag: () => string
  exec: (command: string) => Promise<ImapCommandResponse>
  execWithLiterals: (segments: { text: string; literal?: Uint8Array }[]) => Promise<ImapCommandResponse>
}

function parseCapabilitiesFromLine(line: string, target: Set<string>): void {
  const match = line.match(/CAPABILITY\s+([^\]\r\n]+)/i)
  if (!match) return
  for (const item of match[1].trim().split(/\s+/)) {
    if (item) target.add(item.toUpperCase())
  }
}

async function withImapSession<T>(
  conn: ConnectionProfile,
  timeoutSeconds: number,
  fn: (ctx: ImapSessionContext) => Promise<T>,
): Promise<T> {
  if (!conn.imapSecure && conn.imapPort !== 143) {
    throw new DirectMailError(
      "validation",
      "当前账号未启用 IMAP SSL，为保障安全请启用 SSL（常用端口 993）",
      "validation",
    )
  }

  const timeoutMs = Math.max(10_000, timeoutSeconds * 1000)
  const socket = new DirectSocketClient({
    host: conn.imapHost,
    port: conn.imapPort,
    useTls: conn.imapSecure || conn.imapPort === 993,
    connectTimeoutMs: Math.min(20_000, timeoutMs),
    readTimeoutMs: timeoutMs,
  })

  let tagSeq = 0
  const nextTag = () => `A${++tagSeq}`
  const capabilities = new Set<string>()

  const exec = async (command: string): Promise<ImapCommandResponse> => {
    const tag = nextTag()
    await socket.write(`${tag} ${command}\r\n`)
    return readImapCommandResponse(socket, tag)
  }

  const execWithLiterals = async (
    segments: { text: string; literal?: Uint8Array }[],
  ): Promise<ImapCommandResponse> => {
    const tag = nextTag()
    await socket.write(`${tag} `)
    for (let i = 0; i < segments.length; i++) {
      const seg = segments[i]
      await socket.write(seg.text)
      if (seg.literal) {
        await socket.write("\r\n")
        const cont = await socket.readLineText()
        if (!cont.startsWith("+")) {
          throw new DirectMailError("imap", `服务器拒绝参数输入：${cont.trim()}`, "server")
        }
        await socket.write(seg.literal)
      }
    }
    await socket.write("\r\n")
    return readImapCommandResponse(socket, tag)
  }

  try {
    const banner = await socket.readLineText()
    if (!banner.toUpperCase().includes("OK")) {
      throw new DirectMailError("imap_banner", `IMAP 服务器欢迎语异常：${banner.trim()}`, "server")
    }
    parseCapabilitiesFromLine(banner, capabilities)

    const user = escapeImapQuoted(conn.username || conn.email)
    const pass = escapeImapQuoted(conn.password)
    const loginResp = await exec(`LOGIN "${user}" "${pass}"`)
    if (loginResp.status !== "OK") {
      throw new DirectMailError("imap_auth", mapImapAuthMessage(loginResp.taggedLine), "auth")
    }
    for (const line of loginResp.lines) {
      parseCapabilitiesFromLine(line.text, capabilities)
    }

    try {
      await exec('ID ("name" "EmailTools" "version" "1.2.7" "vendor" "Scripting")')
    } catch {

    }

    if (capabilities.size === 0) {
      try {
        const capResp = await exec("CAPABILITY")
        for (const line of capResp.lines) {
          parseCapabilitiesFromLine(line.text, capabilities)
        }
      } catch {

      }
    }

    return await fn({ socket, capabilities, nextTag, exec, execWithLiterals })
  } finally {
    try {
      await socket.write(`${nextTag()} LOGOUT\r\n`)
    } catch {

    }
    socket.destroy()
  }
}

function unescapeImapName(name: string): string {
  let cleaned = name.trim()
  if (cleaned.startsWith('"') && cleaned.endsWith('"')) {
    cleaned = cleaned.slice(1, -1)
  }
  return cleaned.replace(/\\"/g, '"').replace(/\\\\/g, "\\")
}

function parseListResponses(lines: ImapLineToken[]): MailFolder[] {
  const folders: MailFolder[] = []
  for (const token of lines) {
    const line = token.text.trim()
    const match = line.match(
      /^\*\s+(?:LIST|XLIST)\s+\(([^)]*)\)\s+(?:"([^"]*)"|NIL|(\S+))\s+(?:"((?:[^"\\]|\\.)*)"|(\S+))$/i,
    )
    if (!match) continue

    const flags = match[1]
      .split(/\s+/)
      .map(item => item.trim())
      .filter(Boolean)
    const delimiter = match[2] ?? (match[3] === "NIL" ? "/" : match[3] || "/")
    const rawName = match[4] ?? match[5] ?? ""
    if (!rawName) continue

    folders.push({
      name: unescapeImapName(rawName),
      delimiter,
      flags,
    })
  }
  return folders
}

function parseSelectExists(lines: ImapLineToken[]): number {
  let exists = 0
  for (const token of lines) {
    const match = token.text.match(/\*\s+(\d+)\s+EXISTS/i)
    if (match) {
      exists = Number.parseInt(match[1], 10)
    }
  }
  return exists
}

function flattenLineWithLiterals(token: ImapLineToken): string {
  if (token.literals.length === 0) return token.text

  let index = 0
  const utf8 = new TextDecoder("utf-8")
  return token.text.replace(/(BODY\[\]\s*)?\{(\d+)\}\r?\n/gi, (_match, bodyPrefix: string | undefined) => {
    const lit = token.literals[index++]
    if (bodyPrefix) return `${bodyPrefix}""`
    if (!lit) return '""'
    const decoded = utf8.decode(lit).replace(/\\/g, "\\\\").replace(/"/g, '\\"')
    return `"${decoded}"`
  })
}

function extractBodyLiteralBytes(lines: ImapLineToken[]): Uint8Array {
  for (const token of lines) {
    if (token.literals.length === 0) continue
    const matches = [...token.text.matchAll(/(BODY\[\]\s*)?\{(\d+)\}\r?\n/gi)]
    for (let i = 0; i < matches.length; i++) {
      if (matches[i][1]) {
        return token.literals[i] ?? new Uint8Array(0)
      }
    }
  }
  return new Uint8Array(0)
}

function splitTopLevelSexpr(str: string): string[] {
  const result: string[] = []
  let depth = 0
  let inQuote = false
  let current = ""

  for (let i = 0; i < str.length; i++) {
    const ch = str[i]
    if (ch === '"' && str[i - 1] !== "\\") {
      inQuote = !inQuote
      current += ch
    } else if (inQuote) {
      current += ch
    } else if (ch === "(") {
      depth++
      current += ch
    } else if (ch === ")") {
      depth--
      current += ch
      if (depth === 0) {
        result.push(current.trim())
        current = ""
      }
    } else if (depth > 0) {
      current += ch
    } else if (ch === " " || ch === "\t") {
      if (current.trim()) {
        result.push(current.trim())
        current = ""
      }
    } else {
      current += ch
    }
  }
  if (current.trim()) result.push(current.trim())
  return result
}

function cleanImapAtom(value?: string): string {
  if (!value || value.toUpperCase() === "NIL") return ""
  if (value.startsWith('"') && value.endsWith('"')) {
    return value.slice(1, -1).replace(/\\"/g, '"').replace(/\\\\/g, "\\")
  }
  return value
}

function parseEnvelopeAddresses(rawGroup?: string): MailAddress[] {
  if (!rawGroup || rawGroup.toUpperCase() === "NIL") return []
  let inner = rawGroup.trim()
  if (inner.startsWith("(") && inner.endsWith(")")) {
    inner = inner.slice(1, -1)
  }

  const items = splitTopLevelSexpr(inner)
  const addresses: MailAddress[] = []
  for (const item of items) {
    if (!item.startsWith("(") || !item.endsWith(")")) continue
    const elements = splitTopLevelSexpr(item.slice(1, -1))
    if (elements.length < 4) continue

    const name = decodeMimeHeader(cleanImapAtom(elements[0])).trim()
    const user = cleanImapAtom(elements[2])
    const host = cleanImapAtom(elements[3])
    if (!user && !host) continue

    addresses.push({
      name: name || undefined,
      address: `${user}@${host}`,
    })
  }
  return addresses
}

function extractBalancedBlock(source: string, openParenIdx: number): string {
  let depth = 0
  let inQuote = false
  for (let i = openParenIdx; i < source.length; i++) {
    const ch = source[i]
    if (ch === '"' && source[i - 1] !== "\\") {
      inQuote = !inQuote
    } else if (!inQuote) {
      if (ch === "(") depth++
      else if (ch === ")") {
        depth--
        if (depth === 0) {
          return source.slice(openParenIdx + 1, i)
        }
      }
    }
  }
  return source.slice(openParenIdx + 1)
}

function parseEnvelopeFields(
  envelopeInner: string,
): Pick<MailMessageSummary, "subject" | "from" | "to" | "date"> & {
  messageId: string
  inReplyTo: string
} {
  const parts = splitTopLevelSexpr(envelopeInner)
  const envelopeDate = cleanImapAtom(parts[0])
  const subject = decodeMimeHeader(cleanImapAtom(parts[1]))
  const from = parseEnvelopeAddresses(parts[2])
  const to = parseEnvelopeAddresses(parts[5])
  const inReplyTo = cleanImapAtom(parts[8])
  const messageId = cleanImapAtom(parts[9])

  return {
    date: envelopeDate,
    subject,
    from,
    to,
    inReplyTo,
    messageId,
  }
}

function parseFetchSummaryLines(lines: ImapLineToken[]): MailMessageSummary[] {
  const summaries: MailMessageSummary[] = []
  let buffer = ""

  const flushBlock = (block: string) => {
    const headerMatch = block.match(/^\*\s+(\d+)\s+FETCH\s+\(([\s\S]*)$/i)
    if (!headerMatch) return

    const seq = Number.parseInt(headerMatch[1], 10)
    const rest = headerMatch[2]
    const uidMatch = rest.match(/\bUID\s+(\d+)/i)
    const uid = uidMatch ? Number.parseInt(uidMatch[1], 10) : 0
    if (!uid) return

    const flagsMatch = rest.match(/\bFLAGS\s+\(([^)]*)\)/i)
    const flagsStr = (flagsMatch?.[1] ?? "").toLowerCase()

    const sizeMatch = rest.match(/\bRFC822\.SIZE\s+(\d+)/i)
    const size = sizeMatch ? Number.parseInt(sizeMatch[1], 10) : 0

    const dateMatch = rest.match(/\bINTERNALDATE\s+"([^"]+)"/i)
    let date = dateMatch?.[1] ?? ""

    let subject = "(无主题)"
    let from: MailAddress[] = []
    let to: MailAddress[] = []

    const envMatch = rest.match(/\bENVELOPE\s*\(/i)
    if (envMatch && envMatch.index != null) {
      const openIdx = rest.indexOf("(", envMatch.index)
      if (openIdx >= 0) {
        const inner = extractBalancedBlock(rest, openIdx)
        const parsedEnv = parseEnvelopeFields(inner)
        if (parsedEnv.subject) subject = parsedEnv.subject
        from = parsedEnv.from
        to = parsedEnv.to
        if (!date && parsedEnv.date) date = parsedEnv.date
      }
    }

    summaries.push({
      uid,
      seq,
      subject,
      from,
      to,
      date,
      seen: flagsStr.includes("\\seen"),
      flagged: flagsStr.includes("\\flagged"),
      hasAttachment: false,
      snippet: "",
      size,
    })
  }

  for (const token of lines) {
    const flattened = flattenLineWithLiterals(token)
    if (/^\*\s+\d+\s+FETCH\s+\(/i.test(flattened)) {
      if (buffer) flushBlock(buffer)
      buffer = flattened
    } else if (/^[A-Za-z0-9]+\s+(?:OK|NO|BAD)\b/i.test(flattened)) {
      if (buffer) {
        flushBlock(buffer)
        buffer = ""
      }
    } else if (buffer) {
      buffer += flattened
    }
  }
  if (buffer) flushBlock(buffer)

  return summaries
}

export async function directTestConnection(
  conn: ConnectionProfile,
  timeoutSeconds: number,
): Promise<{ folder: string; exists: number }> {
  return withImapSession(conn, timeoutSeconds, async ctx => {
    const resp = await ctx.exec('SELECT "INBOX"')
    if (resp.status !== "OK") {
      throw new DirectMailError("imap_select", `打开收件箱失败：${resp.taggedLine}`, "server")
    }
    return { folder: "INBOX", exists: parseSelectExists(resp.lines) }
  })
}

export async function directFetchFolders(
  conn: ConnectionProfile,
  timeoutSeconds: number,
): Promise<MailFolder[]> {
  return withImapSession(conn, timeoutSeconds, async ctx => {
    const resp = await ctx.exec('LIST "" "*"')
    if (resp.status !== "OK") {
      throw new DirectMailError("imap_list", `获取文件夹列表失败：${resp.taggedLine}`, "server")
    }
    const folders = parseListResponses(resp.lines)
    if (folders.length > 0) return folders
    return [{ name: "INBOX", delimiter: "/", flags: ["\\HasNoChildren"] }]
  })
}

async function searchMessageSeqs(
  ctx: ImapSessionContext,
  unseenOnly: boolean,
  keyword: string,
): Promise<number[]> {
  const segments: { text: string; literal?: Uint8Array }[] = [{ text: "SEARCH" }]
  if (unseenOnly) segments.push({ text: " UNSEEN" })

  if (keyword) {
    const encoded = encodeImapArg(keyword)
    if (encoded.trailing) {
      segments.push({ text: " CHARSET UTF-8 TEXT " })
      segments.push({ text: encoded.text, literal: encoded.trailing })
    } else {
      segments.push({ text: ` TEXT ${encoded.text}` })
    }
  }

  let resp = await ctx.execWithLiterals(segments)

  if (resp.status !== "OK" && keyword) {
    const fallbackArgs = unseenOnly
      ? `SEARCH UNSEEN TEXT "${escapeImapQuoted(keyword)}"`
      : `SEARCH TEXT "${escapeImapQuoted(keyword)}"`
    resp = await ctx.exec(fallbackArgs)
  }

  const seqs: number[] = []
  for (const token of resp.lines) {
    const line = token.text.trim()
    if (!line.toUpperCase().startsWith("* SEARCH")) continue
    const parts = line.slice(8).trim().split(/\s+/)
    for (const part of parts) {
      const seq = Number.parseInt(part, 10)
      if (Number.isInteger(seq) && seq > 0) seqs.push(seq)
    }
  }
  return seqs
}

export async function directFetchMessages(
  conn: ConnectionProfile,
  timeoutSeconds: number,
  input: ListMessagesInput = {},
): Promise<ListMessagesResult> {
  const folder = input.folder || "INBOX"
  const page = input.page && input.page > 0 ? input.page : 1
  const pageSize = input.pageSize || DEFAULT_PAGE_SIZE
  const unseenOnly = Boolean(input.unseenOnly)
  const keyword = input.keyword?.trim() || ""

  return withImapSession(conn, timeoutSeconds, async ctx => {
    const selectResp = await ctx.exec(`SELECT "${escapeImapQuoted(folder)}"`)
    if (selectResp.status !== "OK") {
      throw new DirectMailError("imap_select", `打开文件夹 ${folder} 失败：${selectResp.taggedLine}`, "server")
    }

    const exists = parseSelectExists(selectResp.lines)
    if (exists === 0) {
      return { folder, total: 0, page, pageSize, messages: [] }
    }

    let sequenceRange = ""
    let totalCount = exists

    if (unseenOnly || keyword) {
      const seqs = await searchMessageSeqs(ctx, unseenOnly, keyword)
      if (seqs.length === 0) {
        return { folder, total: 0, page, pageSize, messages: [] }
      }
      totalCount = seqs.length
      seqs.sort((left, right) => right - left)
      const startIdx = (page - 1) * pageSize
      const paginated = seqs.slice(startIdx, startIdx + pageSize)
      if (paginated.length === 0) {
        return { folder, total: totalCount, page, pageSize, messages: [] }
      }
      sequenceRange = paginated.join(",")
    } else {
      const start = Math.max(1, exists - page * pageSize + 1)
      const end = Math.max(1, exists - (page - 1) * pageSize)
      if (start > end || end < 1) {
        return { folder, total: exists, page, pageSize, messages: [] }
      }
      sequenceRange = `${start}:${end}`
    }

    const fetchResp = await ctx.exec(
      `FETCH ${sequenceRange} (UID FLAGS INTERNALDATE RFC822.SIZE ENVELOPE)`,
    )
    if (fetchResp.status !== "OK") {
      throw new DirectMailError("imap_fetch", `拉取邮件列表失败：${fetchResp.taggedLine}`, "server")
    }

    const messages = parseFetchSummaryLines(fetchResp.lines)
    messages.sort((left, right) => right.uid - left.uid)

    return {
      folder,
      total: totalCount,
      page,
      pageSize,
      messages,
    }
  })
}

export async function directFetchMessageDetail(
  conn: ConnectionProfile,
  timeoutSeconds: number,
  uid: number,
  folder = "INBOX",
): Promise<MailMessageDetail> {
  return withImapSession(conn, timeoutSeconds, async ctx => {
    const selectResp = await ctx.exec(`SELECT "${escapeImapQuoted(folder)}"`)
    if (selectResp.status !== "OK") {
      throw new DirectMailError("imap_select", `打开文件夹 ${folder} 失败：${selectResp.taggedLine}`, "server")
    }

    const fetchResp = await ctx.exec(
      `UID FETCH ${uid} (BODY.PEEK[] FLAGS INTERNALDATE RFC822.SIZE ENVELOPE)`,
    )
    if (fetchResp.status !== "OK") {
      throw new DirectMailError("imap_fetch", `获取邮件详情失败：${fetchResp.taggedLine}`, "server")
    }

    const rawMimeBytes = extractBodyLiteralBytes(fetchResp.lines)

    if (rawMimeBytes.length === 0) {
      throw new DirectMailError("imap_not_found", "未找到该邮件正文内容（可能已被移走或删除）", "server")
    }

    const summaries = parseFetchSummaryLines(fetchResp.lines)
    const meta = summaries[0]
    const parsed = parseMimeBytes(rawMimeBytes)

    return {
      uid,
      seq: meta?.seq ?? 0,
      subject: parsed.subject || meta?.subject || "(无主题)",
      from: parsed.from.length > 0 ? parsed.from : meta?.from ?? [],
      to: parsed.to.length > 0 ? parsed.to : meta?.to ?? [],
      cc: parsed.cc,
      bcc: parsed.bcc,
      replyTo: parsed.replyTo,
      date: parsed.date || meta?.date || new Date().toISOString(),
      seen: meta?.seen ?? true,
      flagged: meta?.flagged ?? false,
      hasAttachment: parsed.hasAttachment,
      snippet: parsed.text ? parsed.text.slice(0, 100) : "",
      size: meta?.size || rawMimeBytes.length,
      text: parsed.text,
      html: parsed.html,
      messageId: parsed.messageId,
      inReplyTo: parsed.inReplyTo,
      references: parsed.references,
      attachments: parsed.attachments,
    }
  })
}

async function resolveTrashFolder(ctx: ImapSessionContext): Promise<string | null> {
  const listResp = await ctx.exec('LIST "" "*"')
  if (listResp.status !== "OK") return null

  const folders = parseListResponses(listResp.lines)
  const byFlag = folders.find(folder =>
    folder.flags.some(flag => flag.toLowerCase() === "\\trash"),
  )
  if (byFlag) return byFlag.name

  const byName = folders.find(folder =>
    /^(?:deleted messages|trash|deleted|&XfJT0ZAB-|已删除)$/i.test(folder.name),
  )
  return byName?.name ?? null
}

async function moveUidsToFolder(
  ctx: ImapSessionContext,
  uidsStr: string,
  targetFolder: string,
): Promise<boolean> {
  const escaped = escapeImapQuoted(targetFolder)
  if (ctx.capabilities.has("MOVE")) {
    const moveResp = await ctx.exec(`UID MOVE ${uidsStr} "${escaped}"`)
    if (moveResp.status === "OK") return true
  }

  const copyResp = await ctx.exec(`UID COPY ${uidsStr} "${escaped}"`)
  if (copyResp.status !== "OK") return false

  const storeResp = await ctx.exec(`UID STORE ${uidsStr} +FLAGS (\\Deleted)`)
  if (storeResp.status !== "OK") return false

  const expungeResp = await ctx.exec(`UID EXPUNGE ${uidsStr}`)
  if (expungeResp.status !== "OK") {
    await ctx.exec("EXPUNGE")
  }
  return true
}

export async function directApplyMailAction(
  conn: ConnectionProfile,
  timeoutSeconds: number,
  action: MailAction,
  folder = "INBOX",
): Promise<{ updated: number }> {
  return withImapSession(conn, timeoutSeconds, async ctx => {
    const selectResp = await ctx.exec(`SELECT "${escapeImapQuoted(folder)}"`)
    if (selectResp.status !== "OK") {
      throw new DirectMailError("imap_select", `打开文件夹 ${folder} 失败：${selectResp.taggedLine}`, "server")
    }

    const uidsStr = action.uids.join(",")

    if (action.type === "markSeen") {
      const op = action.seen ? "+FLAGS.SILENT" : "-FLAGS.SILENT"
      const resp = await ctx.exec(`UID STORE ${uidsStr} ${op} (\\Seen)`)
      if (resp.status !== "OK") {
        throw new DirectMailError("imap_store", `更新已读状态失败：${resp.taggedLine}`, "server")
      }
      return { updated: action.uids.length }
    }

    if (action.type === "flag") {
      const op = action.flagged ? "+FLAGS.SILENT" : "-FLAGS.SILENT"
      const resp = await ctx.exec(`UID STORE ${uidsStr} ${op} (\\Flagged)`)
      if (resp.status !== "OK") {
        throw new DirectMailError("imap_store", `更新星标状态失败：${resp.taggedLine}`, "server")
      }
      return { updated: action.uids.length }
    }

    if (action.type === "move") {
      const moved = await moveUidsToFolder(ctx, uidsStr, action.folder)
      if (!moved) {
        throw new DirectMailError("imap_move", `移动邮件到 ${action.folder} 失败`, "server")
      }
      return { updated: action.uids.length }
    }

    if (action.type === "delete") {
      const trashFolder = await resolveTrashFolder(ctx)
      const inTrash =
        (trashFolder && trashFolder.toLowerCase() === folder.toLowerCase()) ||
        /trash|deleted|已删除|&xfjt0zab-/i.test(folder)

      if (trashFolder && !inTrash) {
        const moved = await moveUidsToFolder(ctx, uidsStr, trashFolder)
        if (moved) return { updated: action.uids.length }
      }

      const storeResp = await ctx.exec(`UID STORE ${uidsStr} +FLAGS (\\Deleted)`)
      if (storeResp.status !== "OK") {
        throw new DirectMailError("imap_delete", `标记删除失败：${storeResp.taggedLine}`, "server")
      }
      const expungeResp = await ctx.exec(`UID EXPUNGE ${uidsStr}`)
      if (expungeResp.status !== "OK") {
        await ctx.exec("EXPUNGE")
      }
      return { updated: action.uids.length }
    }

    throw new DirectMailError("validation", "不支持的邮件操作类型", "validation")
  })
}
