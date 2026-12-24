import { expandKey, encryptBlockInto } from "./crypto"

const SHA256_K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1, 0x923f82a4, 0xab1c5ed5,
  0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3, 0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174,
  0xe49b69c1, 0xefbe4786, 0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147, 0x06ca6351, 0x14292967,
  0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13, 0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85,
  0xa2bfe8a1, 0xa81a664b, 0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a, 0x5b9cca4f, 0x682e6ff3,
  0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208, 0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
])

const rotr32 = (value: number, bits: number): number =>
  ((value >>> bits) | (value << (32 - bits))) >>> 0

export function sha256(data: Uint8Array): Uint8Array {
  const state = new Uint32Array([
    0x6a09e667, 0xbb67ae85, 0x3c6ef372, 0xa54ff53a, 0x510e527f, 0x9b05688c, 0x1f83d9ab, 0x5be0cd19,
  ])

  const bitLength = data.length * 8
  const paddedLength = ((data.length + 9 + 63) >> 6) << 6
  const buffer = new Uint8Array(paddedLength)
  buffer.set(data)
  buffer[data.length] = 0x80

  const view = new DataView(buffer.buffer)
  view.setUint32(paddedLength - 8, Math.floor(bitLength / 0x100000000))
  view.setUint32(paddedLength - 4, bitLength >>> 0)

  const w = new Uint32Array(64)

  for (let offset = 0; offset < paddedLength; offset += 64) {
    for (let i = 0; i < 16; i++) w[i] = view.getUint32(offset + i * 4)

    for (let i = 16; i < 64; i++) {
      const s0 = rotr32(w[i - 15], 7) ^ rotr32(w[i - 15], 18) ^ (w[i - 15] >>> 3)
      const s1 = rotr32(w[i - 2], 17) ^ rotr32(w[i - 2], 19) ^ (w[i - 2] >>> 10)
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) >>> 0
    }

    let a = state[0]
    let b = state[1]
    let c = state[2]
    let d = state[3]
    let e = state[4]
    let f = state[5]
    let g = state[6]
    let h = state[7]

    for (let i = 0; i < 64; i++) {
      const s1 = rotr32(e, 6) ^ rotr32(e, 11) ^ rotr32(e, 25)
      const ch = (e & f) ^ (~e & g)
      const temp1 = (h + s1 + ch + SHA256_K[i] + w[i]) >>> 0
      const s0 = rotr32(a, 2) ^ rotr32(a, 13) ^ rotr32(a, 22)
      const maj = (a & b) ^ (a & c) ^ (b & c)
      const temp2 = (s0 + maj) >>> 0

      h = g
      g = f
      f = e
      e = (d + temp1) >>> 0
      d = c
      c = b
      b = a
      a = (temp1 + temp2) >>> 0
    }

    state[0] = (state[0] + a) >>> 0
    state[1] = (state[1] + b) >>> 0
    state[2] = (state[2] + c) >>> 0
    state[3] = (state[3] + d) >>> 0
    state[4] = (state[4] + e) >>> 0
    state[5] = (state[5] + f) >>> 0
    state[6] = (state[6] + g) >>> 0
    state[7] = (state[7] + h) >>> 0
  }

  const digest = new Uint8Array(32)
  const out = new DataView(digest.buffer)
  for (let i = 0; i < 8; i++) out.setUint32(i * 4, state[i])
  return digest
}

export function hmacSha256(key: Uint8Array, data: Uint8Array): Uint8Array {
  const blockSize = 64
  const paddedKey = new Uint8Array(blockSize)
  paddedKey.set(key.length > blockSize ? sha256(key) : key)

  const inner = new Uint8Array(blockSize + data.length)
  const outer = new Uint8Array(blockSize + 32)
  for (let i = 0; i < blockSize; i++) {
    inner[i] = paddedKey[i] ^ 0x36
    outer[i] = paddedKey[i] ^ 0x5c
  }
  inner.set(data, blockSize)
  outer.set(sha256(inner), blockSize)
  return sha256(outer)
}

export function hkdfExtract(salt: Uint8Array, inputKey: Uint8Array): Uint8Array {
  return hmacSha256(salt, inputKey)
}

export function hkdfExpand(prk: Uint8Array, info: Uint8Array, length: number): Uint8Array {
  const blocks = Math.ceil(length / 32)
  const output = new Uint8Array(blocks * 32)
  let previous = new Uint8Array(0)

  for (let i = 0; i < blocks; i++) {
    const input = new Uint8Array(previous.length + info.length + 1)
    input.set(previous, 0)
    input.set(info, previous.length)
    input[input.length - 1] = i + 1
    previous = hmacSha256(prk, input)
    output.set(previous, i * 32)
  }

  return output.slice(0, length)
}

export function hkdfExpandLabel(
  secret: Uint8Array,
  label: string,
  context: Uint8Array,
  length: number
): Uint8Array {
  const labelBytes = ascii(`tls13 ${label}`)
  const info = new Uint8Array(4 + labelBytes.length + context.length)
  info[0] = (length >>> 8) & 0xff
  info[1] = length & 0xff
  info[2] = labelBytes.length
  info.set(labelBytes, 3)
  info[3 + labelBytes.length] = context.length
  info.set(context, 4 + labelBytes.length)
  return hkdfExpand(secret, info, length)
}

const ascii = (text: string): Uint8Array => {
  const bytes = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) bytes[i] = text.charCodeAt(i) & 0xff
  return bytes
}

function ghashMultiply(x: Uint32Array, y: Uint32Array): Uint32Array {
  const z = new Uint32Array(4)
  const v = new Uint32Array(y)

  for (let i = 0; i < 128; i++) {
    const bit = (x[i >> 5] >>> (31 - (i & 31))) & 1
    if (bit) {
      z[0] ^= v[0]
      z[1] ^= v[1]
      z[2] ^= v[2]
      z[3] ^= v[3]
    }

    const lsb = v[3] & 1
    v[3] = (v[3] >>> 1) | ((v[2] & 1) << 31)
    v[2] = (v[2] >>> 1) | ((v[1] & 1) << 31)
    v[1] = (v[1] >>> 1) | ((v[0] & 1) << 31)
    v[0] = v[0] >>> 1
    if (lsb) v[0] ^= 0xe1000000
  }

  return z
}

function ghash(h: Uint32Array, aad: Uint8Array, ciphertext: Uint8Array): Uint8Array {
  const y = new Uint32Array(4)
  const block = new Uint8Array(16)
  const view = new DataView(block.buffer)

  const absorb = (data: Uint8Array) => {
    for (let offset = 0; offset < data.length; offset += 16) {
      block.fill(0)
      block.set(data.subarray(offset, Math.min(offset + 16, data.length)))
      y[0] ^= view.getUint32(0)
      y[1] ^= view.getUint32(4)
      y[2] ^= view.getUint32(8)
      y[3] ^= view.getUint32(12)
      const product = ghashMultiply(y, h)
      y.set(product)
    }
  }

  absorb(aad)
  absorb(ciphertext)

  block.fill(0)
  view.setUint32(0, Math.floor((aad.length * 8) / 0x100000000))
  view.setUint32(4, (aad.length * 8) >>> 0)
  view.setUint32(8, Math.floor((ciphertext.length * 8) / 0x100000000))
  view.setUint32(12, (ciphertext.length * 8) >>> 0)
  y[0] ^= view.getUint32(0)
  y[1] ^= view.getUint32(4)
  y[2] ^= view.getUint32(8)
  y[3] ^= view.getUint32(12)
  const final = ghashMultiply(y, h)

  const out = new Uint8Array(16)
  const outView = new DataView(out.buffer)
  for (let i = 0; i < 4; i++) outView.setUint32(i * 4, final[i])
  return out
}

const inc32 = (counter: Uint8Array): void => {
  for (let i = counter.length - 1; i >= 0; i--) {
    counter[i] = (counter[i] + 1) & 0xff
    if (counter[i] !== 0) return
  }
}

function gcmCtr(key: Uint8Array, counter: Uint8Array, input: Uint8Array): Uint8Array {
  const roundKeys = expandKey(key)
  const output = new Uint8Array(input.length)
  const stream = new Uint8Array(16)
  const next = new Uint8Array(counter)
  inc32(next)

  for (let offset = 0; offset < input.length; offset += 16) {
    encryptBlockInto(next, 0, stream, 0, roundKeys)
    const limit = Math.min(16, input.length - offset)
    for (let i = 0; i < limit; i++) output[offset + i] = input[offset + i] ^ stream[i]
    inc32(next)
  }

  return output
}

export interface GcmResult {
  ciphertext: Uint8Array
  tag: Uint8Array
}

export function aesGcmEncrypt(
  key: Uint8Array,
  iv: Uint8Array,
  aad: Uint8Array,
  plaintext: Uint8Array
): GcmResult {
  const roundKeys = expandKey(key)
  const hBlock = new Uint8Array(16)
  encryptBlockInto(new Uint8Array(16), 0, hBlock, 0, roundKeys)
  const h = new Uint32Array(4)
  const hView = new DataView(hBlock.buffer)
  for (let i = 0; i < 4; i++) h[i] = hView.getUint32(i * 4)

  const counter = new Uint8Array(16)
  counter.set(iv.subarray(0, 12))
  counter[15] = 1

  const ciphertext = gcmCtr(key, counter, plaintext)
  const s = ghash(h, aad, ciphertext)

  const eJ0 = new Uint8Array(16)
  encryptBlockInto(counter, 0, eJ0, 0, roundKeys)
  const tag = new Uint8Array(16)
  for (let i = 0; i < 16; i++) tag[i] = eJ0[i] ^ s[i]

  return { ciphertext, tag }
}

export function aesGcmDecrypt(
  key: Uint8Array,
  iv: Uint8Array,
  aad: Uint8Array,
  ciphertext: Uint8Array,
  tag: Uint8Array
): Uint8Array | null {
  const roundKeys = expandKey(key)
  const hBlock = new Uint8Array(16)
  encryptBlockInto(new Uint8Array(16), 0, hBlock, 0, roundKeys)
  const h = new Uint32Array(4)
  const hView = new DataView(hBlock.buffer)
  for (let i = 0; i < 4; i++) h[i] = hView.getUint32(i * 4)

  const counter = new Uint8Array(16)
  counter.set(iv.subarray(0, 12))
  counter[15] = 1

  const s = ghash(h, aad, ciphertext)
  const eJ0 = new Uint8Array(16)
  encryptBlockInto(counter, 0, eJ0, 0, roundKeys)

  let diff = 0
  for (let i = 0; i < 16; i++) diff |= eJ0[i] ^ s[i] ^ tag[i]
  if (diff !== 0) return null

  return gcmCtr(key, counter, ciphertext)
}

const P25519 = (1n << 255n) - 19n

const modP = (value: bigint): bigint => {
  const result = value % P25519
  return result < 0n ? result + P25519 : result
}

function powMod(base: bigint, exponent: bigint, modulus: bigint): bigint {
  let result = 1n
  let value = base % modulus
  let power = exponent
  while (power > 0n) {
    if (power & 1n) result = (result * value) % modulus
    value = (value * value) % modulus
    power >>= 1n
  }
  return result
}

const littleEndianToBigInt = (bytes: Uint8Array): bigint => {
  let result = 0n
  for (let i = bytes.length - 1; i >= 0; i--) result = (result << 8n) | BigInt(bytes[i])
  return result
}

const bigIntToLittleEndian = (value: bigint, length: number): Uint8Array => {
  const out = new Uint8Array(length)
  let rest = value
  for (let i = 0; i < length; i++) {
    out[i] = Number(rest & 0xffn)
    rest >>= 8n
  }
  return out
}

export function x25519(scalar: Uint8Array, point: Uint8Array): Uint8Array {
  const k = new Uint8Array(scalar)
  k[0] &= 248
  k[31] &= 127
  k[31] |= 64

  const kBig = littleEndianToBigInt(k)
  const x1 = littleEndianToBigInt(point) & ((1n << 255n) - 1n)

  let x2 = 1n
  let z2 = 0n
  let x3 = x1
  let z3 = 1n
  let swap = 0n

  for (let t = 254; t >= 0; t--) {
    const bit = (kBig >> BigInt(t)) & 1n
    swap ^= bit
    if (swap === 1n) {
      let temp = x2
      x2 = x3
      x3 = temp
      temp = z2
      z2 = z3
      z3 = temp
    }
    swap = bit

    const a = modP(x2 + z2)
    const aa = modP(a * a)
    const b = modP(x2 - z2)
    const bb = modP(b * b)
    const e = modP(aa - bb)
    const c = modP(x3 + z3)
    const d = modP(x3 - z3)
    const da = modP(d * a)
    const cb = modP(c * b)
    const sum = modP(da + cb)
    const diff = modP(da - cb)

    x3 = modP(sum * sum)
    z3 = modP(x1 * modP(diff * diff))
    x2 = modP(aa * bb)
    z2 = modP(e * modP(aa + modP(121665n * e)))
  }

  if (swap === 1n) {
    x2 = x3
    z2 = z3
  }

  const result = modP(x2 * powMod(z2, P25519 - 2n, P25519))
  return bigIntToLittleEndian(result, 32)
}

export function x25519PublicKey(privateKey: Uint8Array): Uint8Array {
  const base = new Uint8Array(32)
  base[0] = 9
  return x25519(privateKey, base)
}

export function randomBytes(length: number): Uint8Array {
  const out = new Uint8Array(length)
  const cryptoObject = (globalThis as unknown as { crypto?: { getRandomValues?: (input: Uint8Array) => void } })
    .crypto
  if (cryptoObject?.getRandomValues) {
    cryptoObject.getRandomValues(out)
    return out
  }
  for (let i = 0; i < length; i++) out[i] = Math.floor(Math.random() * 256)
  return out
}
