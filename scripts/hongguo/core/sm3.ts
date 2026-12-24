const IV = new Uint32Array([
  0x7380166f, 0x4914b2b9, 0x172442d7, 0xda8a0600,
  0xa96f30bc, 0x163138aa, 0xe38dee4d, 0xb0fb0e4e,
])

function rol(value: number, bits: number): number {
  const n = bits & 31
  return ((value << n) | (value >>> (32 - n))) >>> 0
}

function p0(value: number): number {
  return (value ^ rol(value, 9) ^ rol(value, 17)) >>> 0
}

function p1(value: number): number {
  return (value ^ rol(value, 15) ^ rol(value, 23)) >>> 0
}

function compress(state: Uint32Array, block: Uint8Array, offset: number): void {
  const w = new Uint32Array(68)
  for (let i = 0; i < 16; i++) {
    const at = offset + i * 4
    w[i] =
      ((block[at] << 24) | (block[at + 1] << 16) | (block[at + 2] << 8) | block[at + 3]) >>> 0
  }
  for (let i = 16; i < 68; i++) {
    w[i] = (p1(w[i - 16] ^ w[i - 9] ^ rol(w[i - 3], 15)) ^ rol(w[i - 13], 7) ^ w[i - 6]) >>> 0
  }

  let a = state[0]
  let b = state[1]
  let c = state[2]
  let d = state[3]
  let e = state[4]
  let f = state[5]
  let g = state[6]
  let h = state[7]

  for (let j = 0; j < 64; j++) {
    const constant = j < 16 ? 0x79cc4519 : 0x7a879d8a
    const a12 = rol(a, 12)
    const ss1 = rol((((a12 + e) >>> 0) + rol(constant, j)) >>> 0, 7)
    const ss2 = (ss1 ^ a12) >>> 0
    const ff = j < 16 ? (a ^ b ^ c) >>> 0 : ((a & b) | (a & c) | (b & c)) >>> 0
    const gg = j < 16 ? (e ^ f ^ g) >>> 0 : ((e & f) | (~e & g)) >>> 0
    const tt1 = ((ff + d + ss2 + (w[j] ^ w[j + 4])) >>> 0)
    const tt2 = ((gg + h + ss1 + w[j]) >>> 0)

    d = c
    c = rol(b, 9)
    b = a
    a = tt1
    h = g
    g = rol(f, 19)
    f = e
    e = p0(tt2)
  }

  state[0] = (state[0] ^ a) >>> 0
  state[1] = (state[1] ^ b) >>> 0
  state[2] = (state[2] ^ c) >>> 0
  state[3] = (state[3] ^ d) >>> 0
  state[4] = (state[4] ^ e) >>> 0
  state[5] = (state[5] ^ f) >>> 0
  state[6] = (state[6] ^ g) >>> 0
  state[7] = (state[7] ^ h) >>> 0
}

export function sm3(message: Uint8Array): Uint8Array {
  const bitLength = message.length * 8
  const paddingLength = (message.length + 9) % 64 === 0 ? 0 : 64 - ((message.length + 9) % 64)
  const buffer = new Uint8Array(message.length + 1 + paddingLength + 8)
  buffer.set(message)
  buffer[message.length] = 0x80

  const view = new DataView(buffer.buffer)
  const tail = buffer.length - 8
  view.setUint32(tail, Math.floor(bitLength / 0x100000000), false)
  view.setUint32(tail + 4, bitLength >>> 0, false)

  const state = new Uint32Array(IV)
  for (let offset = 0; offset < buffer.length; offset += 64) compress(state, buffer, offset)

  const digest = new Uint8Array(32)
  const out = new DataView(digest.buffer)
  for (let i = 0; i < 8; i++) out.setUint32(i * 4, state[i], false)
  return digest
}
