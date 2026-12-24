import { md5Bytes, utf8Bytes, toHex } from "./bytes"

const rotateLeft8 = (value: number, bits: number): number =>
  ((value << bits) | (value >>> (8 - bits))) & 0xff

const reverse8 = (value: number): number => {
  let result = 0
  for (let i = 0; i < 8; i++) {
    if (value & (1 << i)) result |= 1 << (7 - i)
  }
  return result & 0xff
}

const GORGON_KEY = new Uint8Array([
  0x44, 0xb9, 0xb9, 0xd9, 0xa4, 0xae, 0xf9, 0xfc, 0xa4, 0x93,
  0xaa, 0x75, 0x7c, 0xa3, 0xc2, 0xc4, 0xa4, 0x96, 0x93, 0x8f,
])

const GORGON_PREFIX = new Uint8Array([0x84, 0x04, 0x40, 0x1c, 0x00, 0x00])

export interface RequestSignature {

  gorgon: string

  khronos: string

  stub: string

  reqTicket: string
}

export function signRequest(
  rawQuery: string,
  body: Uint8Array,
  timestampSeconds: number
): RequestSignature {
  const queryHash = md5Bytes(utf8Bytes(rawQuery))
  const bodyHash = md5Bytes(body)

  const payload = new Uint8Array(20)
  payload.set(queryHash.slice(0, 4), 0)
  payload.set(bodyHash.slice(0, 4), 4)
  payload.set([0, 6, 11, 28], 12)
  payload[16] = (timestampSeconds >>> 24) & 0xff
  payload[17] = (timestampSeconds >>> 16) & 0xff
  payload[18] = (timestampSeconds >>> 8) & 0xff
  payload[19] = timestampSeconds & 0xff

  for (let i = 0; i < 20; i++) payload[i] ^= GORGON_KEY[i]

  for (let i = 0; i < 20; i++) {
    const mixed = rotateLeft8(payload[i], 4) ^ payload[(i + 1) % 20]
    payload[i] = reverse8(mixed) ^ 0xff ^ 20
  }

  const signature = new Uint8Array(26)
  signature.set(GORGON_PREFIX, 0)
  signature.set(payload, 6)

  const nowMillis = Date.now()

  return {
    gorgon: toHex(signature),
    khronos: String(timestampSeconds),
    stub: toHex(bodyHash).toUpperCase(),
    reqTicket: String(nowMillis),
  }
}

export function buildRawQuery(params: Record<string, string>): string {
  return Object.keys(params)
    .sort()
    .map(key => `${encodeURIComponent(key)}=${encodeURIComponent(params[key])}`)
    .join("&")
}
