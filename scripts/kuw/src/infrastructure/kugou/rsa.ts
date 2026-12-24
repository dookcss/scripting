export const SERVER_RSA_MODULUS_HEX =
  "b0d43a5a6e422d30c414e1a330803ac2f4604de8d84f08d87445d6a7e77053338fe344e46c69751bde4d1f629108c24ece03054d37a0bd419b75786e8620b26180afdd4409500c7b7a18d49942cc3614ca6c3e696f94aa824f84d8433aac58622999331634c8fbb3fa11147aeeaf2f79d620c676c1f077a91c444cc443a7a529"

export const DEVICE_RSA_MODULUS_HEX =
  "c4231830a2eb5fc2827170641e79d80fec51bda9a22e4b4ab37d1f205a4ae44d928cda25879f66a3429051663312a127faf8a246bdaaf63918417e90d7c95b5908aa6a2d0f852e4a6770294a548ac1c2fe8f1f252fb826f4ac86ab9a00e7ce47d002a56e7c4b51eb889acc60ca6adbc9f72e81f4d31b1dd7464805264530ab1d"

export const RSA_PUBLIC_EXPONENT = 0x10001n

function modPow(base: bigint, exp: bigint, mod: bigint): bigint {
  let result = 1n
  let b = base % mod
  let e = exp
  while (e > 0n) {
    if (e & 1n) result = (result * b) % mod
    b = (b * b) % mod
    e >>= 1n
  }
  return result
}

function encodeUtf8Ascii(text: string): Uint8Array {
  const out = new Uint8Array(text.length)
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i) & 0xff
  return out
}

function randomNonZero(length: number): Uint8Array {
  const out = new Uint8Array(length)
  for (let i = 0; i < length; i++) {
    let b = 0
    while (b === 0) b = (Math.random() * 256) | 0
    out[i] = b
  }
  return out
}

export function rsaPkcs1Encrypt(
  message: Uint8Array | string,
  modulusHex: string = SERVER_RSA_MODULUS_HEX,
  exponent: bigint = RSA_PUBLIC_EXPONENT
): Uint8Array {
  const msg = typeof message === "string" ? encodeUtf8Ascii(message) : message
  const n = BigInt(`0x${modulusHex}`)

  let k = Math.ceil(modulusHex.length / 2)

  if (k < 128) k = 128

  if (msg.length > k - 11) {
    throw new Error(`RSA message too long: ${msg.length} > ${k - 11}`)
  }

  const psLen = k - msg.length - 3
  const em = new Uint8Array(k)
  em[0] = 0x00
  em[1] = 0x02
  const ps = randomNonZero(psLen)
  em.set(ps, 2)
  em[2 + psLen] = 0x00
  em.set(msg, 3 + psLen)

  let mHex = ""
  for (let i = 0; i < em.length; i++) mHex += em[i].toString(16).padStart(2, "0")
  const m = BigInt(`0x${mHex}`)
  const c = modPow(m, exponent, n)
  let cHex = c.toString(16)
  if (cHex.length % 2) cHex = "0" + cHex

  while (cHex.length < k * 2) cHex = "0" + cHex

  const out = new Uint8Array(k)
  for (let i = 0; i < k; i++) {
    out[i] = parseInt(cHex.slice(i * 2, i * 2 + 2), 16)
  }
  return out
}

export function rsaEncryptToHexUpper(
  message: Uint8Array | string,
  modulusHex: string = SERVER_RSA_MODULUS_HEX
): string {
  const ct = rsaPkcs1Encrypt(message, modulusHex)
  return Array.from(ct)
    .map((b) => b.toString(16).padStart(2, "0").toUpperCase())
    .join("")
}
