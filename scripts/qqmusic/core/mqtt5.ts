export interface MqttUserProperty {
  key: string
  value: string
}

export interface MqttConnectOptions {
  clientId?: string
  keepAlive?: number
  authMethod?: string
  userProperties?: MqttUserProperty[]
}

export type MqttPacket =
  | {
    type: "connack"
    sessionPresent: boolean
    reasonCode: number
    serverKeepAlive?: number
    serverReference?: string
  }
  | { type: "suback"; packetId: number; reasonCodes: number[] }
  | {
    type: "publish"
    topic: string
    qos: number
    packetId?: number
    userProperties: Record<string, string>
    payload: Uint8Array
    payloadText: string
  }
  | { type: "pingresp" }
  | { type: "disconnect"; reasonCode: number }
  | { type: "unknown"; packetType: number }

const BASE64_CHARS = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"

export function bytesToBase64(bytes: Uint8Array): string {
  let out = ""
  const len = bytes.length
  for (let i = 0; i < len; i += 3) {
    const b0 = bytes[i]
    const b1 = i + 1 < len ? bytes[i + 1] : 0
    const b2 = i + 2 < len ? bytes[i + 2] : 0
    const triple = (b0 << 16) | (b1 << 8) | b2
    out += BASE64_CHARS[(triple >> 18) & 0x3f]
    out += BASE64_CHARS[(triple >> 12) & 0x3f]
    out += i + 1 < len ? BASE64_CHARS[(triple >> 6) & 0x3f] : "="
    out += i + 2 < len ? BASE64_CHARS[triple & 0x3f] : "="
  }
  return out
}

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/[^A-Za-z0-9+/=]/g, "")
  if (!clean) return new Uint8Array(0)
  const pad = clean.endsWith("==") ? 2 : clean.endsWith("=") ? 1 : 0
  const outLen = Math.max(0, ((clean.length * 3) >> 2) - pad)
  const out = new Uint8Array(outLen)
  let o = 0
  for (let i = 0; i < clean.length; i += 4) {
    const c0 = BASE64_CHARS.indexOf(clean[i])
    const c1 = BASE64_CHARS.indexOf(clean[i + 1])
    const c2 = clean[i + 2] === "=" ? 0 : BASE64_CHARS.indexOf(clean[i + 2])
    const c3 = clean[i + 3] === "=" ? 0 : BASE64_CHARS.indexOf(clean[i + 3])
    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3
    if (o < outLen) out[o++] = (triple >> 16) & 0xff
    if (o < outLen) out[o++] = (triple >> 8) & 0xff
    if (o < outLen) out[o++] = triple & 0xff
  }
  return out
}

export function encodeUtf8(str: string): Uint8Array {
  const bytes: number[] = []
  for (let i = 0; i < str.length; i++) {
    let code = str.charCodeAt(i)
    if (code >= 0xd800 && code <= 0xdbff && i + 1 < str.length) {
      const next = str.charCodeAt(i + 1)
      if (next >= 0xdc00 && next <= 0xdfff) {
        code = ((code - 0xd800) << 10) + (next - 0xdc00) + 0x10000
        i++
      }
    }
    if (code < 0x80) {
      bytes.push(code)
    } else if (code < 0x800) {
      bytes.push(0xc0 | (code >> 6), 0x80 | (code & 0x3f))
    } else if (code < 0x10000) {
      bytes.push(0xe0 | (code >> 12), 0x80 | ((code >> 6) & 0x3f), 0x80 | (code & 0x3f))
    } else {
      bytes.push(
        0xf0 | (code >> 18),
        0x80 | ((code >> 12) & 0x3f),
        0x80 | ((code >> 6) & 0x3f),
        0x80 | (code & 0x3f),
      )
    }
  }
  return new Uint8Array(bytes)
}

export function decodeUtf8(bytes: Uint8Array): string {
  let out = ""
  let i = 0
  while (i < bytes.length) {
    const b0 = bytes[i++]
    if (b0 < 0x80) {
      out += String.fromCharCode(b0)
    } else if ((b0 & 0xe0) === 0xc0 && i < bytes.length) {
      const b1 = bytes[i++]
      out += String.fromCharCode(((b0 & 0x1f) << 6) | (b1 & 0x3f))
    } else if ((b0 & 0xf0) === 0xe0 && i + 1 < bytes.length) {
      const b1 = bytes[i++]
      const b2 = bytes[i++]
      out += String.fromCharCode(((b0 & 0x0f) << 12) | ((b1 & 0x3f) << 6) | (b2 & 0x3f))
    } else if ((b0 & 0xf8) === 0xf0 && i + 2 < bytes.length) {
      const b1 = bytes[i++]
      const b2 = bytes[i++]
      const b3 = bytes[i++]
      let cp = ((b0 & 0x07) << 18) | ((b1 & 0x3f) << 12) | ((b2 & 0x3f) << 6) | (b3 & 0x3f)
      cp -= 0x10000
      out += String.fromCharCode(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff))
    } else {
      out += "\uFFFD"
    }
  }
  return out
}

export function concatBytes(...chunks: Uint8Array[]): Uint8Array {
  let total = 0
  for (const c of chunks) total += c.length
  const out = new Uint8Array(total)
  let offset = 0
  for (const c of chunks) {
    out.set(c, offset)
    offset += c.length
  }
  return out
}

export function encodeVariableByteInt(value: number): Uint8Array {
  if (!Number.isInteger(value) || value < 0 || value > 268_435_455) {
    throw new Error(`MQTT variable byte int out of range: ${value}`)
  }
  const out: number[] = []
  let x = value
  do {
    let encodedByte = x % 128
    x = Math.floor(x / 128)
    if (x > 0) encodedByte |= 0x80
    out.push(encodedByte)
  } while (x > 0)
  return new Uint8Array(out)
}

export function decodeVariableByteInt(buf: Uint8Array, offset: number): { value: number; nextOffset: number } | null {
  let multiplier = 1
  let value = 0
  let idx = offset
  for (let count = 0; count < 4; count++) {
    if (idx >= buf.length) return null
    const byte = buf[idx++]
    value += (byte & 0x7f) * multiplier
    if ((byte & 0x80) === 0) {
      return { value, nextOffset: idx }
    }
    multiplier *= 128
  }
  throw new Error("Malformed MQTT variable byte integer")
}

function encodeString(str: string): Uint8Array {
  const data = encodeUtf8(str)
  const out = new Uint8Array(2 + data.length)
  out[0] = (data.length >> 8) & 0xff
  out[1] = data.length & 0xff
  out.set(data, 2)
  return out
}

function encodeUserProperties(props?: MqttUserProperty[]): Uint8Array {
  if (!props || !props.length) return new Uint8Array(0)
  const parts: Uint8Array[] = []
  for (const { key, value } of props) {
    parts.push(new Uint8Array([0x26]), encodeString(key), encodeString(value))
  }
  return concatBytes(...parts)
}

export function buildConnectPacket(options: MqttConnectOptions): Uint8Array {
  const protocolName = encodeString("MQTT")
  const protocolLevel = new Uint8Array([0x05])
  const connectFlags = new Uint8Array([0x02])
  const keepAliveSec = options.keepAlive ?? 45
  const keepAlive = new Uint8Array([(keepAliveSec >> 8) & 0xff, keepAliveSec & 0xff])

  const propParts: Uint8Array[] = []
  if (options.authMethod) {
    propParts.push(new Uint8Array([0x15]), encodeString(options.authMethod))
  }
  if (options.userProperties?.length) {
    propParts.push(encodeUserProperties(options.userProperties))
  }
  const propBody = concatBytes(...propParts)
  const propLen = encodeVariableByteInt(propBody.length)

  const clientId = encodeString(options.clientId ?? "")

  const body = concatBytes(protocolName, protocolLevel, connectFlags, keepAlive, propLen, propBody, clientId)
  return concatBytes(new Uint8Array([0x10]), encodeVariableByteInt(body.length), body)
}

export function buildSubscribePacket(
  packetId: number,
  topic: string,
  userProperties?: MqttUserProperty[],
): Uint8Array {
  const pid = new Uint8Array([(packetId >> 8) & 0xff, packetId & 0xff])
  const propBody = encodeUserProperties(userProperties)
  const propLen = encodeVariableByteInt(propBody.length)
  const topicFilter = encodeString(topic)
  const qosByte = new Uint8Array([0x00])

  const body = concatBytes(pid, propLen, propBody, topicFilter, qosByte)
  return concatBytes(new Uint8Array([0x82]), encodeVariableByteInt(body.length), body)
}

export function buildPingReqPacket(): Uint8Array {
  return new Uint8Array([0xc0, 0x00])
}

export function buildDisconnectPacket(): Uint8Array {
  return new Uint8Array([0xe0, 0x00])
}

interface ParsedMqttProperties {
  serverKeepAlive?: number
  serverReference?: string
  userProperties: Record<string, string>
}

function parseMqttProperties(buf: Uint8Array, start: number, end: number): ParsedMqttProperties {
  let idx = start
  let serverKeepAlive: number | undefined
  let serverReference: string | undefined
  const userProperties: Record<string, string> = {}

  while (idx < end) {
    const propId = buf[idx++]
    switch (propId) {

      case 0x01: case 0x17: case 0x19: case 0x24: case 0x25: case 0x28: case 0x29: case 0x2a:
        idx += 1
        break

      case 0x13:
        if (idx + 2 <= end) {
          serverKeepAlive = (buf[idx] << 8) | buf[idx + 1]
        }
        idx += 2
        break
      case 0x21: case 0x22: case 0x23:
        idx += 2
        break

      case 0x02: case 0x11: case 0x18: case 0x27:
        idx += 4
        break

      case 0x0b: {
        const v = decodeVariableByteInt(buf, idx)
        if (!v) return { serverKeepAlive, serverReference, userProperties }
        idx = v.nextOffset
        break
      }

      case 0x1c: {
        if (idx + 2 > end) return { serverKeepAlive, serverReference, userProperties }
        const len = (buf[idx] << 8) | buf[idx + 1]
        idx += 2
        if (idx + len <= end) {
          serverReference = decodeUtf8(buf.subarray(idx, idx + len))
        }
        idx += len
        break
      }

      case 0x03: case 0x08: case 0x09: case 0x12: case 0x15: case 0x16: case 0x1a: case 0x1f:
        if (idx + 2 > end) return { serverKeepAlive, serverReference, userProperties }
        idx += 2 + ((buf[idx] << 8) | buf[idx + 1])
        break

      case 0x26: {
        if (idx + 2 > end) return { serverKeepAlive, serverReference, userProperties }
        const kLen = (buf[idx] << 8) | buf[idx + 1]
        idx += 2
        if (idx + kLen > end) return { serverKeepAlive, serverReference, userProperties }
        const key = decodeUtf8(buf.subarray(idx, idx + kLen))
        idx += kLen
        if (idx + 2 > end) return { serverKeepAlive, serverReference, userProperties }
        const vLen = (buf[idx] << 8) | buf[idx + 1]
        idx += 2
        if (idx + vLen > end) return { serverKeepAlive, serverReference, userProperties }
        const val = decodeUtf8(buf.subarray(idx, idx + vLen))
        idx += vLen
        userProperties[key] = val
        break
      }
      default:
        return { serverKeepAlive, serverReference, userProperties }
    }
  }
  return { serverKeepAlive, serverReference, userProperties }
}

export function parseMqttPackets(buffer: Uint8Array): { packets: MqttPacket[]; remaining: Uint8Array } {
  const packets: MqttPacket[] = []
  let offset = 0

  while (offset < buffer.length) {
    if (offset + 2 > buffer.length) break
    const header = buffer[offset]
    const packetType = (header >> 4) & 0x0f
    const flags = header & 0x0f

    const rem = decodeVariableByteInt(buffer, offset + 1)
    if (!rem) break

    const bodyStart = rem.nextOffset
    const packetEnd = bodyStart + rem.value
    if (packetEnd > buffer.length) break

    if (packetType === 2) {

      const sessionPresent = bodyStart < packetEnd ? (buffer[bodyStart] & 0x01) === 1 : false
      const reasonCode = bodyStart + 1 < packetEnd ? buffer[bodyStart + 1] : 0xff
      let serverKeepAlive: number | undefined
      let serverReference: string | undefined
      if (bodyStart + 2 < packetEnd) {
        const propLen = decodeVariableByteInt(buffer, bodyStart + 2)
        if (propLen) {
          const propEnd = Math.min(packetEnd, propLen.nextOffset + propLen.value)
          const parsedProps = parseMqttProperties(buffer, propLen.nextOffset, propEnd)
          serverKeepAlive = parsedProps.serverKeepAlive
          serverReference = parsedProps.serverReference
        }
      }
      packets.push({ type: "connack", sessionPresent, reasonCode, serverKeepAlive, serverReference })
    } else if (packetType === 3) {

      const qos = (flags >> 1) & 0x03
      let idx = bodyStart
      if (idx + 2 <= packetEnd) {
        const topicLen = (buffer[idx] << 8) | buffer[idx + 1]
        idx += 2
        const topic = decodeUtf8(buffer.subarray(idx, Math.min(packetEnd, idx + topicLen)))
        idx += topicLen
        let packetId: number | undefined
        if (qos > 0 && idx + 2 <= packetEnd) {
          packetId = (buffer[idx] << 8) | buffer[idx + 1]
          idx += 2
        }
        let userProperties: Record<string, string> = {}
        const propLen = decodeVariableByteInt(buffer, idx)
        if (propLen) {
          const propEnd = Math.min(packetEnd, propLen.nextOffset + propLen.value)
          userProperties = parseMqttProperties(buffer, propLen.nextOffset, propEnd).userProperties
          idx = propEnd
        }
        const payload = buffer.slice(idx, packetEnd)
        packets.push({
          type: "publish",
          topic,
          qos,
          packetId,
          userProperties,
          payload,
          payloadText: decodeUtf8(payload),
        })
      }
    } else if (packetType === 9) {

      let idx = bodyStart
      const packetId = idx + 2 <= packetEnd ? (buffer[idx] << 8) | buffer[idx + 1] : 0
      idx += 2
      const propLen = decodeVariableByteInt(buffer, idx)
      if (propLen) {
        idx = Math.min(packetEnd, propLen.nextOffset + propLen.value)
      }
      const reasonCodes: number[] = []
      while (idx < packetEnd) reasonCodes.push(buffer[idx++])
      packets.push({ type: "suback", packetId, reasonCodes })
    } else if (packetType === 13) {
      packets.push({ type: "pingresp" })
    } else if (packetType === 14) {
      const reasonCode = bodyStart < packetEnd ? buffer[bodyStart] : 0
      packets.push({ type: "disconnect", reasonCode })
    } else {
      packets.push({ type: "unknown", packetType })
    }

    offset = packetEnd
  }

  return {
    packets,
    remaining: offset < buffer.length ? buffer.slice(offset) : new Uint8Array(0),
  }
}
