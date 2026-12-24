import { Buffer } from "node:buffer"
import type { ConnectionProfile, SendMailInput } from "../types"
import { DirectMailError, DirectSocketClient } from "./directSocket"
import { encodeMimeHeader } from "./mimeCodec"

const SEND_CHUNK_BYTES = 32 * 1024

function extractEmailAddress(address: string): string {
  const match = address.match(/<([^>]+)>/)
  return (match ? match[1] : address).trim()
}

function wrapBase64Lines(base64: string): string {
  const clean = base64.replace(/\s+/g, "")
  if (!clean) return ""
  const lines: string[] = []
  for (let i = 0; i < clean.length; i += 76) {
    lines.push(clean.slice(i, i + 76))
  }
  return lines.join("\r\n")
}

function textToWrappedBase64(text: string): string {
  const normalized = text.replace(/\r?\n/g, "\r\n")
  const b64 = Buffer.from(normalized, "utf8").toString("base64")
  return wrapBase64Lines(b64)
}

function buildEhloDomain(email: string): string {
  const domain = email.split("@")[1]?.trim()
  if (domain && /^[A-Za-z0-9.-]+$/.test(domain)) return domain
  return "localhost"
}

function buildMessageId(email: string): string {
  const domain = buildEhloDomain(email)
  const rand = Math.random().toString(36).slice(2, 10)
  return `<${Date.now()}.${rand}@${domain}>`
}

async function readSmtpReply(socket: DirectSocketClient): Promise<{ code: string; text: string }> {
  let full = ""
  while (true) {
    const line = await socket.readLineText()
    full += line
    if (line.length >= 4 && line[3] === " ") {
      return { code: line.slice(0, 3), text: full.trim() }
    }
    if (line.length <= 3 && !line.includes("-")) {
      return { code: line.trim(), text: full.trim() }
    }
  }
}

function parseSmtpAuthMethods(ehloReply: string): Set<string> {
  const methods = new Set<string>()
  for (const line of ehloReply.split(/\r?\n/)) {
    const match = line.match(/AUTH[=\s]+(.+)$/i)
    if (!match) continue
    for (const token of match[1].trim().split(/\s+/)) {
      methods.add(token.toUpperCase())
    }
  }
  return methods
}

function buildMimePayload(conn: ConnectionProfile, mail: SendMailInput, messageId: string): string {
  const headers: string[] = [
    `Message-ID: ${messageId}`,
    `From: <${conn.email}>`,
    `To: ${mail.to.join(", ")}`,
  ]
  if (mail.cc?.length) headers.push(`Cc: ${mail.cc.join(", ")}`)
  if (mail.replyTo) headers.push(`Reply-To: ${mail.replyTo}`)
  headers.push(`Subject: ${encodeMimeHeader(mail.subject)}`)
  headers.push(`Date: ${new Date().toUTCString()}`)
  headers.push("MIME-Version: 1.0")
  if (mail.inReplyTo) headers.push(`In-Reply-To: ${mail.inReplyTo}`)
  if (mail.references) headers.push(`References: ${mail.references}`)

  const lines: string[] = [...headers]
  const hasAttachments = Boolean(mail.attachments?.length)
  const mixedBoundary = hasAttachments
    ? `----=_Mixed_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
    : ""

  if (hasAttachments) {
    lines.push(`Content-Type: multipart/mixed; boundary="${mixedBoundary}"`)
    lines.push("")
    lines.push(`--${mixedBoundary}`)
  }

  if (mail.text && mail.html) {
    const altBoundary = `----=_Alt_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 8)}`
    lines.push(`Content-Type: multipart/alternative; boundary="${altBoundary}"`)
    lines.push("")
    lines.push(`--${altBoundary}`)
    lines.push("Content-Type: text/plain; charset=UTF-8")
    lines.push("Content-Transfer-Encoding: base64")
    lines.push("")
    lines.push(textToWrappedBase64(mail.text))
    lines.push("")
    lines.push(`--${altBoundary}`)
    lines.push("Content-Type: text/html; charset=UTF-8")
    lines.push("Content-Transfer-Encoding: base64")
    lines.push("")
    lines.push(textToWrappedBase64(mail.html))
    lines.push("")
    lines.push(`--${altBoundary}--`)
  } else if (mail.html) {
    lines.push("Content-Type: text/html; charset=UTF-8")
    lines.push("Content-Transfer-Encoding: base64")
    lines.push("")
    lines.push(textToWrappedBase64(mail.html))
  } else {
    lines.push("Content-Type: text/plain; charset=UTF-8")
    lines.push("Content-Transfer-Encoding: base64")
    lines.push("")
    lines.push(textToWrappedBase64(mail.text || ""))
  }

  if (hasAttachments && mail.attachments) {
    for (const attachment of mail.attachments) {
      const mimeType = attachment.mimeType || "application/octet-stream"
      const encodedName = encodeMimeHeader(attachment.filename)
      let cleanBase64 = attachment.content
      if (cleanBase64.includes(";base64,")) {
        cleanBase64 = cleanBase64.split(";base64,")[1] ?? cleanBase64
      }
      lines.push("")
      lines.push(`--${mixedBoundary}`)
      lines.push(`Content-Type: ${mimeType}; name="${encodedName}"`)
      lines.push(`Content-Disposition: attachment; filename="${encodedName}"`)
      lines.push("Content-Transfer-Encoding: base64")
      lines.push("")
      lines.push(wrapBase64Lines(cleanBase64))
    }
    lines.push("")
    lines.push(`--${mixedBoundary}--`)
  }

  const raw = lines.join("\r\n")

  return raw.replace(/\r?\n\./g, "\r\n..")
}

export async function directSendMail(
  conn: ConnectionProfile,
  timeoutSeconds: number,
  mail: SendMailInput,
): Promise<{ messageId: string }> {
  const useTls = conn.smtpSecure || conn.smtpPort === 465
  if (!useTls) {
    throw new DirectMailError(
      "smtp_starttls",
      "本机直连仅支持 SSL/TLS 直连端口（如 465）。当前账号使用 STARTTLS（如 587），请改用 SMTP 465（开启 SSL 并关闭 STARTTLS），或在设置中配置本地/Worker 中转。",
      "validation",
    )
  }

  const timeoutMs = Math.max(15_000, timeoutSeconds * 1000)
  const socket = new DirectSocketClient({
    host: conn.smtpHost,
    port: conn.smtpPort,
    useTls: true,
    connectTimeoutMs: Math.min(20_000, timeoutMs),
    readTimeoutMs: timeoutMs,
  })

  try {
    let reply = await readSmtpReply(socket)
    if (!reply.code.startsWith("220")) {
      throw new DirectMailError("smtp_greeting", `SMTP 服务器欢迎语异常：${reply.text}`, "server")
    }

    await socket.write(`EHLO ${buildEhloDomain(conn.email)}\r\n`)
    reply = await readSmtpReply(socket)
    if (!reply.code.startsWith("250")) {
      throw new DirectMailError("smtp_ehlo", `SMTP EHLO 握手失败：${reply.text}`, "server")
    }

    const authMethods = parseSmtpAuthMethods(reply.text)
    const loginUser = conn.username || conn.email

    if (authMethods.has("PLAIN") && !authMethods.has("LOGIN")) {
      const sasl = Buffer.from(`\0${loginUser}\0${conn.password}`, "utf8").toString("base64")
      await socket.write(`AUTH PLAIN ${sasl}\r\n`)
      reply = await readSmtpReply(socket)
      if (!reply.code.startsWith("235")) {
        throw new DirectMailError("smtp_auth", `SMTP 认证失败：${reply.text}`, "auth")
      }
    } else {
      await socket.write("AUTH LOGIN\r\n")
      reply = await readSmtpReply(socket)
      if (!reply.code.startsWith("334")) {
        throw new DirectMailError("smtp_auth", `SMTP AUTH LOGIN 被拒绝：${reply.text}`, "auth")
      }

      await socket.write(`${Buffer.from(loginUser, "utf8").toString("base64")}\r\n`)
      reply = await readSmtpReply(socket)
      if (!reply.code.startsWith("334")) {
        throw new DirectMailError("smtp_auth", `SMTP 用户名验证失败：${reply.text}`, "auth")
      }

      await socket.write(`${Buffer.from(conn.password, "utf8").toString("base64")}\r\n`)
      reply = await readSmtpReply(socket)
      if (!reply.code.startsWith("235")) {
        throw new DirectMailError(
          "smtp_auth",
          `SMTP 密码/授权码验证失败，请确认已开启 SMTP 服务并使用授权码（${reply.text}）`,
          "auth",
        )
      }
    }

    await socket.write(`MAIL FROM:<${conn.email}>\r\n`)
    reply = await readSmtpReply(socket)
    if (!reply.code.startsWith("250")) {
      throw new DirectMailError("smtp_mail_from", `发件人地址被拒绝：${reply.text}`, "server")
    }

    const recipients = [...mail.to, ...(mail.cc ?? []), ...(mail.bcc ?? [])]
    for (const recipient of recipients) {
      const emailOnly = extractEmailAddress(recipient)
      if (!emailOnly) continue
      await socket.write(`RCPT TO:<${emailOnly}>\r\n`)
      reply = await readSmtpReply(socket)
      if (!reply.code.startsWith("250")) {
        throw new DirectMailError("smtp_rcpt_to", `收件人 ${emailOnly} 被拒绝：${reply.text}`, "validation")
      }
    }

    await socket.write("DATA\r\n")
    reply = await readSmtpReply(socket)
    if (!reply.code.startsWith("354")) {
      throw new DirectMailError("smtp_data", `服务器未准备接收邮件内容：${reply.text}`, "server")
    }

    const messageId = buildMessageId(conn.email)
    const mime = buildMimePayload(conn, mail, messageId)
    const payloadBytes = new TextEncoder().encode(mime)

    for (let offset = 0; offset < payloadBytes.length; offset += SEND_CHUNK_BYTES) {
      await socket.write(payloadBytes.subarray(offset, offset + SEND_CHUNK_BYTES))
    }
    await socket.write("\r\n.\r\n")

    reply = await readSmtpReply(socket)
    if (!reply.code.startsWith("250")) {
      throw new DirectMailError("smtp_commit", `邮件投递被拒绝：${reply.text}`, "server")
    }

    try {
      await socket.write("QUIT\r\n")
      await readSmtpReply(socket)
    } catch {

    }

    return { messageId }
  } finally {
    socket.destroy()
  }
}
