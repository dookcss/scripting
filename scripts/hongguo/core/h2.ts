import { asciiBytes, concatBytes, utf8Bytes } from "./bytes"

export const FRAME_DATA = 0x0
export const FRAME_HEADERS = 0x1
export const FRAME_PRIORITY = 0x2
export const FRAME_RST_STREAM = 0x3
export const FRAME_SETTINGS = 0x4
export const FRAME_PUSH_PROMISE = 0x5
export const FRAME_PING = 0x6
export const FRAME_GOAWAY = 0x7
export const FRAME_WINDOW_UPDATE = 0x8
export const FRAME_CONTINUATION = 0x9

export const FLAG_END_STREAM = 0x1
export const FLAG_ACK = 0x1
export const FLAG_END_HEADERS = 0x4

export const H2_PREFACE = asciiBytes("PRI * HTTP/2.0\r\n\r\nSM\r\n\r\n")

export function buildFrame(type: number, flags: number, streamId: number, payload: Uint8Array): Uint8Array {
  const header = new Uint8Array(9)
  header[0] = (payload.length >>> 16) & 0xff
  header[1] = (payload.length >>> 8) & 0xff
  header[2] = payload.length & 0xff
  header[3] = type
  header[4] = flags
  header[5] = (streamId >>> 24) & 0x7f
  header[6] = (streamId >>> 16) & 0xff
  header[7] = (streamId >>> 8) & 0xff
  header[8] = streamId & 0xff
  return concatBytes([header, payload])
}

export interface H2Frame {
  type: number
  flags: number
  streamId: number
  payload: Uint8Array
}

export function splitFrames(buffer: Uint8Array): { frames: H2Frame[]; rest: Uint8Array } {
  const frames: H2Frame[] = []
  let offset = 0

  while (offset + 9 <= buffer.length) {
    const length = (buffer[offset] << 16) | (buffer[offset + 1] << 8) | buffer[offset + 2]
    if (offset + 9 + length > buffer.length) break
    frames.push({
      type: buffer[offset + 3],
      flags: buffer[offset + 4],
      streamId:
        ((buffer[offset + 5] & 0x7f) << 24) |
        (buffer[offset + 6] << 16) |
        (buffer[offset + 7] << 8) |
        buffer[offset + 8],
      payload: buffer.subarray(offset + 9, offset + 9 + length),
    })
    offset += 9 + length
  }

  return { frames, rest: buffer.subarray(offset) }
}

export function clientSettings(): Uint8Array {

  const entries: [number, number][] = [
    [0x2, 0],
    [0x4, 0x100000],
    [0x6, 0x4000],
  ]
  const payload = new Uint8Array(entries.length * 6)
  const view = new DataView(payload.buffer)
  entries.forEach(([id, value], index) => {
    view.setUint16(index * 6, id)
    view.setUint32(index * 6 + 2, value)
  })
  return buildFrame(FRAME_SETTINGS, 0, 0, payload)
}

function encodeInteger(value: number, prefixBits: number, firstByteBase: number): Uint8Array {
  const maxPrefix = (1 << prefixBits) - 1
  if (value < maxPrefix) return new Uint8Array([firstByteBase | value])

  const bytes: number[] = [firstByteBase | maxPrefix]
  let rest = value - maxPrefix
  while (rest >= 128) {
    bytes.push((rest & 0x7f) | 0x80)
    rest = Math.floor(rest / 128)
  }
  bytes.push(rest)
  return new Uint8Array(bytes)
}

function encodeString(value: string): Uint8Array {
  const bytes = utf8Bytes(value)
  return concatBytes([encodeInteger(bytes.length, 7, 0x00), bytes])
}

export function hpackEncode(headers: [string, string][]): Uint8Array {
  const parts: Uint8Array[] = []
  for (const [name, value] of headers) {
    parts.push(new Uint8Array([0x00]))
    parts.push(encodeString(name))
    parts.push(encodeString(value))
  }
  return concatBytes(parts)
}

const STATIC_TABLE: [string, string][] = [
  [":authority", ""], [":method", "GET"], [":method", "POST"], [":path", "/"],
  [":path", "/index.html"], [":scheme", "http"], [":scheme", "https"],
  [":status", "200"], [":status", "204"], [":status", "206"], [":status", "304"],
  [":status", "400"], [":status", "404"], [":status", "500"], ["accept-charset", ""],
  ["accept-encoding", "gzip, deflate"], ["accept-language", ""], ["accept-ranges", ""],
  ["accept", ""], ["access-control-allow-origin", ""], ["age", ""], ["allow", ""],
  ["authorization", ""], ["cache-control", ""], ["content-disposition", ""],
  ["content-encoding", ""], ["content-language", ""], ["content-length", ""],
  ["content-location", ""], ["content-range", ""], ["content-type", ""], ["cookie", ""],
  ["date", ""], ["etag", ""], ["expect", ""], ["expires", ""], ["from", ""], ["host", ""],
  ["if-match", ""], ["if-modified-since", ""], ["if-none-match", ""], ["if-range", ""],
  ["if-unmodified-since", ""], ["last-modified", ""], ["link", ""], ["location", ""],
  ["max-forwards", ""], ["proxy-authenticate", ""], ["proxy-authorization", ""],
  ["range", ""], ["referer", ""], ["refresh", ""], ["retry-after", ""], ["server", ""],
  ["set-cookie", ""], ["strict-transport-security", ""], ["transfer-encoding", ""],
  ["user-agent", ""], ["vary", ""], ["via", ""], ["www-authenticate", ""],
]

export interface HeaderEntry {
  name: string
  value: string
}

export class HpackDecoder {
  private dynamic: HeaderEntry[] = []
  private dynamicSize = 0
  private maxSize = 4096

  decode(block: Uint8Array): HeaderEntry[] {
    const entries: HeaderEntry[] = []
    let offset = 0

    while (offset < block.length) {
      const first = block[offset]

      if (first & 0x80) {
        const { value, next } = decodeInteger(block, offset, 7)
        offset = next
        const entry = this.lookup(value)
        if (entry) entries.push(entry)
        continue
      }

      if ((first & 0xe0) === 0x20) {
        const { value, next } = decodeInteger(block, offset, 5)
        offset = next
        this.maxSize = value
        this.evict()
        continue
      }

      const incremental = (first & 0xc0) === 0x40
      const prefix = incremental ? 6 : 4
      let name: string

      if (first & (incremental ? 0x40 : 0x10)) {
        const result = decodeInteger(block, offset, prefix)
        offset = result.next
        const entry = this.lookup(result.value)
        name = entry?.name ?? ""
      } else {
        const result = decodeInteger(block, offset, prefix)
        offset = result.next
        const decoded = decodeString(block, offset)
        name = decoded.value
        offset = decoded.next
      }

      const valueResult = decodeString(block, offset)
      offset = valueResult.next
      const entry = { name, value: valueResult.value }
      entries.push(entry)

      if (incremental) this.insert(entry)
    }

    return entries
  }

  private lookup(index: number): HeaderEntry | null {
    if (index <= 0) return null
    if (index <= STATIC_TABLE.length) {
      const [name, value] = STATIC_TABLE[index - 1]
      return { name, value }
    }
    return this.dynamic[index - STATIC_TABLE.length - 1] ?? null
  }

  private insert(entry: HeaderEntry) {
    this.dynamic.unshift(entry)
    this.dynamicSize += entry.name.length + entry.value.length + 32
    this.evict()
  }

  private evict() {
    while (this.dynamicSize > this.maxSize && this.dynamic.length > 0) {
      const removed = this.dynamic.pop()
      if (!removed) break
      this.dynamicSize -= removed.name.length + removed.value.length + 32
    }
  }
}

function decodeInteger(
  block: Uint8Array,
  offset: number,
  prefixBits: number
): { value: number; next: number } {
  const maxPrefix = (1 << prefixBits) - 1
  let value = block[offset] & maxPrefix
  let position = offset + 1
  if (value < maxPrefix) return { value, next: position }

  let shift = 0
  while (position < block.length) {
    const byte = block[position++]
    value += (byte & 0x7f) * Math.pow(2, shift)
    shift += 7
    if ((byte & 0x80) === 0) break
  }
  return { value, next: position }
}

function decodeString(block: Uint8Array, offset: number): { value: string; next: number } {
  const huffman = (block[offset] & 0x80) !== 0
  const { value: length, next } = decodeInteger(block, offset, 7)
  const bytes = block.subarray(next, next + length)
  return {
    value: huffman ? huffmanDecode(bytes) : utf8Decode(bytes),
    next: next + length,
  }
}

function utf8Decode(bytes: Uint8Array): string {
  return new TextDecoder("utf-8").decode(bytes)
}

const HUFFMAN_CODES: [number, number][] = [
  [0x1ff8, 13], [0x7fffd8, 23], [0xfffffe2, 28], [0xfffffe3, 28], [0xfffffe4, 28],
  [0xfffffe5, 28], [0xfffffe6, 28], [0xfffffe7, 28], [0xfffffe8, 28], [0xffffea, 24],
  [0x3ffffffc, 30], [0xfffffe9, 28], [0xfffffea, 28], [0x3ffffffd, 30], [0xfffffeb, 28],
  [0xfffffec, 28], [0xfffffed, 28], [0xfffffee, 28], [0xfffffef, 28], [0xffffff0, 28],
  [0xffffff1, 28], [0xffffff2, 28], [0x3ffffffe, 30], [0xffffff3, 28], [0xffffff4, 28],
  [0xffffff5, 28], [0xffffff6, 28], [0xffffff7, 28], [0xffffff8, 28], [0xffffff9, 28],
  [0xffffffa, 28], [0xffffffb, 28], [0x14, 6], [0x3f8, 10], [0x3f9, 10], [0xffa, 12],
  [0x1ff9, 13], [0x15, 6], [0xf8, 8], [0x7fa, 11], [0x3fa, 10], [0x3fb, 10], [0xf9, 8],
  [0x7fb, 11], [0xfa, 8], [0x16, 6], [0x17, 6], [0x18, 6], [0x0, 5], [0x1, 5], [0x2, 5],
  [0x19, 6], [0x1a, 6], [0x1b, 6], [0x1c, 6], [0x1d, 6], [0x1e, 6], [0x1f, 6], [0x5c, 7],
  [0xfb, 8], [0x7ffc, 15], [0x20, 6], [0xffb, 12], [0x3fc, 10], [0x1ffa, 13], [0x21, 6],
  [0x5d, 7], [0x5e, 7], [0x5f, 7], [0x60, 7], [0x61, 7], [0x62, 7], [0x63, 7], [0x64, 7],
  [0x65, 7], [0x66, 7], [0x67, 7], [0x68, 7], [0x69, 7], [0x6a, 7], [0x6b, 7], [0x6c, 7],
  [0x6d, 7], [0x6e, 7], [0x6f, 7], [0x70, 7], [0x71, 7], [0x72, 7], [0xfc, 8], [0x73, 7],
  [0xfd, 8], [0x1ffb, 13], [0x7fff0, 19], [0x1ffc, 13], [0x3ffc, 14], [0x22, 6], [0x7ffd, 15],
  [0x3, 5], [0x23, 6], [0x4, 5], [0x24, 6], [0x5, 5], [0x25, 6], [0x26, 6], [0x27, 6],
  [0x6, 5], [0x74, 7], [0x75, 7], [0x28, 6], [0x29, 6], [0x2a, 6], [0x7, 5], [0x2b, 6],
  [0x76, 7], [0x2c, 6], [0x8, 5], [0x9, 5], [0x2d, 6], [0x77, 7], [0x78, 7], [0x79, 7],
  [0x7a, 7], [0x7b, 7], [0x7ffe, 15], [0x7fc, 11], [0x3ffd, 14], [0x1ffd, 13], [0xffffffc, 28],
  [0xfffe6, 20], [0x3fffd2, 22], [0xfffe7, 20], [0xfffe8, 20], [0x3fffd3, 22], [0x3fffd4, 22],
  [0x3fffd5, 22], [0x7fffd9, 23], [0x3fffd6, 22], [0x7fffda, 23], [0x7fffdb, 23], [0x7fffdc, 23],
  [0x7fffdd, 23], [0x7fffde, 23], [0xffffeb, 24], [0x7fffdf, 23], [0xffffec, 24], [0xffffed, 24],
  [0x3fffd7, 22], [0x7fffe0, 23], [0xffffee, 24], [0x7fffe1, 23], [0x7fffe2, 23], [0x7fffe3, 23],
  [0x7fffe4, 23], [0x1fffdc, 21], [0x3fffd8, 22], [0x7fffe5, 23], [0x3fffd9, 22], [0x7fffe6, 23],
  [0x7fffe7, 23], [0xffffef, 24], [0x3fffda, 22], [0x1fffdd, 21], [0xfffe9, 20], [0x3fffdb, 22],
  [0x3fffdc, 22], [0x7fffe8, 23], [0x7fffe9, 23], [0x1fffde, 21], [0x7fffea, 23], [0x3fffdd, 22],
  [0x3fffde, 22], [0xfffff0, 24], [0x1fffdf, 21], [0x3fffdf, 22], [0x7fffeb, 23], [0x7fffec, 23],
  [0x1fffe0, 21], [0x1fffe1, 21], [0x3fffe0, 22], [0x1fffe2, 21], [0x7fffed, 23], [0x3fffe1, 22],
  [0x7fffee, 23], [0x7fffef, 23], [0xfffea, 20], [0x3fffe2, 22], [0x3fffe3, 22], [0x3fffe4, 22],
  [0x7ffff0, 23], [0x3fffe5, 22], [0x3fffe6, 22], [0x7ffff1, 23], [0x3ffffe0, 26], [0x3ffffe1, 26],
  [0xfffeb, 20], [0x7fff1, 19], [0x3fffe7, 22], [0x7ffff2, 23], [0x3fffe8, 22], [0x1ffffec, 25],
  [0x3ffffe2, 26], [0x3ffffe3, 26], [0x3ffffe4, 26], [0x7ffffde, 27], [0x7ffffdf, 27], [0x3ffffe5, 26],
  [0xfffff1, 24], [0x1ffffed, 25], [0x7fff2, 19], [0x1fffe3, 21], [0x3ffffe6, 26], [0x7ffffe0, 27],
  [0x7ffffe1, 27], [0x3ffffe7, 26], [0x7ffffe2, 27], [0xfffff2, 24], [0x1fffe4, 21], [0x1fffe5, 21],
  [0x3ffffe8, 26], [0x3ffffe9, 26], [0xffffffd, 28], [0x7ffffe3, 27], [0x7ffffe4, 27], [0x7ffffe5, 27],
  [0xfffec, 20], [0xfffff3, 24], [0xfffed, 20], [0x1fffe6, 21], [0x3fffe9, 22], [0x1fffe7, 21],
  [0x1fffe8, 21], [0x7ffff3, 23], [0x3fffea, 22], [0x3fffeb, 22], [0x1ffffee, 25], [0x1ffffef, 25],
  [0xfffff4, 24], [0xfffff5, 24], [0x3ffffea, 26], [0x7ffff4, 23], [0x3ffffeb, 26], [0x7ffffe6, 27],
  [0x3ffffec, 26], [0x3ffffed, 26], [0x7ffffe7, 27], [0x7ffffe8, 27], [0x7ffffe9, 27], [0x7ffffea, 27],
  [0x7ffffeb, 27], [0xffffffe, 28], [0x7ffffec, 27], [0x7ffffed, 27], [0x7ffffee, 27], [0x7ffffef, 27],
  [0x7fffff0, 27], [0x3ffffee, 26], [0x3fffffff, 30],
]

const HUFFMAN_LOOKUP = (() => {
  const map = new Map<string, number>()
  HUFFMAN_CODES.forEach(([code, bits], symbol) => map.set(`${bits}:${code}`, symbol))
  return map
})()

export function huffmanDecode(bytes: Uint8Array): string {
  const output: number[] = []
  let code = 0
  let bits = 0

  for (let i = 0; i < bytes.length; i++) {
    for (let bit = 7; bit >= 0; bit--) {
      code = (code << 1) | ((bytes[i] >> bit) & 1)
      bits++
      const symbol = HUFFMAN_LOOKUP.get(`${bits}:${code}`)
      if (symbol !== undefined) {
        if (symbol === 256) return String.fromCharCode(...output)
        output.push(symbol)
        code = 0
        bits = 0
      }
    }
  }

  return String.fromCharCode(...output)
}
