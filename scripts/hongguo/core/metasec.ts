import { base64Decode, base64Encode, concatBytes, fromHex, md5Bytes, toHex, utf8Bytes } from "./bytes"
import { sm3 } from "./sm3"
import { BRANCH2_ORDERS_HEX, BRANCH2_SV, HASH_TABLE, SBOX_BASE64 } from "./metasecTables"

const u32 = (value: number): number => value >>> 0

const rol32 = (value: number, bits: number): number => {
  const n = bits & 31
  const x = u32(value)
  return u32((x << n) | (x >>> (32 - n)))
}

const ror32 = (value: number, bits: number): number => {
  const n = bits & 31
  const x = u32(value)
  return u32((x >>> n) | (x << (32 - n)))
}

const MASK64 = (1n << 64n) - 1n

const u64 = (value: bigint): bigint => value & MASK64

const ror64 = (value: bigint, bits: number): bigint => {
  const n = BigInt(bits & 63)
  const x = u64(value)
  return u64((x >> n) | (x << (64n - n)))
}

function le32(value: number): Uint8Array {
  const out = new Uint8Array(4)
  new DataView(out.buffer).setUint32(0, u32(value), true)
  return out
}

function be32(value: number): Uint8Array {
  const out = new Uint8Array(4)
  new DataView(out.buffer).setUint32(0, u32(value), false)
  return out
}

function le64(value: bigint): Uint8Array {
  const out = new Uint8Array(8)
  const view = new DataView(out.buffer)
  view.setUint32(0, Number(u64(value) & 0xffffffffn), true)
  view.setUint32(4, Number((u64(value) >> 32n) & 0xffffffffn), true)
  return out
}

function readU32(bytes: Uint8Array, offset: number, little: boolean): number {
  return new DataView(bytes.buffer, bytes.byteOffset + offset, 4).getUint32(0, little)
}

function readU64LE(bytes: Uint8Array, offset: number): bigint {
  let value = 0n
  for (let i = 7; i >= 0; i--) value = (value << 8n) | BigInt(bytes[offset + i])
  return value
}

const hex = fromHex

function xorBytes(a: Uint8Array, b: Uint8Array): Uint8Array {
  const out = new Uint8Array(a.length)
  for (let i = 0; i < a.length; i++) out[i] = a[i] ^ b[i % b.length]
  return out
}

type FieldValue = number | string | Uint8Array
type Field = [number, FieldValue, string?]

function zigzag(value: number): number {
  const n = Math.trunc(value)
  return n < 0 ? -n * 2 - 1 : n * 2
}

function varint(value: number): Uint8Array {
  let n = Math.trunc(value)
  const out: number[] = []
  while (n > 127) {
    out.push((n & 127) | 128)
    n = Math.floor(n / 128)
  }
  out.push(n & 127)
  return new Uint8Array(out)
}

function protoField(tag: number, value: FieldValue, type = "string"): Uint8Array {
  if (value === undefined || value === null || value === "") return new Uint8Array(0)

  if (type === "bytes" || type === "string" || type === "message") {
    const body =
      type === "string" ? utf8Bytes(String(value)) : (value as Uint8Array)
    return concatBytes([varint((tag << 3) | 2), varint(body.length), body])
  }

  if (type === "float") {
    const body = new Uint8Array(4)
    new DataView(body.buffer).setFloat32(0, Number(value), true)
    return concatBytes([varint((tag << 3) | 5), body])
  }

  const n = type === "sint" ? zigzag(Number(value)) : Math.trunc(Number(value))
  return concatBytes([varint(tag << 3), varint(n)])
}

function proto(fields: Field[]): Uint8Array {
  return concatBytes(fields.map(([tag, value, type]) => protoField(tag, value, type)))
}

function getIv(initial: number, data: Uint8Array): number {
  let value = u32(initial)
  for (let i = 0; i < data.length; i++) {
    if ((i & 1) === 0) {
      value = u32((value >>> 4) ^ value ^ (value << 6) ^ data[i])
    } else {
      value = u32(~((value >>> 7) ^ value ^ (data[i] | (value << 12))))
    }
  }
  return value
}

function sumMd5(data: Uint8Array): number {
  let check = 0x20220420
  for (let i = 0; i < 12; i++) {
    const temp = (i & 1) === 0 ? (check >>> 3) ^ check : (check >>> 5) ^ check
    check = (i & 1) === 0 ? data[i] ^ (check << 7) : data[i] | (check << 11)
    if ((i & 1) !== 0) check = ~check
    check = u32(check ^ temp)
  }
  return u32((check | 4) ^ 0x1000000)
}

const BRANCH2_ORDERS = hex(BRANCH2_ORDERS_HEX)

const MD5_V3_SHIFTS = [
  [7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22, 7, 12, 17, 22],
  [5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20, 5, 9, 14, 20],
  [4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23, 4, 11, 16, 23],
  [6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21, 6, 10, 15, 21],
]

function md5V3Step(
  kind: number,
  a: number,
  b: number,
  c: number,
  d: number,
  m: number,
  shift: number,
  constant: number
): number {
  let f: number
  if (kind === 0) f = (b & c) | (~b & d)
  else if (kind === 1) f = (b & d) | (c & ~d)
  else if (kind === 2) f = b ^ c ^ d
  else f = c ^ (b | ~d)
  return u32(b + rol32(u32(a + f + m + constant), shift))
}

function md5SumV3(
  message: Uint8Array,
  countV2: number,
  orders: Uint8Array,
  countV1: number
): Uint8Array {
  const sv = BRANCH2_SV.map(value => ror32(value, countV1))
  const start = [
    ror32(0x79e0f2fb, countV2),
    ror32(0xc8b52570, countV2),
    ror32(0xebc2f8cd, countV2),
    ror32(0x7c104d93, countV2),
  ]
  const endCount = (countV2 + 6) & 255
  const end = [
    ror32(0x19be4866, endCount),
    ror32(0xe85986b4, endCount),
    ror32(0xe19b326e, endCount),
    ror32(0x71d1d7d4, endCount),
  ]

  const m: number[] = []
  for (let i = 0; i < 16; i++) m.push(readU32(message, i * 4, true))

  let [a, b, c, d] = start

  for (let kind = 0; kind < 4; kind++) {
    const shifts = MD5_V3_SHIFTS[kind]
    const offset = kind * 16
    for (let i = 0; i < 16; i++) {
      const phase = i & 3
      const next =
        phase === 0
          ? md5V3Step(kind, a, b, c, d, m[orders[offset + i]], shifts[i], sv[offset + i])
          : phase === 1
            ? md5V3Step(kind, d, a, b, c, m[orders[offset + i]], shifts[i], sv[offset + i])
            : phase === 2
              ? md5V3Step(kind, c, d, a, b, m[orders[offset + i]], shifts[i], sv[offset + i])
              : md5V3Step(kind, b, c, d, a, m[orders[offset + i]], shifts[i], sv[offset + i])

      if (phase === 0) a = next
      else if (phase === 1) d = next
      else if (phase === 2) c = next
      else b = next
    }
  }

  const ret = new Uint8Array(16)
  const view = new DataView(ret.buffer)
  view.setUint32(0, u32((start[0] + a) ^ end[0]), true)
  view.setUint32(4, u32((start[1] + b) ^ end[1]), true)
  view.setUint32(8, u32((start[2] + c) ^ end[2]), true)
  view.setUint32(12, u32((start[3] + d) ^ end[3]), true)
  return concatBytes([ret, le32(sumMd5(ret))])
}

function branch2F13(
  iv: number,
  querySm3: Uint8Array,
  bodyMd5: Uint8Array,
  tsBytes: Uint8Array,
  khronos: number
): Uint8Array {
  const v = (iv & 13) * 86
  const ivV0 = ((v >>> 15) & 255) + ((v >>> 8) & 255)
  const n1 = [0x8980f29b, 0xeb549c7f, 0xb08726db, 0xd40cb5e6, 0xe8f559e4][ivV0]
  const countV1 = (n1 + khronos + 1) & 255
  const countV2 = u32(n1 + khronos)
  const shift = (countV2 + 5) & 7
  const seed = [0x84, 0x96, 0x77, 0x9d, 0xd4, 0x15, 0x0b, 0xf8]
  const pad = new Uint8Array(seed.map(value => ((value | (value << 8)) >> shift) & 255))
  const input = concatBytes([querySm3, bodyMd5, tsBytes, pad, hex("a0010000")])
  return md5SumV3(
    input,
    countV2,
    BRANCH2_ORDERS.subarray(ivV0 << 6, (ivV0 + 1) << 6),
    countV1
  )
}

export function hashF13(
  querySm3: Uint8Array,
  bodyMd5: Uint8Array,
  tsBytes: Uint8Array,
  khronos: number
): Uint8Array {
  const iv = getIv(getIv(getIv(0x20230928, querySm3), bodyMd5), tsBytes)
  const low = iv & 15
  const ivV0 = (low * 171) >> 9
  const branch = low - ivV0 * 3

  if (branch === 2) return branch2F13(iv, querySm3, bodyMd5, tsBytes, khronos)
  if (branch !== 0) {
    return concatBytes([
      querySm3.subarray(0, 16),
      bodyMd5,
      le32(sumMd5(concatBytes([querySm3, bodyMd5]))),
    ])
  }

  const ivV1List = [0xc4a78580, 0xb3c0fd39, 0xc58c5686, 0xc9aa3ba7, 0xf5a7adf2, 0x963c2ed1]
  const ivV1 = ivV1List[ivV0]
  const countV1 = (ivV1 + khronos + 1) & 255
  const countV2 = u32(ivV1 + khronos)
  const tt = HASH_TABLE.map(value => ror32(value, countV1))
  const n0 = (countV2 + 2) & 7
  const seed = [0xfa, 0x45, 0x61, 0xd7]
  const pad = new Uint8Array(seed.map(value => ((value | (value << 8)) >> n0) & 255))
  const data = concatBytes([querySm3, bodyMd5, tsBytes, pad, hex("00000000000001a0")])

  const di: number[] = []
  for (let i = 0; i < data.length; i += 4) di.push(readU32(data, i, false))
  let di0 = di[0]
  for (let i = 0; i < 112; i++) {
    const di1 = di[i + 1]
    const di14 = di[i + 14]
    const r1 = rol32(di1, 14) ^ rol32(di1, 25) ^ (di1 >>> 3)
    const r2 = rol32(di14, 13) ^ rol32(di14, 15) ^ (di14 >>> 10)
    di.push(u32(di0 + di[i + 9] + r1 + r2))
    di0 = di1
  }

  const init = [
    0x7aba4fc8, 0x67166507, 0x6403fa00, 0x340f512f,
    984304912, 3005047866, 2874125293, 2152413264,
  ].map(value => ror32(value, countV2 & 31))

  const chosen = [
    [101, 5, 7, 6, 3, 2, 1, 0, 5, 4, 3],
    [96, 0, 6, 7, 5, 3, 2, 1, 5, 4, 4],
    [96, 7, 6, 2, 1, 4, 0, 5, 4, 3, 5],
    [99, 3, 6, 2, 4, 5, 1, 0, 0, 7, 6],
    [96, 0, 5, 6, 7, 3, 1, 2, 5, 4, 4],
    [100, 2, 0, 3, 5, 4, 6, 7, 2, 1, 5],
  ][ivV0]

  const d = init.slice()
  for (let i = 0; i < chosen[0]; i++) {
    const base = ivV1 + i
    const n0v = di[base & 127]
    const n1 = ((d[chosen[3]] ^ d[chosen[4]]) & d[chosen[1]]) ^ d[chosen[3]]
    const n2 = rol32(d[chosen[1]], 26) ^ rol32(d[chosen[1]], 21) ^ rol32(d[chosen[1]], 7)
    const n4 = u32(n0v + n1 + n2 + tt[base & 63] + d[chosen[5]])
    const n5 = rol32(d[chosen[2]], 30) ^ rol32(d[chosen[2]], 19) ^ rol32(d[chosen[2]], 10)
    const n6 = (d[chosen[2]] & d[chosen[6]]) | ((d[chosen[2]] | d[chosen[6]]) & d[chosen[7]])
    const n7 = u32(n5 + n6)
    const old = d[chosen[9]]
    d.unshift(d.pop() as number)
    d[chosen[10]] = u32(n7 + n4)
    d[chosen[8]] = u32(old + n4)
  }

  const ret = new Uint8Array(32)
  const view = new DataView(ret.buffer)
  for (let i = 0; i < 8; i++) view.setUint32(i * 4, u32(d[i] + init[i]), false)

  const folded = new Uint8Array(16)
  for (let i = 0; i < 16; i++) folded[i] = ret[i] ^ ret[i + 16]
  return concatBytes([folded, le32(sumMd5(folded))])
}

export function branchOf(query: string, body: Uint8Array | null, khronos: number): number {
  const bodyMd5 = body ? md5Bytes(body) : new Uint8Array(16)
  const querySm3 = sm3(utf8Bytes(query))
  const iv = getIv(getIv(getIv(0x20230928, querySm3), bodyMd5), le32(khronos))
  const low = iv & 15
  return low - (((low * 171) >> 9) * 3)
}

function reverseBits(value: number): number {
  let result = 0
  for (let i = 0; i < 8; i++) result = (result << 1) | ((value >> i) & 1)
  return result
}

function rc4Gorgon(data: Uint8Array, key: number[]): Uint8Array {
  const s = new Uint8Array(256)
  for (let i = 0; i < 256; i++) s[i] = i

  let j = 0
  for (let i = 0; i < 256; i++) {
    j = (j + s[i] + key[i % key.length]) & 255
    s[i] = s[j]
  }

  let i = 0
  j = 0
  const out = new Uint8Array(data.length)
  for (let n = 0; n < data.length; n++) {
    i += 1
    const x = s[i]
    j += x
    const y = s[j & 255]
    s[i] = y
    out[n] = data[n] ^ s[(y + y) & 255]
  }
  return out
}

export function xGorgon(
  query: string,
  body: Uint8Array | null,
  khronos: number,
  random: number
): string {
  const input = new Uint8Array(20)
  input.set(md5Bytes(utf8Bytes(query)).subarray(0, 4), 0)
  if (body) input.set(md5Bytes(body).subarray(0, 4), 4)
  input.set(le32(67503104), 12)
  input.set(be32(khronos), 16)

  const key = [0x4a, 0x40, 0x16, (random >> 8) & 255, 0x47, 0x6c, 0x01, random & 255]
  const out = rc4Gorgon(input, key)

  for (let i = 0; i < out.length; i++) {
    let value = out[i]
    value = ((value >> 4) | (value << 4)) & 255
    const next = i + 1 < out.length ? out[i + 1] : out[0]
    out[i] = ~(reverseBits((next ^ value) & 255) ^ 20) & 255
  }

  return toHex(
    concatBytes([
      hex("8404"),
      new Uint8Array([random & 255, (random >> 8) & 255, 0x40, 0x01]),
      out,
    ])
  )
}

const SBOX = base64Decode(SBOX_BASE64)

const AES_CON = [
  [1, 0, 2, 3],
  [2, 0, 3, 1],
  [0, 1, 3, 2],
  [1, 0, 2, 3],
]

const AES_ORDER = [
  [0, 9, 14, 11, 4, 13, 2, 7, 8, 1, 6, 15, 12, 5, 10, 3],
  [0, 9, 14, 15, 4, 13, 2, 7, 8, 1, 6, 3, 12, 5, 10, 11],
  [0, 9, 14, 7, 4, 13, 2, 11, 8, 1, 6, 3, 12, 5, 10, 15],
  [0, 9, 14, 11, 4, 13, 2, 7, 8, 1, 6, 15, 12, 5, 10, 3],
]

const AES_INIT = [0xca025ddc, 0x823dc546, 0xc9420583, 0xc298225f]

class AesV3 {
  private readonly box: Uint8Array
  private readonly con: number[]
  private readonly order: number[]
  private readonly keys: Uint8Array[]

  constructor(key: Uint8Array, khronos: number) {
    const word = khronos & 3
    this.box = SBOX.subarray(word * 256, (word + 1) * 256)
    this.con = AES_CON[word]
    this.order = AES_ORDER[word]

    const initial = new Uint8Array(16)
    const view = new DataView(initial.buffer)
    for (let i = 0; i < 4; i++) view.setUint32(i * 4, u32(AES_INIT[word]), true)

    const expanded = new Uint8Array(48)
    expanded.set(xorBytes(initial, key))

    let rounds = 8
    for (let i = 4; i < 12; i++) {
      const at = 4 * (i - 1)
      let a = expanded[at]
      let b = expanded[at + 1]
      let c = expanded[at + 2]
      let d = expanded[at + 3]
      if ((i & 3) === 0) {
        const t = (u32(AES_INIT[word] >>> (rounds & 24)) ^ this.box[b]) & 255
        b = this.box[c]
        c = this.box[d]
        d = this.box[a]
        a = t
      }
      rounds += 2
      expanded[at + 4] = a ^ expanded[at - 12]
      expanded[at + 5] = b ^ expanded[at - 11]
      expanded[at + 6] = c ^ expanded[at - 10]
      expanded[at + 7] = d ^ expanded[at - 9]
    }

    this.keys = Array.from({ length: 12 }, (_v, i) => expanded.slice(i * 4, i * 4 + 4))
  }

  private add(rows: number[][], keys: Uint8Array[]): void {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) rows[i][j] ^= keys[i][j]
  }

  private addCon(rows: number[][], keys: Uint8Array[]): void {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) rows[i][j] ^= keys[i][this.con[j]]
  }

  private sub(rows: number[][]): void {
    for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++) rows[i][j] = this.box[rows[i][j]]
    const before = rows.map(row => row.slice())
    for (let i = 0; i < 4; i++) rows[i] = before[this.con[i]].slice()
  }

  private shift(rows: number[][]): void {
    const flat = rows.flat()
    for (let i = 0; i < 16; i++) rows[Math.floor(i / 4)][i % 4] = flat[this.order[i]]
  }

  private shiftCon(rows: number[][]): void {
    const before = rows.map(row => row.slice())
    for (let i = 0; i < 4; i++) rows[i] = this.con.map(index => before[i][index])
  }

  private mix(rows: number[][]): void {
    const xt = (x: number): number => ((x << 1) ^ (x & 128 ? 0x1b : 0)) & 255
    for (let i = 0; i < 4; i++) {
      const t = rows[0][i] ^ rows[1][i] ^ rows[2][i] ^ rows[3][i]
      const u = rows[0][i]
      rows[0][i] ^= t ^ xt(rows[0][i] ^ rows[1][i])
      rows[1][i] ^= t ^ xt(rows[1][i] ^ rows[2][i])
      rows[2][i] ^= t ^ xt(rows[2][i] ^ rows[3][i])
      rows[3][i] ^= t ^ xt(rows[3][i] ^ u)
    }
  }

  private block(value: Uint8Array): Uint8Array {
    const rows = Array.from({ length: 4 }, (_v, i) => Array.from(value.subarray(i * 4, i * 4 + 4)))
    this.addCon(rows, this.keys.slice(0, 4))

    for (let round = 1; round < 3; round++) {
      this.sub(rows)
      this.shift(rows)
      if (round === 1) {
        this.shiftCon(rows)
        this.mix(rows)
      }
      this.addCon(rows, this.keys.slice(round * 4))
    }

    this.add(rows, this.keys.slice(4))
    return new Uint8Array(rows.flat())
  }

  encrypt(source: Uint8Array, iv: Uint8Array): Uint8Array {
    const plaintext = new Uint8Array(32)
    for (let i = 0; i < 31; i++) {
      const at = i * 8
      plaintext[i] =
        ((source[at] >> 4) & 2) |
        (source[at + 1] & 64) |
        ((source[at + 2] >> 2) & 1) |
        ((source[at + 3] << 3) & 128) |
        ((source[at + 4] >> 1) & 4) |
        ((source[at + 5] << 3) & 16) |
        ((source[at + 6] << 5) & 32) |
        ((source[at + 7] >> 4) & 8)
    }
    plaintext[31] = 1

    const first = this.block(xorBytes(plaintext.subarray(0, 16), iv))
    const key = concatBytes([first, this.block(xorBytes(plaintext.subarray(16, 32), first))])

    const out = source.slice()
    for (let i = 0; i < 31; i++) {
      const at = i * 8
      const k = key[i]
      out[at] = (out[at] & 0xdf) | ((k << 4) & 32)
      out[at + 1] = (out[at + 1] & 0xbf) | (k & 64)
      out[at + 2] = (out[at + 2] & 0xfb) | ((k << 2) & 4)
      out[at + 3] = (out[at + 3] & 0xef) | ((k >> 3) & 16)
      out[at + 4] = (out[at + 4] & 0xf7) | ((k + k) & 8)
      out[at + 5] = (out[at + 5] & 0xfd) | ((k >> 3) & 2)
      out[at + 6] = (out[at + 6] & 0xfe) | ((k >> 5) & 1)
      out[at + 7] = (out[at + 7] & 0x7f) | ((k << 4) & 128)
    }

    return concatBytes([key.subarray(31, 32), out])
  }
}

const SIGN_KEY = hex("8ebdfa3806ecc5cee79423e6029ed82540bc2218bb7eaef71cb691f7aa8aa2f5")
const MEDUSA_AES_KEY = hex("f1593376766ea98d34f31b057a9d5be4")
const MEDUSA_AES_IV = hex("1fe109a4125283f418de9e051a969e12")
const MEDUSA_VERSION = hex("03000000f7e85ffad7d7dc3bd62ac87057cf6118")

function deviceProto(deviceId: string): Uint8Array {
  return proto([
    [1, 1, "sint"],
    [2, 2, "sint"],
    [3, "8662"],
    [4, deviceId],
    [5, "Ai6svO3PyrwDOUSmO6ZcResxu"],
    [6, "!noperm!"],
    [7, -888888, "sint"],
    [8, -888888, "sint"],
    [9, 3, "sint"],
    [10, -888888, "sint"],
    [11, "!notset!"],
    [12, "Asia/Shanghai,8"],
    [13, "zh_CN"],
    [14, 4, "sint"],
    [16, 255.24993896484375, "float"],
    [17, 35.58599090576172, "float"],
    [18, 3.467449188232422, "float"],
    [19, 3.467449188232422, "float"],
    [20, 255.1754913330078, "float"],
    [21, 42.17544174194336, "float"],
    [22, "16"],
    [23, 41, "sint"],
    [24, 36, "sint"],
    [25, 1728388016635, "sint"],
    [26, 1728388016635, "sint"],
    [27, 1728388016635, "sint"],
    [28, 1728388016637, "sint"],
    [29, -1, "sint"],
    [30, "25053RT47C"],
    [31, "Redmi"],
    [32, "25053RT47C"],
    [33, "25053RT47C"],
    [34, "Xiaomi"],
    [35, "Redmi"],
    [36, "Redmi"],
    [38, 31, "sint"],
  ])
}

function xmxor(data: Uint8Array, key: Uint8Array): Uint8Array {
  const encoded = new Uint8Array(data.length)
  for (let i = 0; i < data.length; i++) {
    const at = (i * 4) & 28
    const d0 = key[at]
    const d1 = key[at + 1]
    let d2 = ((((data[i] << 4) | (data[i] >>> 4)) & 255) + d0) & 255
    d2 = (~d2) ^ d1
    d2 = ((((d2 & 255) << 3) | ((d2 & 255) >>> 5)) & 255)
    d2 = (d2 + d1) & 255
    d2 = (d2 ^ d0) & 255
    encoded[data.length - i - 1] = ~d2 & 255
  }

  let last = encoded[encoded.length - 1] ^ encoded[encoded.length - 2]
  const first = encoded[0]
  encoded[0] = (~last + first) & 255
  encoded[1] = ((encoded[0] ^ encoded[encoded.length - 1] ^ 254) + encoded[1]) & 255
  encoded[2] =
    (encoded[2] +
      ((last - first) ^ (((encoded[1] << 3) | (encoded[1] >>> 5)) & 255) ^ 2)) &
    255

  for (let i = 0; i < encoded.length - 4; i++) {
    const temp = (((encoded[i + 2] << 3) | (encoded[i + 2] >>> 5)) & 255) ^ encoded[i + 1] ^ (i + 3)
    encoded[i + 3] = (~temp + encoded[i + 3]) & 255
  }

  encoded[encoded.length - 1] ^= encoded[encoded.length - 2]
  let sum = 0
  for (let i = 0; i < encoded.length - 1; i++) sum += encoded[i + 1]
  encoded[0] = ((encoded[0] ^ encoded[1]) + sum) & 255
  return encoded
}

function keyHash(random: number): { hash: Uint8Array; seed: Uint8Array } {
  const hash = sm3(concatBytes([SIGN_KEY, le32(random), SIGN_KEY]))
  const d1 = (random >> 16) & 255
  let d2 = ((d1 << 11) | (random >>> 24)) ^ (d1 >> 5) ^ d1
  d2 = ~d2 >>> 0
  return { hash, seed: le32(d2) }
}

export interface MedusaOptions {

  url: string
  body: Uint8Array | null
  khronos: number
  deviceId: string
  versionName: string

  random: () => number
  nowMillis: number
}

export function buildMedusa(options: MedusaOptions): string {
  const { url, body, khronos, deviceId, versionName, random, nowMillis } = options
  const query = url.split("?")[1] ?? ""
  const queryBytes = utf8Bytes(query)
  const bodyMd5 = body ? md5Bytes(body) : new Uint8Array(16)
  const querySm3 = sm3(queryBytes)
  const ts = le32(khronos)
  const queryBodyTs = hashF13(querySm3, bodyMd5, ts, khronos)

  const nested = proto([
    [1, 111, "sint"],
    [2, 10, "sint"],
    [3, 694367, "sint"],
    [5, 586952199, "sint"],
  ])

  const messageRand = Math.floor(random() * 4294967296)
  const envLaunch = Math.floor(random() * 21) + 100
  const envPid = Math.floor(random() * 2000) + 10001

  const env = proto([
    [1, envLaunch, "sint"],
    [2, 146331399, "sint"],
    [3, 146331396, "sint"],
    [5, 7, "sint"],
    [6, "v04.06.04.03-bugfix"],
    [7, envPid, "sint"],
    [12, deviceProto(deviceId), "message"],
    [13, proto([[1, Math.floor(nowMillis / 1000), "sint"], [2, -2, "sint"], [4, 200, "sint"]]), "message"],
    [14, versionName],
  ])

  const queryHash = sm3(concatBytes([queryBytes, bodyMd5, utf8Bytes("none")]))

  const message = proto([
    [1, hex("f7e85ffad7d7dc3bd62ac87057cf6118"), "bytes"],
    [2, 3, "sint"],
    [3, messageRand, "sint"],
    [4, "8662"],
    [5, deviceId],
    [6, "1588093228"],
    [7, versionName],
    [8, "v04.06.04-ml-android"],
    [9, 67503104, "sint"],
    [10, hex("4001000000000000"), "bytes"],
    [12, khronos, "sint"],
    [13, queryBodyTs, "bytes"],
    [14, querySm3.slice(0, 6), "bytes"],
    [15, nested, "message"],
    [16, "AXYQOS6n2m60x1fVZHIrH3iol"],
    [17, khronos, "sint"],
    [19, queryHash, "bytes"],
    [20, "none"],
    [21, 312, "sint"],
    [23, env, "message"],
    [
      24,
      '{"cmr":16777216,"cmr2":16777216,"un_h":1879194040,"vpn":0,"kd":0,"fkd":3672518972,"pd":-1872573247,"dyn":"","do":0,"tk":true}',
    ],
  ])

  const randomValue = Math.floor(random() * 4294967296)
  const { hash, seed } = keyHash(randomValue)

  let transformed = xmxor(message, hash)
  transformed = concatBytes([hex("4001000000000000"), transformed]).reverse()
  for (let i = 0; i < transformed.length; i++) transformed[i] ^= seed[~i & 3]

  const check = ((querySm3[0] & 63) << 14) | 0x18000001 | ((queryBodyTs[0] & 63) << 8)
  const xmRand = Math.floor(random() * 4294967296)

  const packed = concatBytes([
    new Uint8Array([0x35]),
    le32(xmRand),
    le32(check),
    transformed,
    new Uint8Array([randomValue >> 16 & 255, randomValue >> 24 & 255]),
  ])

  const encrypted = new AesV3(MEDUSA_AES_KEY, khronos).encrypt(packed, MEDUSA_AES_IV)

  const prefix = new Uint8Array(20)
  const prefixView = new DataView(prefix.buffer)
  for (let i = 0; i < 20; i += 4) {
    prefixView.setUint32(i, u32(readU32(MEDUSA_VERSION, i, true) ^ khronos), true)
  }

  return base64Encode(
    concatBytes([
      prefix,
      new Uint8Array([randomValue & 255, (randomValue >> 8) & 255, 0, 1]),
      encrypted,
    ])
  )
}

export function helios(khronos: number, random: () => number): string {
  const randomValue = Math.floor(random() * 4294967296)
  const digest = md5Bytes(concatBytes([le32(randomValue), utf8Bytes("8662")]))
  const ascii = utf8Bytes(toHex(digest))

  const words: bigint[] = []
  for (let i = 0; i < 4; i++) words.push(readU64LE(ascii, i * 8))

  const table: bigint[] = [words[0]]
  let b0 = words[0]
  let b8 = words[1]
  words.splice(0, 2)

  for (let i = 0; i < 34; i++) {
    let x8 = u64(ror64(b8, 8) + b0)
    x8 = u64(x8 ^ BigInt(i))
    words.push(x8)
    x8 = u64(x8 ^ ror64(b0, 61))
    table.push(x8)
    b0 = x8
    b8 = words.shift() as bigint
  }

  const text = utf8Bytes(`${khronos}-1588093228-8662`)
  const padding = 16 - (text.length % 16)
  const data = new Uint8Array(text.length + padding)
  data.set(text)
  data.fill(padding, text.length)

  const chunks: Uint8Array[] = [le32(randomValue)]
  for (let at = 0; at < data.length; at += 16) {
    let a = readU64LE(data, at)
    let b = readU64LE(data, at + 8)
    for (let i = 0; i < 34; i++) {
      b = u64(table[i] ^ (a + ror64(b, 8)))
      a = u64(b ^ ror64(a, 61))
    }
    chunks.push(le64(a), le64(b))
  }

  return base64Encode(concatBytes(chunks))
}

export interface SignOptions {
  deviceId: string
  versionName: string

  random?: () => number

  nowMillis?: number
}

export interface SignedRequest {

  query: string
  khronos: number
  headers: Record<string, string>
}

export function signAppRequest(
  params: Record<string, string>,
  body: Uint8Array | null,
  base: string,
  options: SignOptions
): SignedRequest {
  const nowMillis = options.nowMillis ?? Date.now()
  const random = options.random ?? Math.random
  const khronos = Math.floor(nowMillis / 1000)
  const ticketBase = nowMillis

  let query = ""
  for (let offset = 0; offset < 128; offset++) {
    const ticket = ticketBase + offset
    const values: Record<string, string> = {
      ...params,
      ts: String(khronos),
      _rticket: String(ticket),
    }
    query = buildQuery(values)
    if (branchOf(query, body, khronos) === 0) {
      const url = `${base}?${query}`
      const gorgonRandom = Math.floor(random() * 65536)
      const headers: Record<string, string> = {
        "x-ss-req-ticket": String(ticket),
        "x-tt-request-tag": "t=0;n=0",
        "sdk-version": "2",
        "passport-sdk-version": "50561",
        "x-xs-from-web": "0",
        "x-khronos": String(khronos),
        "x-ladon": base64Encode(be32(khronos)),
        "x-argus": base64Encode(le32(khronos)),
        "x-gorgon": xGorgon(query, body, khronos, gorgonRandom),
        "x-helios": helios(khronos, random),
        "x-medusa": buildMedusa({
          url,
          body,
          khronos,
          deviceId: options.deviceId,
          versionName: options.versionName,
          random,
          nowMillis,
        }),
        "x-tt-dt": "",
      }
      if (body) {
        headers["x-ss-stub"] = toHex(md5Bytes(body)).toUpperCase()
        headers["x-vc-bdturing-sdk-version"] = "3.7.2.cn"
      }
      return { query, khronos, headers }
    }
  }

  throw new Error("无法生成请求签名（128 次抖动均未命中 branch 0）")
}

export function buildQuery(values: Record<string, string>): string {
  return Object.keys(values)
    .sort()
    .map(key => `${encodeURIComponent(key)}=${encodeURIComponent(values[key])}`)
    .join("&")
}
