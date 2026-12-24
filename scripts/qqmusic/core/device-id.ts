import { createLogger } from "./logger"

const log = createLogger("device-id")

const STORAGE_KEY_DEVICE_ID = "qqmusic.deviceId"
const STORAGE_KEY_QIMEI36 = "qqmusic.qimei36"

let cachedDeviceId = ""
let cachedQimei36 = ""

function randomHex(length: number): string {
  const chars = "0123456789abcdef"
  let out = ""
  for (let i = 0; i < length; i++) {
    out += chars[Math.floor(Math.random() * 16)]
  }
  return out
}

function readStorage(key: string): string {
  try {
    if (typeof Storage !== "undefined" && typeof Storage.get === "function") {
      const value = Storage.get<string>(key)
      return typeof value === "string" ? value.trim() : ""
    }
  } catch (error) {
    log.warn(`读取设备标识失败：${String(error)}`)
  }
  return ""
}

function writeStorage(key: string, value: string): void {
  try {
    if (typeof Storage !== "undefined" && typeof Storage.set === "function") {
      Storage.set(key, value)
    }
  } catch (error) {
    log.warn(`保存设备标识失败：${String(error)}`)
  }
}

export function getDeviceId(): string {
  if (cachedDeviceId) return cachedDeviceId
  const existing = readStorage(STORAGE_KEY_DEVICE_ID)
  if (/^[0-9a-fA-F]{32,40}$/.test(existing)) {
    cachedDeviceId = existing.toLowerCase()
    return cachedDeviceId
  }
  const generated = randomHex(32)
  cachedDeviceId = generated
  writeStorage(STORAGE_KEY_DEVICE_ID, generated)
  log.info("已生成并持久化设备标识")
  return generated
}

export function getQimei36(): string {
  if (cachedQimei36) return cachedQimei36
  const existing = readStorage(STORAGE_KEY_QIMEI36)
  if (/^[0-9a-fA-F]{32,36}$/.test(existing)) {
    cachedQimei36 = existing.toLowerCase()
    return cachedQimei36
  }
  const generated = randomHex(36)
  cachedQimei36 = generated
  writeStorage(STORAGE_KEY_QIMEI36, generated)
  return generated
}
