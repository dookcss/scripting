import { buildKgRf, codeT2Base64, md5 } from "../device"
import { rsaEncryptToHexUpper, DEVICE_RSA_MODULUS_HEX } from "../rsa"
import { DeviceContext } from "../sign"
import { log } from "../../../core/logging/logger"

export function commonHeaders(ctx: DeviceContext): Record<string, string> {
  return {
    "User-Agent": "kgyouth/5.2.4 (iPhone; iOS 16.6.1; Scale/3.00)",
    "KG-RF": buildKgRf(ctx.mid),
    "KG-THash": "000000011154b814",
    "KG-Rec": "1",
    "KG-RC": "1",
    "KG-RFB": "0",
    "UNI-UserAgent": "iOS16.6.1-Phone12440-1009-0-WiFi",
  }
}

export function midTokenHeaders(ctx: DeviceContext): Record<string, string> {
  return {
    "Content-Type": "application/x-www-form-urlencoded",
    "User-Agent": "kgyouth/5.2.4 (iPhone; iOS 16.6.1; Scale/3.00)",
    Accept: "*/*",
    "Accept-Language": "zh-Hans-CN;q=1, en-CN;q=0.9",
    "KG-RF": buildKgRf(ctx.mid),
    "KG-THash": "00000001115254d4",
    "KG-Rec": "1",
    "KG-RC": "1",
    "KG-RFB": "0",
    "UNI-UserAgent": "iOS16.6.1-Phone12440-1009-0-WiFi",
  }
}

export function loginFormHeaders(ctx: DeviceContext): Record<string, string> {
  return {
    "Content-Type": "application/x-www-form-urlencoded",
    "User-Agent": "IPhone-12440-User_Regist",
    Accept: "*/*",
    "Accept-Language": "zh-Hans-CN;q=1, en-CN;q=0.9",
    "KG-RF": buildKgRf(ctx.mid),
    "KG-THash": "000000011154b814",
    "KG-Rec": "1",
    "KG-RC": "1",
    "KG-RFB": "0",
    "UNI-UserAgent": "iOS16.6.1-Phone12440-1009-0-WiFi",
  }
}

export function zlibCompress(text: string): Uint8Array {
  log.debug("api", "zlib 压缩: 输入", text.length, "字节")

  const input = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) input[i] = text.charCodeAt(i) & 0xff

  const level = 6
  const windowBits = 15
  const memLevel = 8
  const strategy = 0

  let a = 1
  let b = 0
  for (let i = 0; i < input.length; i++) {
    a = (a + input[i]) % 65521
    b = (b + a) % 65521
  }
  const adler = ((b << 16) | a) >>> 0

  const blocks: number[] = []
  let remaining = input.length
  let offset = 0
  while (remaining > 0) {
    const len = Math.min(remaining, 65535)
    const bfinal = remaining <= 65535 ? 1 : 0
    blocks.push(bfinal)
    blocks.push(len & 0xff)
    blocks.push((len >> 8) & 0xff)
    blocks.push((~len) & 0xff)
    blocks.push(((~len) >> 8) & 0xff)
    for (let i = 0; i < len; i++) blocks.push(input[offset + i])
    offset += len
    remaining -= len
  }

  const out = new Uint8Array(2 + blocks.length + 4)
  out[0] = 0x78
  out[1] = 0x9c
  for (let i = 0; i < blocks.length; i++) out[2 + i] = blocks[i]
  const ad = new DataView(new ArrayBuffer(4))
  ad.setUint32(0, adler, false)
  out[out.length - 4] = ad.getUint8(0)
  out[out.length - 3] = ad.getUint8(1)
  out[out.length - 2] = ad.getUint8(2)
  out[out.length - 1] = ad.getUint8(3)

  void level, windowBits, memLevel, strategy
  log.debug("api", "zlib 压缩完成:", out.length, "字节")
  return out
}

export function cloudlistHeaders(ctx: DeviceContext): Record<string, string> {
  return {
    ...commonHeaders(ctx),
    "User-Agent": "IPhone-12440-CloudPlayList",
    "KG-DEVID": cloudlistDevId(ctx),
    "KG-CLIENTTIMEMS": String(Date.now()),
    "KG-THash": "0000000111514880",
  }
}

export function decodeBase64(s: string): string {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/="
  let output = ""
  let i = 0
  s = s.replace(/[^A-Za-z0-9+/=]/g, "")
  while (i < s.length) {
    const enc1 = chars.indexOf(s.charAt(i++))
    const enc2 = chars.indexOf(s.charAt(i++))
    const enc3 = chars.indexOf(s.charAt(i++))
    const enc4 = chars.indexOf(s.charAt(i++))
    const chr1 = (enc1 << 2) | (enc2 >> 4)
    const chr2 = ((enc2 & 15) << 4) | (enc3 >> 2)
    const chr3 = ((enc3 & 3) << 6) | enc4
    output += String.fromCharCode(chr1)
    if (enc3 !== 64) output += String.fromCharCode(chr2)
    if (enc4 !== 64) output += String.fromCharCode(chr3)
  }
  return output
}

export const CLOUDLIST_SALT = "ovEFNp9SKfiU4IhZHPxpro0nnp0jLiUb"

export function cloudlistBodyKeyIv(clienttime: string): { key: string; iv: string } {
  const h = md5(clienttime.slice(-6))
  return { key: h.slice(0, 16), iv: h.slice(16) }
}

export function cloudlistKeyParam(clienttime: string): string {
  return md5(`3114${CLOUDLIST_SALT}12440${clienttime}`)
}

export function cloudlistPParam(clienttime: string): string {
  return rsaEncryptToHexUpper(`{"aes":"${clienttime.slice(-6)}"}`, DEVICE_RSA_MODULUS_HEX)
}

let cachedDevId: string | null = null

export function cloudlistDevId(ctx: DeviceContext): string {
  if (!cachedDevId) {
    cachedDevId = codeT2Base64(ctx.mid, Date.now())
  }
  return cachedDevId
}

export function base64ToBytes(b64: string): Uint8Array {
  const b64c = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/"
  let clean = b64.replace(/\s/g, "")
  const padding = clean.includes("=") ? 0 : clean.length % 4
  if (padding) clean += "=".repeat(4 - padding)
  const out: number[] = []
  for (let i = 0; i < clean.length; i += 4) {
    const a = b64c.indexOf(clean[i])
    const b = b64c.indexOf(clean[i + 1])
    const c = b64c.indexOf(clean[i + 2])
    const d = b64c.indexOf(clean[i + 3])
    out.push((a << 2) | (b >> 4))
    if (clean[i + 2] !== "=") out.push(((b & 15) << 4) | (c >> 2))
    if (clean[i + 3] !== "=") out.push(((c & 3) << 6) | d)
  }
  return new Uint8Array(out)
}
