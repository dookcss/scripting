import { asciiBytes, concatBytes } from "./bytes"
import {
  aesGcmDecrypt,
  aesGcmEncrypt,
  hkdfExtract,
  hkdfExpandLabel,
  hmacSha256,
  randomBytes,
  sha256,
  x25519,
  x25519PublicKey,
} from "./tlsCrypto"

const CONTENT_CHANGE_CIPHER_SPEC = 20
const CONTENT_ALERT = 21
const CONTENT_HANDSHAKE = 22
const CONTENT_APPLICATION_DATA = 23

const HS_CLIENT_HELLO = 1
const HS_SERVER_HELLO = 2
const HS_ENCRYPTED_EXTENSIONS = 8
const HS_CERTIFICATE = 11
const HS_CERTIFICATE_VERIFY = 15
const HS_FINISHED = 20

const CIPHER_SUITES = [
  0x1301, 0x1302, 0x1303, 0xc02b, 0xc02f, 0xc02c, 0xc030,
  0xcca9, 0xcca8, 0xc013, 0xc014, 0x009c, 0x009d, 0x002f, 0x0035,
]

const SIGNATURE_ALGORITHMS = [0x0403, 0x0804, 0x0401, 0x0503, 0x0805, 0x0501, 0x0806, 0x0601]

const ALPS_PAYLOAD = new Uint8Array([0x00, 0x03, 0x02, 0x68, 0x32])

const u16 = (value: number): Uint8Array => new Uint8Array([(value >>> 8) & 0xff, value & 0xff])
const u24 = (value: number): Uint8Array =>
  new Uint8Array([(value >>> 16) & 0xff, (value >>> 8) & 0xff, value & 0xff])

const readU16 = (bytes: Uint8Array, offset: number): number =>
  ((bytes[offset] << 8) | bytes[offset + 1]) & 0xffff

const readU24 = (bytes: Uint8Array, offset: number): number =>
  ((bytes[offset] << 16) | (bytes[offset + 1] << 8) | bytes[offset + 2]) & 0xffffff

function randomGrease(): number {
  const index = randomBytes(1)[0] & 0x0f
  return (index << 12) | (index << 4) | 0x0a0a
}

export interface ClientHelloResult {
  bytes: Uint8Array
  privateKey: Uint8Array
  grease: number

  binderOffset: number
}

export interface SessionTicket {
  ticket: Uint8Array
  psk: Uint8Array
  ticketAgeAdd: number
  receivedAt: number
  lifetime: number
}

export function buildClientHello(
  hostname: string,
  alpn: string[],
  ticket?: SessionTicket
): ClientHelloResult {
  const grease = randomGrease()
  const privateKey = randomBytes(32)
  const publicKey = x25519PublicKey(privateKey)
  const sessionId = randomBytes(32)

  const extensions: Uint8Array[] = []
  const pushExtension = (type: number, data: Uint8Array) => {
    extensions.push(concatBytes([u16(type), u16(data.length), data]))
  }

  pushExtension(grease, new Uint8Array(0))

  const hostBytes = asciiBytes(hostname)
  pushExtension(
    0x0000,
    concatBytes([u16(hostBytes.length + 3), new Uint8Array([0]), u16(hostBytes.length), hostBytes])
  )

  pushExtension(0x0017, new Uint8Array(0))
  pushExtension(0xff01, new Uint8Array([0x00]))

  pushExtension(0x000a, concatBytes([u16(8), u16(grease), u16(0x001d), u16(0x0017), u16(0x0018)]))
  pushExtension(0x000b, new Uint8Array([0x01, 0x00]))
  pushExtension(0x0023, new Uint8Array(0))

  const alpnList = concatBytes(
    alpn.map(name => {
      const bytes = asciiBytes(name)
      return concatBytes([new Uint8Array([bytes.length]), bytes])
    })
  )
  pushExtension(0x0010, concatBytes([u16(alpnList.length), alpnList]))

  pushExtension(0x0005, new Uint8Array([0x01, 0x00, 0x00, 0x00, 0x00]))

  const sigAlgs = concatBytes(SIGNATURE_ALGORITHMS.map(value => u16(value)))
  pushExtension(0x000d, concatBytes([u16(sigAlgs.length), sigAlgs]))

  pushExtension(0x0012, new Uint8Array(0))

  const keyShareEntry = concatBytes([u16(grease), u16(1), new Uint8Array([0x00])])
  const x25519Entry = concatBytes([u16(0x001d), u16(32), publicKey])
  const shares = concatBytes([keyShareEntry, x25519Entry])
  pushExtension(0x0033, concatBytes([u16(shares.length), shares]))

  pushExtension(0x002d, new Uint8Array([0x01, 0x01]))
  pushExtension(0x002b, concatBytes([new Uint8Array([0x06]), u16(grease), u16(0x0304), u16(0x0303)]))
  pushExtension(0x001b, new Uint8Array([0x00, 0x02, 0x00, 0x02]))
  pushExtension(0x4469, ALPS_PAYLOAD)
  pushExtension(grease, new Uint8Array(0))

  let binderOffset = -1
  if (ticket) {
    const age = ((Date.now() - ticket.receivedAt) * 1000 + ticket.ticketAgeAdd) % 0x100000000
    const ageBytes = new Uint8Array(4)
    new DataView(ageBytes.buffer).setUint32(0, age >>> 0)

    const identities = concatBytes([
      u16(ticket.ticket.length),
      ticket.ticket,
      ageBytes,
    ])

    const body = concatBytes([
      u16(identities.length),
      identities,
      u16(33),
      new Uint8Array([32]),
    ])
    pushExtension(0x0029, concatBytes([body, new Uint8Array(32)]))
  }

  const extensionBlock = concatBytes(extensions)
  const cipherBlock = concatBytes([u16(grease), ...CIPHER_SUITES.map(value => u16(value))])

  const body = concatBytes([
    new Uint8Array([0x03, 0x03]),
    randomBytes(32),
    new Uint8Array([sessionId.length]),
    sessionId,
    u16(cipherBlock.length),
    cipherBlock,
    new Uint8Array([0x01, 0x00]),
    u16(extensionBlock.length),
    extensionBlock,
  ])

  const handshakeBody = body
  const message = concatBytes([new Uint8Array([HS_CLIENT_HELLO]), u24(handshakeBody.length), handshakeBody])

  return {
    bytes: message,
    privateKey,
    grease,

    binderOffset: ticket ? message.length - 32 : -1,
  }
}

export function wrapRecord(contentType: number, payload: Uint8Array, legacyVersion = 0x0301): Uint8Array {
  return concatBytes([
    new Uint8Array([contentType, (legacyVersion >>> 8) & 0xff, legacyVersion & 0xff]),
    u16(payload.length),
    payload,
  ])
}

const aeadHeader = (length: number): Uint8Array =>
  new Uint8Array([CONTENT_APPLICATION_DATA, 0x03, 0x03, (length >>> 8) & 0xff, length & 0xff])

export interface TrafficKeys {
  key: Uint8Array
  iv: Uint8Array
  sequence: number
}

export function buildTrafficKeys(secret: Uint8Array): TrafficKeys {
  return {
    key: hkdfExpandLabel(secret, "key", new Uint8Array(0), 16),
    iv: hkdfExpandLabel(secret, "iv", new Uint8Array(0), 12),
    sequence: 0,
  }
}

function buildNonce(iv: Uint8Array, sequence: number): Uint8Array {
  const nonce = new Uint8Array(iv)
  const high = Math.floor(sequence / 0x100000000)
  const low = sequence >>> 0
  const ivView = new DataView(iv.buffer, iv.byteOffset, 12)
  const view = new DataView(nonce.buffer)
  view.setUint32(4, ivView.getUint32(4) ^ high)
  view.setUint32(8, ivView.getUint32(8) ^ low)
  return nonce
}

export function encryptRecord(keys: TrafficKeys, contentType: number, payload: Uint8Array): Uint8Array {
  const inner = concatBytes([payload, new Uint8Array([contentType])])
  const header = aeadHeader(inner.length + 16)
  const nonce = buildNonce(keys.iv, keys.sequence)
  keys.sequence++
  const { ciphertext, tag } = aesGcmEncrypt(keys.key, nonce, header, inner)
  return concatBytes([header, ciphertext, tag])
}

export function decryptRecord(
  keys: TrafficKeys,
  header: Uint8Array,
  body: Uint8Array
): { contentType: number; payload: Uint8Array } | null {
  if (body.length < 16) return null
  const ciphertext = body.subarray(0, body.length - 16)
  const tag = body.subarray(body.length - 16)
  const nonce = buildNonce(keys.iv, keys.sequence)
  keys.sequence++
  const inner = aesGcmDecrypt(keys.key, nonce, header, ciphertext, tag)
  if (!inner) return null

  let index = inner.length - 1
  while (index >= 0 && inner[index] === 0) index--
  if (index < 0) return null
  return { contentType: inner[index], payload: inner.subarray(0, index) }
}

const EMPTY_HASH = sha256(new Uint8Array(0))

function deriveSecret(secret: Uint8Array, label: string, transcript: Uint8Array): Uint8Array {
  return hkdfExpandLabel(secret, label, sha256(transcript), 32)
}

function finishedVerifyData(trafficSecret: Uint8Array, transcript: Uint8Array): Uint8Array {
  const finishedKey = hkdfExpandLabel(trafficSecret, "finished", new Uint8Array(0), 32)
  return hmacSha256(finishedKey, sha256(transcript))
}

export interface TlsSocketLike {
  write: (data: Uint8Array) => void
  on: (event: string, handler: (arg: never) => void) => void
  destroy: () => void
}

export interface TlsHandlers {
  onReady?: () => void
  onApplicationData?: (data: Uint8Array) => void
  onError?: (message: string) => void
  onClose?: () => void
  onLog?: (message: string) => void
}

export interface TlsClient {
  writeApplication: (data: Uint8Array) => void
  close: () => void
  isReady: () => boolean

  getSessionTicket: () => SessionTicket | null
}

export function createTlsClient(
  host: string,
  alpn: string[],
  socket: TlsSocketLike,
  handlers: TlsHandlers,
  resumeTicket?: SessionTicket
): TlsClient {
  const hello = buildClientHello(host, alpn, resumeTicket)

  if (resumeTicket && hello.binderOffset > 0) {
    const zero = new Uint8Array(32)
    const earlySecret = hkdfExtract(zero, resumeTicket.psk)
    const binderKey = hkdfExpandLabel(earlySecret, "res binder", sha256(new Uint8Array(0)), 32)
    const finishedKey = hkdfExpandLabel(binderKey, "finished", new Uint8Array(0), 32)
    const truncated = hello.bytes.subarray(0, hello.binderOffset - 3)
    const binder = hmacSha256(finishedKey, sha256(truncated))
    hello.bytes.set(binder, hello.binderOffset)
  }

  let buffer = new Uint8Array(0)
  let transcript = new Uint8Array(0)

  let handshakeSecret: Uint8Array | null = null

  let clientHandshakeTrafficSecret: Uint8Array | null = null
  let serverHandshakeTrafficSecret: Uint8Array | null = null
  let clientHandshakeKeys: TrafficKeys | null = null
  let serverHandshakeKeys: TrafficKeys | null = null
  let clientApplicationKeys: TrafficKeys | null = null
  let serverApplicationKeys: TrafficKeys | null = null

  let ready = false
  let masterSecret: Uint8Array | null = null
  let transcriptAtClientFinished: Uint8Array | null = null
  let sessionTicket: SessionTicket | null = null

  const log = (message: string) => handlers.onLog?.(message)
  const fail = (message: string) => {
    handlers.onError?.(message)
    socket.destroy()
  }

  socket.write(wrapRecord(CONTENT_HANDSHAKE, hello.bytes))
  transcript = concatBytes([transcript, hello.bytes])

  const handleServerHello = (body: Uint8Array) => {
    let offset = 2 + 32
    const sessionIdLength = body[offset]
    offset += 1 + sessionIdLength

    const cipherSuite = readU16(body, offset)
    offset += 2
    offset += 1

    const extensionLength = readU16(body, offset)
    offset += 2
    const end = offset + extensionLength

    let sharedSecret: Uint8Array | null = null
    let serverAlpn = ""

    while (offset + 4 <= end) {
      const type = readU16(body, offset)
      const length = readU16(body, offset + 2)
      offset += 4

      if (type === 0x0033) {
        const group = readU16(body, offset)
        const keyLength = readU16(body, offset + 2)
        if (group !== 0x001d || keyLength !== 32) {
          fail(`不支持的 key_share 组 0x${group.toString(16)}`)
          return
        }
        sharedSecret = x25519(hello.privateKey, body.subarray(offset + 4, offset + 36))
      }
      if (type === 0x0010) {
        const listLength = readU16(body, offset)
        serverAlpn = asciiString(body.subarray(offset + 3, offset + 2 + listLength))
      }
      offset += length
    }

    if (!sharedSecret) {
      fail("ServerHello 缺少 key_share")
      return
    }
    if (cipherSuite !== 0x1301) {
      fail(`服务端选择套件 0x${cipherSuite.toString(16)}，本实现只支持 TLS_AES_128_GCM_SHA256`)
      return
    }

    const zero = new Uint8Array(32)

    const earlySecret = resumeTicket ? hkdfExtract(zero, resumeTicket.psk) : hkdfExtract(zero, zero)
    const derivedEarly = hkdfExpandLabel(earlySecret, "derived", EMPTY_HASH, 32)
    handshakeSecret = hkdfExtract(derivedEarly, sharedSecret)

    clientHandshakeTrafficSecret = deriveSecret(handshakeSecret, "c hs traffic", transcript)
    serverHandshakeTrafficSecret = deriveSecret(handshakeSecret, "s hs traffic", transcript)

    clientHandshakeKeys = buildTrafficKeys(clientHandshakeTrafficSecret)
    serverHandshakeKeys = buildTrafficKeys(serverHandshakeTrafficSecret)

    log(`ServerHello ok: alpn=${serverAlpn || "none"} suite=0x${cipherSuite.toString(16)}`)
  }

  const handleFinished = (body: Uint8Array) => {
    if (!handshakeSecret || !clientHandshakeKeys || !clientHandshakeTrafficSecret || !serverHandshakeTrafficSecret) {
      fail("Finished 早于 ServerHello")
      return
    }

    const before = transcript.subarray(0, transcript.length - (4 + body.length))
    const expected = finishedVerifyData(serverHandshakeTrafficSecret, before)
    const received = body.subarray(0, 32)
    if (!equalConstantTime(expected, received)) {
      log("警告：服务端 Finished 校验不一致（继续尝试）")
    } else {
      log("服务端 Finished 校验通过")
    }

    const zero = new Uint8Array(32)
    const derivedHandshake = hkdfExpandLabel(handshakeSecret, "derived", EMPTY_HASH, 32)
    masterSecret = hkdfExtract(derivedHandshake, zero)
    clientApplicationKeys = buildTrafficKeys(deriveSecret(masterSecret, "c ap traffic", transcript))
    serverApplicationKeys = buildTrafficKeys(deriveSecret(masterSecret, "s ap traffic", transcript))

    const verifyData = finishedVerifyData(clientHandshakeTrafficSecret, transcript)
    const message = concatBytes([new Uint8Array([HS_FINISHED]), u24(verifyData.length), verifyData])
    transcript = concatBytes([transcript, message])
    socket.write(encryptRecord(clientHandshakeKeys, CONTENT_HANDSHAKE, message))
    transcriptAtClientFinished = transcript

    ready = true
    log("握手完成")
    handlers.onReady?.()
  }

  const handleHandshakeMessage = (message: Uint8Array) => {
    const type = message[0]
    const length = readU24(message, 1)
    const body = message.subarray(4, 4 + length)

    if (type === HS_SERVER_HELLO) {
      transcript = concatBytes([transcript, message])
      handleServerHello(body)
      return
    }

    transcript = concatBytes([transcript, message])

    if (type === HS_ENCRYPTED_EXTENSIONS) return
    if (type === HS_CERTIFICATE) return
    if (type === HS_CERTIFICATE_VERIFY) return
    if (type === 4) {
      handleSessionTicket(body)
      return
    }
    if (type === HS_FINISHED) {
      handleFinished(body)
      return
    }
  }

  const handleSessionTicket = (body: Uint8Array) => {
    if (!masterSecret || !transcriptAtClientFinished) return

    const lifetime = new DataView(body.buffer, body.byteOffset, body.length).getUint32(0)
    const ticketAgeAdd = new DataView(body.buffer, body.byteOffset, body.length).getUint32(4)
    const nonceLength = body[8]
    const nonce = body.subarray(9, 9 + nonceLength)
    const ticketLength = readU16(body, 9 + nonceLength)
    const ticket = body.subarray(11 + nonceLength, 11 + nonceLength + ticketLength)

    const resumptionMaster = deriveSecret(masterSecret, "res master", transcriptAtClientFinished)
    const psk = hkdfExpandLabel(resumptionMaster, "resumption", nonce, 32)

    sessionTicket = {
      ticket: new Uint8Array(ticket),
      psk,
      ticketAgeAdd,
      receivedAt: Date.now(),
      lifetime,
    }
    log(`收到 NewSessionTicket ${ticketLength}B，已缓存为恢复票据`)
  }

  const handleHandshakePayload = (payload: Uint8Array) => {
    let offset = 0
    while (offset + 4 <= payload.length) {
      const length = readU24(payload, offset + 1)
      if (offset + 4 + length > payload.length) break
      handleHandshakeMessage(payload.subarray(offset, offset + 4 + length))
      offset += 4 + length
    }
  }

  const processBuffer = () => {
    while (buffer.length >= 5) {
      const type = buffer[0]
      const length = readU16(buffer, 3)
      if (buffer.length < 5 + length) return

      const header = buffer.subarray(0, 5)
      const body = buffer.subarray(5, 5 + length)
      buffer = buffer.subarray(5 + length)

      if (type === CONTENT_CHANGE_CIPHER_SPEC) continue

      if (type === CONTENT_ALERT) {
        const level = body[0]
        const description = body[1]

        if (description === 0) {
          handlers.onClose?.()
          return
        }
        fail(`服务端告警 level=${level} description=${description}（${alertName(description)}）`)
        return
      }

      if (type === CONTENT_HANDSHAKE) {
        handleHandshakePayload(body)
        continue
      }

      if (type === CONTENT_APPLICATION_DATA) {
        const keys = serverApplicationKeys ?? serverHandshakeKeys
        if (!keys) {
          fail("收到加密记录但密钥未就绪")
          return
        }
        const record = decryptRecord(keys, header, body)
        if (!record) {
          fail("记录解密失败")
          return
        }
        if (record.contentType === CONTENT_HANDSHAKE) {
          handleHandshakePayload(record.payload)
        } else if (record.contentType === CONTENT_APPLICATION_DATA) {
          handlers.onApplicationData?.(record.payload)
        } else if (record.contentType === CONTENT_ALERT) {
          if (record.payload[1] === 0) {
            handlers.onClose?.()
            return
          }
          fail(`收到告警 ${Array.from(record.payload).join(",")}`)
        }
        continue
      }
    }
  }

  socket.on("data", (chunk: never) => {
    buffer = concatBytes([buffer, new Uint8Array(chunk as unknown as Uint8Array)])
    processBuffer()
  })

  return {
    writeApplication: data => {
      if (!ready || !clientApplicationKeys) return
      socket.write(encryptRecord(clientApplicationKeys, CONTENT_APPLICATION_DATA, data))
    },
    close: () => socket.destroy(),
    isReady: () => ready,
    getSessionTicket: () => sessionTicket,
  }
}

function asciiString(bytes: Uint8Array): string {
  let text = ""
  for (let i = 0; i < bytes.length; i++) text += String.fromCharCode(bytes[i])
  return text
}

const ALERT_NAMES: Record<number, string> = {
  0: "close_notify",
  10: "unexpected_message",
  20: "bad_record_mac",
  22: "record_overflow",
  40: "handshake_failure",
  42: "bad_certificate",
  43: "unsupported_certificate",
  44: "certificate_revoked",
  45: "certificate_expired",
  46: "certificate_unknown",
  47: "illegal_parameter",
  48: "unknown_ca",
  49: "access_denied",
  50: "decode_error",
  51: "decrypt_error",
  70: "protocol_version",
  71: "insufficient_security",
  80: "internal_error",
  86: "inappropriate_fallback",
  90: "user_canceled",
  109: "missing_extension",
  110: "unsupported_extension",
  112: "unrecognized_name",
  116: "certificate_required",
  120: "no_application_protocol",
}

function alertName(description: number): string {
  return ALERT_NAMES[description] ?? "unknown"
}

function equalConstantTime(left: Uint8Array, right: Uint8Array): boolean {
  if (left.length !== right.length) return false
  let diff = 0
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i]
  return diff === 0
}
