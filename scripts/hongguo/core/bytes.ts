export function toHex(bytes: Uint8Array): string {
  let result = ""
  for (const byte of bytes) result += byte.toString(16).padStart(2, "0")
  return result
}

export function fromHex(hex: string): Uint8Array {
  const clean = hex.replace(/[^0-9a-fA-F]/g, "")
  const output = new Uint8Array(clean.length >> 1)
  for (let i = 0; i < output.length; i++) output[i] = parseInt(clean.substr(i * 2, 2), 16)
  return output
}

export function utf8Bytes(text: string): Uint8Array {
  const encoded = encodeURIComponent(text)
  const output: number[] = []
  for (let i = 0; i < encoded.length; i++) {
    if (encoded[i] === "%") {
      output.push(parseInt(encoded.substr(i + 1, 2), 16))
      i += 2
    } else {
      output.push(encoded.charCodeAt(i))
    }
  }
  return new Uint8Array(output)
}

export function utf8String(bytes: Uint8Array): string {
  let result = ""
  for (const byte of bytes) result += String.fromCharCode(byte)
  return result
}

export function asciiBytes(text: string): Uint8Array {
  const output = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) output[i] = text.charCodeAt(i) & 0xff
  return output
}

export function base64Decode(value: string): Uint8Array {
  const normalized = value.trim().replace(/-/g, "+").replace(/_/g, "/")
  const padded = normalized + "=".repeat((4 - (normalized.length % 4)) % 4)
  const binary = atob(padded)
  const output = new Uint8Array(binary.length)
  for (let i = 0; i < binary.length; i++) output[i] = binary.charCodeAt(i)
  return output
}

export function base64Encode(bytes: Uint8Array): string {
  let binary = ""
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

export function md5Bytes(bytes: Uint8Array): Uint8Array {
  const data = Data.fromUint8Array(bytes)
  if (!data) throw new Error("MD5 输入无法转换为 Data")
  const digest = Crypto.md5(data).toUint8Array()
  if (!digest) throw new Error("MD5 计算失败")
  return digest
}

export function popCount(value: number): number {
  let count = 0
  let remaining = value & 0xff
  while (remaining) {
    count += remaining & 1
    remaining >>>= 1
  }
  return count
}

export function concatBytes(chunks: Uint8Array[]): Uint8Array {
  const total = chunks.reduce((sum, chunk) => sum + chunk.length, 0)
  const output = new Uint8Array(total)
  let offset = 0
  for (const chunk of chunks) {
    output.set(chunk, offset)
    offset += chunk.length
  }
  return output
}

export function readUint32(bytes: Uint8Array, offset: number): number {
  return new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0)
}

export function writeUint32(bytes: Uint8Array, offset: number, value: number): void {
  new DataView(bytes.buffer, bytes.byteOffset + offset, 4).setUint32(0, value)
}

const CRC32_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let value = n
    for (let bit = 0; bit < 8; bit++) {
      value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1
    }
    table[n] = value >>> 0
  }
  return table
})()

export function crc32(bytes: Uint8Array): number {
  let crc = 0xffffffff
  for (const byte of bytes) crc = CRC32_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

const GZIP_BLOCK_SIZE = 0xffff

export function gzipEncode(data: Uint8Array): Uint8Array {
  const chunks: Uint8Array[] = [

    new Uint8Array([0x1f, 0x8b, 0x08, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00, 0x03]),
  ]

  let offset = 0
  do {
    const size = Math.min(GZIP_BLOCK_SIZE, data.length - offset)
    const isLast = offset + size >= data.length
    const block = new Uint8Array(5 + size)

    block[0] = isLast ? 0x01 : 0x00
    block[1] = size & 0xff
    block[2] = (size >>> 8) & 0xff
    block[3] = ~size & 0xff
    block[4] = (~size >>> 8) & 0xff
    block.set(data.subarray(offset, offset + size), 5)
    chunks.push(block)
    offset += size
  } while (offset < data.length)

  const tail = new Uint8Array(8)
  const view = new DataView(tail.buffer)
  view.setUint32(0, crc32(data), true)
  view.setUint32(4, data.length >>> 0, true)
  chunks.push(tail)

  return concatBytes(chunks)
}
