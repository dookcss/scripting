import { aesCbcEncryptAscii, aesCbcDecryptAscii, toHexLower, toHexUpper } from "./aes"
import { log } from "../../core/logging/logger"

export function md5(str: string): string {
  function rotateLeft(lValue: number, iShiftBits: number): number {
    return (lValue << iShiftBits) | (lValue >>> (32 - iShiftBits))
  }
  function addUnsigned(lX: number, lY: number): number {
    const lX4 = lX & 0x40000000
    const lY4 = lY & 0x40000000
    const lX8 = lX & 0x80000000
    const lY8 = lY & 0x80000000
    const lResult = (lX & 0x3fffffff) + (lY & 0x3fffffff)
    if (lX4 & lY4) return lResult ^ 0x80000000 ^ lX8 ^ lY8
    if (lX4 | lY4) {
      if (lResult & 0x40000000) return lResult ^ 0xc0000000 ^ lX8 ^ lY8
      else return lResult ^ 0x40000000 ^ lX8 ^ lY8
    }
    return lResult ^ lX8 ^ lY8
  }
  function F(x: number, y: number, z: number): number { return (x & y) | (~x & z) }
  function G(x: number, y: number, z: number): number { return (x & z) | (y & ~z) }
  function H(x: number, y: number, z: number): number { return x ^ y ^ z }
  function I(x: number, y: number, z: number): number { return y ^ (x | ~z) }
  function FF(a: number, b: number, c: number, d: number, x: number, s: number, ac: number): number {
    a = addUnsigned(a, addUnsigned(addUnsigned(F(b, c, d), x), ac))
    return addUnsigned(rotateLeft(a, s), b)
  }
  function GG(a: number, b: number, c: number, d: number, x: number, s: number, ac: number): number {
    a = addUnsigned(a, addUnsigned(addUnsigned(G(b, c, d), x), ac))
    return addUnsigned(rotateLeft(a, s), b)
  }
  function HH(a: number, b: number, c: number, d: number, x: number, s: number, ac: number): number {
    a = addUnsigned(a, addUnsigned(addUnsigned(H(b, c, d), x), ac))
    return addUnsigned(rotateLeft(a, s), b)
  }
  function II(a: number, b: number, c: number, d: number, x: number, s: number, ac: number): number {
    a = addUnsigned(a, addUnsigned(addUnsigned(I(b, c, d), x), ac))
    return addUnsigned(rotateLeft(a, s), b)
  }
  function convertToWordArray(s: string): number[] {
    const lMessageLength = s.length
    const lNumberOfWords_temp1 = lMessageLength + 8
    const lNumberOfWords_temp2 = (lNumberOfWords_temp1 - (lNumberOfWords_temp1 % 64)) / 64
    const lNumberOfWords = (lNumberOfWords_temp2 + 1) * 16
    const lWordArray = new Array(lNumberOfWords)
    let lByteCount = 0
    while (lByteCount < lMessageLength) {
      const lWordIndex = (lByteCount - (lByteCount % 4)) / 4
      const lBytePosition = (lByteCount % 4) * 8
      lWordArray[lWordIndex] = (lWordArray[lWordIndex] | (s.charCodeAt(lByteCount) << lBytePosition))
      lByteCount++
    }
    const lWordIndex = (lByteCount - (lByteCount % 4)) / 4
    const lBytePosition = (lByteCount % 4) * 8
    lWordArray[lWordIndex] = lWordArray[lWordIndex] | (0x80 << lBytePosition)
    lWordArray[lNumberOfWords - 2] = lMessageLength * 8
    lWordArray[lNumberOfWords - 1] = lMessageLength >>> 29
    return lWordArray
  }
  function wordToHex(lValue: number): string {
    let result = ""
    for (let i = 0; i <= 3; i++) {
      const lByte = (lValue >>> (i * 8)) & 255
      result += ("0" + lByte.toString(16)).substr(-2, 2)
    }
    return result
  }
  function utf8Encode(s: string): string {
    s = s.replace(/\r\n/g, "\n")
    let utftext = ""
    for (let n = 0; n < s.length; n++) {
      const c = s.charCodeAt(n)
      if (c < 128) utftext += String.fromCharCode(c)
      else if (c > 127 && c < 2048) {
        utftext += String.fromCharCode((c >> 6) | 192)
        utftext += String.fromCharCode((c & 63) | 128)
      } else {
        utftext += String.fromCharCode((c >> 12) | 224)
        utftext += String.fromCharCode(((c >> 6) & 63) | 128)
        utftext += String.fromCharCode((c & 63) | 128)
      }
    }
    return utftext
  }
  const S11 = 7, S12 = 12, S13 = 17, S14 = 22
  const S21 = 5, S22 = 9, S23 = 14, S24 = 20
  const S31 = 4, S32 = 11, S33 = 16, S34 = 23
  const S41 = 6, S42 = 10, S43 = 15, S44 = 21

  const x = convertToWordArray(utf8Encode(str))
  let a = 0x67452301, b = 0xefcdab89, c = 0x98badcfe, d = 0x10325476

  for (let k = 0; k < x.length; k += 16) {
    const AA = a, BB = b, CC = c, DD = d
    a = FF(a, b, c, d, x[k + 0], S11, 0xd76aa478)
    d = FF(d, a, b, c, x[k + 1], S12, 0xe8c7b756)
    c = FF(c, d, a, b, x[k + 2], S13, 0x242070db)
    b = FF(b, c, d, a, x[k + 3], S14, 0xc1bdceee)
    a = FF(a, b, c, d, x[k + 4], S11, 0xf57c0faf)
    d = FF(d, a, b, c, x[k + 5], S12, 0x4787c62a)
    c = FF(c, d, a, b, x[k + 6], S13, 0xa8304613)
    b = FF(b, c, d, a, x[k + 7], S14, 0xfd469501)
    a = FF(a, b, c, d, x[k + 8], S11, 0x698098d8)
    d = FF(d, a, b, c, x[k + 9], S12, 0x8b44f7af)
    c = FF(c, d, a, b, x[k + 10], S13, 0xffff5bb1)
    b = FF(b, c, d, a, x[k + 11], S14, 0x895cd7be)
    a = FF(a, b, c, d, x[k + 12], S11, 0x6b901122)
    d = FF(d, a, b, c, x[k + 13], S12, 0xfd987193)
    c = FF(c, d, a, b, x[k + 14], S13, 0xa679438e)
    b = FF(b, c, d, a, x[k + 15], S14, 0x49b40821)
    a = GG(a, b, c, d, x[k + 1], S21, 0xf61e2562)
    d = GG(d, a, b, c, x[k + 6], S22, 0xc040b340)
    c = GG(c, d, a, b, x[k + 11], S23, 0x265e5a51)
    b = GG(b, c, d, a, x[k + 0], S24, 0xe9b6c7aa)
    a = GG(a, b, c, d, x[k + 5], S21, 0xd62f105d)
    d = GG(d, a, b, c, x[k + 10], S22, 0x2441453)
    c = GG(c, d, a, b, x[k + 15], S23, 0xd8a1e681)
    b = GG(b, c, d, a, x[k + 4], S24, 0xe7d3fbc8)
    a = GG(a, b, c, d, x[k + 9], S21, 0x21e1cde6)
    d = GG(d, a, b, c, x[k + 14], S22, 0xc33707d6)
    c = GG(c, d, a, b, x[k + 3], S23, 0xf4d50d87)
    b = GG(b, c, d, a, x[k + 8], S24, 0x455a14ed)
    a = GG(a, b, c, d, x[k + 13], S21, 0xa9e3e905)
    d = GG(d, a, b, c, x[k + 2], S22, 0xfcefa3f8)
    c = GG(c, d, a, b, x[k + 7], S23, 0x676f02d9)
    b = GG(b, c, d, a, x[k + 12], S24, 0x8d2a4c8a)
    a = HH(a, b, c, d, x[k + 5], S31, 0xfffa3942)
    d = HH(d, a, b, c, x[k + 8], S32, 0x8771f681)
    c = HH(c, d, a, b, x[k + 11], S33, 0x6d9d6122)
    b = HH(b, c, d, a, x[k + 14], S34, 0xfde5380c)
    a = HH(a, b, c, d, x[k + 1], S31, 0xa4beea44)
    d = HH(d, a, b, c, x[k + 4], S32, 0x4bdecfa9)
    c = HH(c, d, a, b, x[k + 7], S33, 0xf6bb4b60)
    b = HH(b, c, d, a, x[k + 10], S34, 0xbebfbc70)
    a = HH(a, b, c, d, x[k + 13], S31, 0x289b7ec6)
    d = HH(d, a, b, c, x[k + 0], S32, 0xeaa127fa)
    c = HH(c, d, a, b, x[k + 3], S33, 0xd4ef3085)
    b = HH(b, c, d, a, x[k + 6], S34, 0x4881d05)
    a = HH(a, b, c, d, x[k + 9], S31, 0xd9d4d039)
    d = HH(d, a, b, c, x[k + 12], S32, 0xe6db99e5)
    c = HH(c, d, a, b, x[k + 15], S33, 0x1fa27cf8)
    b = HH(b, c, d, a, x[k + 2], S34, 0xc4ac5665)
    a = II(a, b, c, d, x[k + 0], S41, 0xf4292244)
    d = II(d, a, b, c, x[k + 7], S42, 0x432aff97)
    c = II(c, d, a, b, x[k + 14], S43, 0xab9423a7)
    b = II(b, c, d, a, x[k + 5], S44, 0xfc93a039)
    a = II(a, b, c, d, x[k + 12], S41, 0x655b59c3)
    d = II(d, a, b, c, x[k + 3], S42, 0x8f0ccc92)
    c = II(c, d, a, b, x[k + 10], S43, 0xffeff47d)
    b = II(b, c, d, a, x[k + 1], S44, 0x85845dd1)
    a = II(a, b, c, d, x[k + 8], S41, 0x6fa87e4f)
    d = II(d, a, b, c, x[k + 15], S42, 0xfe2ce6e0)
    c = II(c, d, a, b, x[k + 6], S43, 0xa3014314)
    b = II(b, c, d, a, x[k + 13], S44, 0x4e0811a1)
    a = II(a, b, c, d, x[k + 4], S41, 0xf7537e82)
    d = II(d, a, b, c, x[k + 11], S42, 0xbd3af235)
    c = II(c, d, a, b, x[k + 2], S43, 0x2ad7d2bb)
    b = II(b, c, d, a, x[k + 9], S44, 0xeb86d391)
    a = addUnsigned(a, AA)
    b = addUnsigned(b, BB)
    c = addUnsigned(c, CC)
    d = addUnsigned(d, DD)
  }
  return (wordToHex(a) + wordToHex(b) + wordToHex(c) + wordToHex(d)).toLowerCase()
}

function randomHex(length: number): string {
  const chars = "0123456789abcdef"
  let result = ""
  for (let i = 0; i < length; i++) {
    result += chars[Math.floor(Math.random() * chars.length)]
  }
  return result
}

function randomAlphanumeric(length: number): string {
  const chars = "0123456789abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ"
  let result = ""
  for (let i = 0; i < length; i++) {
    result += chars[Math.floor(Math.random() * chars.length)]
  }
  return result
}

export function generateMid(): string {
  const seed = Date.now().toString() + randomAlphanumeric(16)
  return md5(seed) + randomHex(8)
}

export function generateDfid(): string {
  return "07" + randomAlphanumeric(22)
}

export function buildKgRf(mid: string): string {
  return randomHex(8) + mid.substring(0, 16).toUpperCase()
}

const HAR_PK_SEND = "AE4A85F012DCFE82844197828C75B6BBEF3014BF664698D20E4380E25C818636C0AF060B337B19A362FCD36F0348C244DA6228983558B2F3B17D3FB89BA87C34DB807FC599D079186B97D65434653C700AC58655CE393D0E04EBAAFF97721C65A9347ED64EEB2C09DF4411A5FDF61ECAD2222718ADC00C0D97B2C2A778401185"

const HAR_SEED_SEND = "OULxVH22uVomhH3r"
const HAR_CTMS_SEND = "1785630148917"

export const HAR_CLIENTTIME_SEND = "1785630148"

const HAR_PK_LOGIN = "2850025932C495A4CF1FE35F2D9B5A668008CA9D373D69F87C603724EF1339167652E075618A302880D4B491F296CE560AB2AD294F819D0292A73349AEE59A2DAD781C222596D449985317A12309242B36B3AFD1EABCF1F6D1616E5C81C788E3EC6525F844BF276DE16869F50A99576EB36456042CF8A14F77706E90A2B4EE69"
const HAR_SEED_LOGIN = "gtub5Qcgol11RDDn"
const HAR_CTMS_LOGIN = "1785630158391"

export const HAR_CLIENTTIME_LOGIN = "1785630158"

export function buildSendCrypto(mobile: string) {
  const plaintext = JSON.stringify({ country_code: "+86", mobile })
  const { key, iv } = deriveParamsAesKeyIv(HAR_SEED_SEND)
  const params = toHexUpper(aesCbcEncryptAscii(plaintext, key, iv))
  log.debug("device", "buildSendCrypto: 明文=", plaintext, "params=", params.slice(0, 32), "…")
  return {
    pk: HAR_PK_SEND,
    params,
    clienttime_ms: HAR_CTMS_SEND,
    mobile,
  }
}

export function deriveParamsAesKeyIv(seed16: string): { key: string; iv: string } {
  const key = md5(seed16)
  return { key, iv: key.slice(16) }
}

export const DEFAULT_DEV = "iPhone13,2"

const T2_AES_KEY = "4e89c3bcd34332f41bad6904d466337f"
const T2_AES_IV = "1bad6904d466337f"
const T1_AES_KEY = "9b816d99baea1fd61a750cea4f98482b"
const T1_AES_IV = "1a750cea4f98482b"

export function codeT1(clienttimeMs: number): string {
  const pt = `|${clienttimeMs - 1}`
  return toHexLower(aesCbcEncryptAscii(pt, T1_AES_KEY, T1_AES_IV))
}

export function codeT2(
  mid: string,
  clienttimeMs: number,
  dev: string = DEFAULT_DEV
): string {
  const h = md5(mid)
  const pt = `${h}|${h}|${h}|${dev}|${clienttimeMs}`
  return toHexLower(aesCbcEncryptAscii(pt, T2_AES_KEY, T2_AES_IV))
}

export function codeT2Base64(
  mid: string,
  clienttimeMs: number,
  dev: string = DEFAULT_DEV
): string {
  const hex = codeT2(mid, clienttimeMs, dev)
  const bytes = hexToBytes(hex)
  const b64chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
  let out = ""
  for (let i = 0; i < bytes.length; i += 3) {
    const a = bytes[i]
    const b = i + 1 < bytes.length ? bytes[i + 1] : 0
    const c = i + 2 < bytes.length ? bytes[i + 2] : 0
    out += b64chars[a >> 2]
    out += b64chars[((a & 3) << 4) | (b >> 4)]
    out += i + 1 < bytes.length ? b64chars[((b & 15) << 2) | (c >> 6)] : "="
    out += i + 2 < bytes.length ? b64chars[c & 63] : "="
  }
  return out
}

export function buildLoginCrypto(
  mid: string,
  mobile: string,
  code: string,
  _clienttimeMs: number | string = HAR_CTMS_LOGIN,
  dev: string = DEFAULT_DEV
) {

  const ctmsNum = Number(HAR_CTMS_LOGIN)
  const plaintext = JSON.stringify({ country_code: "+86", mobile, code })
  const { key, iv } = deriveParamsAesKeyIv(HAR_SEED_LOGIN)
  const params = toHexUpper(aesCbcEncryptAscii(plaintext, key, iv))
  log.debug("device", "buildLoginCrypto: 明文=", plaintext, "params=", params.slice(0, 32), "…", "t1/t2 基于 ctms=", ctmsNum + 170)
  return {
    pk: HAR_PK_LOGIN,
    params,
    t1: codeT1(ctmsNum + 170),
    t2: codeT2(mid, ctmsNum + 170, dev),
    clienttime_ms: HAR_CTMS_LOGIN,
    mobile,
  }
}

export function midTokenP(mid: string, clienttime: number): string {
  return md5(`p_${mid}_${clienttime}`)
}

export function decryptLoginToken(
  secuParams: string,
  seed16: string = HAR_SEED_LOGIN
): string | null {
  const { key, iv } = deriveParamsAesKeyIv(seed16)
  try {
    const ct = hexToBytes(secuParams)
    const pt = aesCbcDecryptAscii(ct, key, iv)
    const text = new TextDecoder().decode(pt)
    log.debug("device", "secu_params 解密明文:", text.slice(0, 120))
    const m = text.match(/"token"\s*:\s*"([0-9a-fA-F]{32,})"/)
    return m ? m[1] : null
  } catch (e) {
    log.error("device", "secu_params 解密异常:", e)
    return null
  }
}

function hexToBytes(hex: string): Uint8Array {
  const clean = hex.length % 2 === 0 ? hex : `0${hex}`
  const out = new Uint8Array(clean.length / 2)
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

export function trackerKey(
  hash: string,
  mid: string,
  userid: string
): string {
  return md5(hash.toLowerCase() + "4f9a4970f2b8e8e484234ca9750eae8f" + "3114" + mid + userid)
}
