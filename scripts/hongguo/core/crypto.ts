const SBOX = (() => {
  const box = new Uint8Array(256)
  let p = 1
  let q = 1
  do {
    p = (p ^ ((p << 1) & 0xff) ^ (p & 0x80 ? 0x1b : 0)) & 0xff
    q ^= q << 1
    q ^= q << 2
    q ^= q << 4
    q &= 0xff
    if (q & 0x80) q ^= 0x09
    const x = q ^ ((q << 1) | (q >>> 7)) ^ ((q << 2) | (q >>> 6)) ^ ((q << 3) | (q >>> 5)) ^ ((q << 4) | (q >>> 4))
    box[p] = (x ^ 0x63) & 0xff
  } while (p !== 1)
  box[0] = 0x63
  return box
})()

const INV_SBOX = (() => {
  const box = new Uint8Array(256)
  for (let i = 0; i < 256; i++) box[SBOX[i]] = i
  return box
})()

const xtime = (a: number): number => ((a << 1) ^ (a & 0x80 ? 0x1b : 0)) & 0xff

function gfMul(a: number, b: number): number {
  let result = 0
  let value = a & 0xff
  let factor = b
  while (factor) {
    if (factor & 1) result ^= value
    value = xtime(value)
    factor >>= 1
  }
  return result & 0xff
}

const TE0 = new Uint32Array(256)
const TE1 = new Uint32Array(256)
const TE2 = new Uint32Array(256)
const TE3 = new Uint32Array(256)
;(() => {
  for (let i = 0; i < 256; i++) {
    const s = SBOX[i]
    const s2 = xtime(s)
    const s3 = s2 ^ s
    TE0[i] = ((s2 << 24) | (s << 16) | (s << 8) | s3) >>> 0
    TE1[i] = ((s3 << 24) | (s2 << 16) | (s << 8) | s) >>> 0
    TE2[i] = ((s << 24) | (s3 << 16) | (s2 << 8) | s) >>> 0
    TE3[i] = ((s << 24) | (s << 16) | (s3 << 8) | s2) >>> 0
  }
})()

const ROUND_KEY_BYTES = 176

export function expandKey(key: Uint8Array): Uint8Array {
  const expanded = new Uint8Array(ROUND_KEY_BYTES)
  expanded.set(key.slice(0, 16), 0)

  const rcon = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36]
  let generated = 16
  let rconIndex = 0

  while (generated < ROUND_KEY_BYTES) {
    let t0 = expanded[generated - 4]
    let t1 = expanded[generated - 3]
    let t2 = expanded[generated - 2]
    let t3 = expanded[generated - 1]

    if (generated % 16 === 0) {

      const rotated = t0
      t0 = SBOX[t1] ^ rcon[rconIndex++]
      t1 = SBOX[t2]
      t2 = SBOX[t3]
      t3 = SBOX[rotated]
    }

    const base = generated - 16
    expanded[generated] = expanded[base] ^ t0
    expanded[generated + 1] = expanded[base + 1] ^ t1
    expanded[generated + 2] = expanded[base + 2] ^ t2
    expanded[generated + 3] = expanded[base + 3] ^ t3
    generated += 4
  }

  return expanded
}

export function expandKeyWords(key: Uint8Array): Uint32Array {
  const words = new Uint32Array(44)
  for (let i = 0; i < 4; i++) {
    words[i] =
      ((key[i * 4] << 24) | (key[i * 4 + 1] << 16) | (key[i * 4 + 2] << 8) | key[i * 4 + 3]) >>> 0
  }

  const rcon = [0x01, 0x02, 0x04, 0x08, 0x10, 0x20, 0x40, 0x80, 0x1b, 0x36]
  for (let i = 4; i < 44; i++) {
    let temp = words[i - 1]
    if (i % 4 === 0) {

      temp =
        ((SBOX[(temp >>> 16) & 0xff] << 24) |
          (SBOX[(temp >>> 8) & 0xff] << 16) |
          (SBOX[temp & 0xff] << 8) |
          SBOX[temp >>> 24]) ^
        (rcon[(i >> 2) - 1] << 24)
    }
    words[i] = (words[i - 4] ^ temp) >>> 0
  }

  return words
}

const BLOCK_BUFFER = new Uint8Array(16)

export function encryptBlockInto(input: Uint8Array, inputOffset: number, out: Uint8Array, outOffset: number, roundKeys: Uint8Array): void {
  const view = new DataView(input.buffer, input.byteOffset + inputOffset, 16)
  let s0 = view.getUint32(0) ^ ((roundKeys[0] << 24) | (roundKeys[1] << 16) | (roundKeys[2] << 8) | roundKeys[3])
  let s1 = view.getUint32(4) ^ ((roundKeys[4] << 24) | (roundKeys[5] << 16) | (roundKeys[6] << 8) | roundKeys[7])
  let s2 = view.getUint32(8) ^ ((roundKeys[8] << 24) | (roundKeys[9] << 16) | (roundKeys[10] << 8) | roundKeys[11])
  let s3 = view.getUint32(12) ^ ((roundKeys[12] << 24) | (roundKeys[13] << 16) | (roundKeys[14] << 8) | roundKeys[15])

  for (let round = 1; round < 10; round++) {
    const k = round * 16
    const t0 = TE0[s0 >>> 24] ^ TE1[(s1 >>> 16) & 0xff] ^ TE2[(s2 >>> 8) & 0xff] ^ TE3[s3 & 0xff] ^ ((roundKeys[k] << 24) | (roundKeys[k + 1] << 16) | (roundKeys[k + 2] << 8) | roundKeys[k + 3])
    const t1 = TE0[s1 >>> 24] ^ TE1[(s2 >>> 16) & 0xff] ^ TE2[(s3 >>> 8) & 0xff] ^ TE3[s0 & 0xff] ^ ((roundKeys[k + 4] << 24) | (roundKeys[k + 5] << 16) | (roundKeys[k + 6] << 8) | roundKeys[k + 7])
    const t2 = TE0[s2 >>> 24] ^ TE1[(s3 >>> 16) & 0xff] ^ TE2[(s0 >>> 8) & 0xff] ^ TE3[s1 & 0xff] ^ ((roundKeys[k + 8] << 24) | (roundKeys[k + 9] << 16) | (roundKeys[k + 10] << 8) | roundKeys[k + 11])
    const t3 = TE0[s3 >>> 24] ^ TE1[(s0 >>> 16) & 0xff] ^ TE2[(s1 >>> 8) & 0xff] ^ TE3[s2 & 0xff] ^ ((roundKeys[k + 12] << 24) | (roundKeys[k + 13] << 16) | (roundKeys[k + 14] << 8) | roundKeys[k + 15])
    s0 = t0 >>> 0; s1 = t1 >>> 0; s2 = t2 >>> 0; s3 = t3 >>> 0
  }

  const k = 160
  const r0 = (SBOX[s0 >>> 24] << 24) | (SBOX[(s1 >>> 16) & 0xff] << 16) | (SBOX[(s2 >>> 8) & 0xff] << 8) | SBOX[s3 & 0xff]
  const r1 = (SBOX[s1 >>> 24] << 24) | (SBOX[(s2 >>> 16) & 0xff] << 16) | (SBOX[(s3 >>> 8) & 0xff] << 8) | SBOX[s0 & 0xff]
  const r2 = (SBOX[s2 >>> 24] << 24) | (SBOX[(s3 >>> 16) & 0xff] << 16) | (SBOX[(s0 >>> 8) & 0xff] << 8) | SBOX[s1 & 0xff]
  const r3 = (SBOX[s3 >>> 24] << 24) | (SBOX[(s0 >>> 16) & 0xff] << 16) | (SBOX[(s1 >>> 8) & 0xff] << 8) | SBOX[s2 & 0xff]

  const outView = new DataView(out.buffer, out.byteOffset + outOffset, 16)
  outView.setUint32(0, (r0 ^ ((roundKeys[k] << 24) | (roundKeys[k + 1] << 16) | (roundKeys[k + 2] << 8) | roundKeys[k + 3])) >>> 0)
  outView.setUint32(4, (r1 ^ ((roundKeys[k + 4] << 24) | (roundKeys[k + 5] << 16) | (roundKeys[k + 6] << 8) | roundKeys[k + 7])) >>> 0)
  outView.setUint32(8, (r2 ^ ((roundKeys[k + 8] << 24) | (roundKeys[k + 9] << 16) | (roundKeys[k + 10] << 8) | roundKeys[k + 11])) >>> 0)
  outView.setUint32(12, (r3 ^ ((roundKeys[k + 12] << 24) | (roundKeys[k + 13] << 16) | (roundKeys[k + 14] << 8) | roundKeys[k + 15])) >>> 0)
}

const DECRYPT_STATE = new Uint8Array(16)
const DECRYPT_SCRATCH = new Uint8Array(16)

export function decryptBlockInto(input: Uint8Array, inputOffset: number, out: Uint8Array, outOffset: number, roundKeys: Uint8Array): void {
  const state = DECRYPT_STATE

  for (let i = 0; i < 16; i++) state[i] = input[inputOffset + i] ^ roundKeys[160 + i]

  for (let round = 9; round >= 0; round--) {

    for (let c = 0; c < 4; c++) {
      for (let r = 0; r < 4; r++) {
        DECRYPT_SCRATCH[c * 4 + r] = state[((((c - r) % 4) + 4) % 4) * 4 + r]
      }
    }
    for (let i = 0; i < 16; i++) state[i] = DECRYPT_SCRATCH[i]

    for (let i = 0; i < 16; i++) state[i] = INV_SBOX[state[i]]

    const k = round * 16
    for (let i = 0; i < 16; i++) state[i] ^= roundKeys[k + i]

    if (round > 0) {

      for (let c = 0; c < 4; c++) {
        const b0 = state[c * 4]
        const b1 = state[c * 4 + 1]
        const b2 = state[c * 4 + 2]
        const b3 = state[c * 4 + 3]
        state[c * 4] = gfMul(b0, 14) ^ gfMul(b1, 11) ^ gfMul(b2, 13) ^ gfMul(b3, 9)
        state[c * 4 + 1] = gfMul(b0, 9) ^ gfMul(b1, 14) ^ gfMul(b2, 11) ^ gfMul(b3, 13)
        state[c * 4 + 2] = gfMul(b0, 13) ^ gfMul(b1, 9) ^ gfMul(b2, 14) ^ gfMul(b3, 11)
        state[c * 4 + 3] = gfMul(b0, 11) ^ gfMul(b1, 13) ^ gfMul(b2, 9) ^ gfMul(b3, 14)
      }
    }
  }

  for (let i = 0; i < 16; i++) out[outOffset + i] = state[i]
}

export function encryptBlock(block: Uint8Array, roundKeys: Uint8Array): Uint8Array {
  const out = new Uint8Array(16)
  encryptBlockInto(block, 0, out, 0, roundKeys)
  return out
}

export function decryptBlock(block: Uint8Array, roundKeys: Uint8Array): Uint8Array {
  const out = new Uint8Array(16)
  decryptBlockInto(block, 0, out, 0, roundKeys)
  return out
}

const KEYSTREAM_WORDS = new Uint32Array(4)

function computeKeystream(
  c0: number,
  c1: number,
  c2: number,
  c3: number,
  roundKeys: Uint32Array,
  out: Uint32Array
): void {
  let s0 = c0 ^ roundKeys[0]
  let s1 = c1 ^ roundKeys[1]
  let s2 = c2 ^ roundKeys[2]
  let s3 = c3 ^ roundKeys[3]

  for (let round = 1; round < 10; round++) {
    const k = round * 4
    const t0 = TE0[s0 >>> 24] ^ TE1[(s1 >>> 16) & 0xff] ^ TE2[(s2 >>> 8) & 0xff] ^ TE3[s3 & 0xff] ^ roundKeys[k]
    const t1 = TE0[s1 >>> 24] ^ TE1[(s2 >>> 16) & 0xff] ^ TE2[(s3 >>> 8) & 0xff] ^ TE3[s0 & 0xff] ^ roundKeys[k + 1]
    const t2 = TE0[s2 >>> 24] ^ TE1[(s3 >>> 16) & 0xff] ^ TE2[(s0 >>> 8) & 0xff] ^ TE3[s1 & 0xff] ^ roundKeys[k + 2]
    const t3 = TE0[s3 >>> 24] ^ TE1[(s0 >>> 16) & 0xff] ^ TE2[(s1 >>> 8) & 0xff] ^ TE3[s2 & 0xff] ^ roundKeys[k + 3]
    s0 = t0 >>> 0
    s1 = t1 >>> 0
    s2 = t2 >>> 0
    s3 = t3 >>> 0
  }

  out[0] = ((SBOX[s0 >>> 24] << 24) | (SBOX[(s1 >>> 16) & 0xff] << 16) | (SBOX[(s2 >>> 8) & 0xff] << 8) | SBOX[s3 & 0xff]) ^ roundKeys[40]
  out[1] = ((SBOX[s1 >>> 24] << 24) | (SBOX[(s2 >>> 16) & 0xff] << 16) | (SBOX[(s3 >>> 8) & 0xff] << 8) | SBOX[s0 & 0xff]) ^ roundKeys[41]
  out[2] = ((SBOX[s2 >>> 24] << 24) | (SBOX[(s3 >>> 16) & 0xff] << 16) | (SBOX[(s0 >>> 8) & 0xff] << 8) | SBOX[s1 & 0xff]) ^ roundKeys[42]
  out[3] = ((SBOX[s3 >>> 24] << 24) | (SBOX[(s0 >>> 16) & 0xff] << 16) | (SBOX[(s1 >>> 8) & 0xff] << 8) | SBOX[s2 & 0xff]) ^ roundKeys[43]
}

export function aesCtrDecryptInPlace(
  data: Uint8Array,
  offset: number,
  length: number,
  roundKeys: Uint32Array,
  iv: Uint8Array
): void {

  let c0 = ((iv[0] << 24) | (iv[1] << 16) | (iv[2] << 8) | iv[3]) >>> 0
  let c1 = ((iv[4] << 24) | (iv[5] << 16) | (iv[6] << 8) | iv[7]) >>> 0
  let c2 = iv.length >= 16 ? (((iv[8] << 24) | (iv[9] << 16) | (iv[10] << 8) | iv[11]) >>> 0) : 0
  let c3 = iv.length >= 16 ? (((iv[12] << 24) | (iv[13] << 16) | (iv[14] << 8) | iv[15]) >>> 0) : 0

  const ks = KEYSTREAM_WORDS
  const view = new DataView(data.buffer, data.byteOffset)
  const end = offset + length
  const blockEnd = end - ((end - offset) % 16)
  let position = offset

  const t0Table = TE0
  const t1Table = TE1
  const t2Table = TE2
  const t3Table = TE3
  const sbox = SBOX

  while (position < blockEnd) {
    let s0 = c0 ^ roundKeys[0]
    let s1 = c1 ^ roundKeys[1]
    let s2 = c2 ^ roundKeys[2]
    let s3 = c3 ^ roundKeys[3]

    for (let round = 1; round < 10; round++) {
      const k = round * 4
      const t0 = t0Table[s0 >>> 24] ^ t1Table[(s1 >>> 16) & 0xff] ^ t2Table[(s2 >>> 8) & 0xff] ^ t3Table[s3 & 0xff] ^ roundKeys[k]
      const t1 = t0Table[s1 >>> 24] ^ t1Table[(s2 >>> 16) & 0xff] ^ t2Table[(s3 >>> 8) & 0xff] ^ t3Table[s0 & 0xff] ^ roundKeys[k + 1]
      const t2 = t0Table[s2 >>> 24] ^ t1Table[(s3 >>> 16) & 0xff] ^ t2Table[(s0 >>> 8) & 0xff] ^ t3Table[s1 & 0xff] ^ roundKeys[k + 2]
      const t3 = t0Table[s3 >>> 24] ^ t1Table[(s0 >>> 16) & 0xff] ^ t2Table[(s1 >>> 8) & 0xff] ^ t3Table[s2 & 0xff] ^ roundKeys[k + 3]
      s0 = t0 >>> 0
      s1 = t1 >>> 0
      s2 = t2 >>> 0
      s3 = t3 >>> 0
    }

    const k0 = ((sbox[s0 >>> 24] << 24) | (sbox[(s1 >>> 16) & 0xff] << 16) | (sbox[(s2 >>> 8) & 0xff] << 8) | sbox[s3 & 0xff]) ^ roundKeys[40]
    const k1 = ((sbox[s1 >>> 24] << 24) | (sbox[(s2 >>> 16) & 0xff] << 16) | (sbox[(s3 >>> 8) & 0xff] << 8) | sbox[s0 & 0xff]) ^ roundKeys[41]
    const k2 = ((sbox[s2 >>> 24] << 24) | (sbox[(s3 >>> 16) & 0xff] << 16) | (sbox[(s0 >>> 8) & 0xff] << 8) | sbox[s1 & 0xff]) ^ roundKeys[42]
    const k3 = ((sbox[s3 >>> 24] << 24) | (sbox[(s0 >>> 16) & 0xff] << 16) | (sbox[(s1 >>> 8) & 0xff] << 8) | sbox[s2 & 0xff]) ^ roundKeys[43]

    view.setUint32(position, (view.getUint32(position) ^ k0) >>> 0)
    view.setUint32(position + 4, (view.getUint32(position + 4) ^ k1) >>> 0)
    view.setUint32(position + 8, (view.getUint32(position + 8) ^ k2) >>> 0)
    view.setUint32(position + 12, (view.getUint32(position + 12) ^ k3) >>> 0)

    c3 = (c3 + 1) >>> 0
    if (c3 === 0) {
      c2 = (c2 + 1) >>> 0
      if (c2 === 0) {
        c1 = (c1 + 1) >>> 0
        if (c1 === 0) c0 = (c0 + 1) >>> 0
      }
    }

    position += 16
  }

  if (position < end) {
    computeKeystream(c0, c1, c2, c3, roundKeys, ks)
    for (let i = 0; position + i < end; i++) {
      data[position + i] ^= (ks[i >> 2] >>> (24 - (i & 3) * 8)) & 0xff
    }
  }
}

export function aesCtrDecrypt(data: Uint8Array, roundKeys: Uint32Array, iv: Uint8Array): Uint8Array {
  const output = data.slice()
  aesCtrDecryptInPlace(output, 0, output.length, roundKeys, iv)
  return output
}

export function pkcs7Unpad(data: Uint8Array): Uint8Array {
  if (data.length === 0) return data
  const pad = data[data.length - 1]
  if (pad < 1 || pad > 16 || pad > data.length) return data
  for (let i = data.length - pad; i < data.length; i++) {
    if (data[i] !== pad) return data
  }
  return data.slice(0, data.length - pad)
}

export function aesCbcDecrypt(data: Uint8Array, key: Uint8Array, iv: Uint8Array): Uint8Array {
  const roundKeys = expandKey(key)
  const output = new Uint8Array(data.length)
  let previous = iv

  for (let offset = 0; offset < data.length; offset += 16) {
    for (let i = 0; i < 16; i++) output[offset + i] = data[offset + i]
    decryptBlockInto(output, offset, output, offset, roundKeys)
    for (let i = 0; i < 16; i++) output[offset + i] ^= previous[i]
    previous = data.subarray(offset, offset + 16)
  }

  return output
}

export function selftest(): string[] {
  const failures: string[] = []

  const hex = (s: string) => {
    const out = new Uint8Array(s.length / 2)
    for (let i = 0; i < out.length; i++) out[i] = parseInt(s.substr(i * 2, 2), 16)
    return out
  }
  const toHex = (b: Uint8Array) => Array.from(b).map(x => x.toString(16).padStart(2, "0")).join("")

  const key = hex("2b7e151628aed2a6abf7158809cf4f3c")
  const roundKeys = expandKey(key)
  const plain = hex("6bc1bee22e409f96e93d7e117393172a")

  const cipher = encryptBlock(plain, roundKeys)
  const expectedCipher = "3ad77bb40d7a3660a89ecaf32466ef97"
  if (toHex(cipher) !== expectedCipher) {
    failures.push(`ECB 加密：得到 ${toHex(cipher)}，期望 ${expectedCipher}`)
  }

  const restored = decryptBlock(cipher, roundKeys)
  if (toHex(restored) !== toHex(plain)) {
    failures.push(`ECB 解密：得到 ${toHex(restored)}，期望 ${toHex(plain)}`)
  }

  const ctrCipher = hex("874d6191b620e3261bef6864990db6ce")
  const ctrPlain = aesCtrDecrypt(ctrCipher, expandKeyWords(key), hex("f0f1f2f3f4f5f6f7f8f9fafbfcfdfeff"))
  if (toHex(ctrPlain) !== "6bc1bee22e409f96e93d7e117393172a") {
    failures.push(`CTR 解密：得到 ${toHex(ctrPlain)}`)
  }

  const cbcCipher = hex("7649abac8119b246cee98e9b12e9197d")
  const cbcPlain = aesCbcDecrypt(cbcCipher, key, hex("000102030405060708090a0b0c0d0e0f"))
  if (toHex(cbcPlain) !== "6bc1bee22e409f96e93d7e117393172a") {
    failures.push(`CBC 解密：得到 ${toHex(cbcPlain)}`)
  }

  return failures
}
