import { logError } from "./logger"

const FILE_NAME = "hongguo-device.json"

export interface DeviceIdentity {
  deviceId: string
  iid: string
}

let cached: DeviceIdentity | null = null
let lastRotateAt = 0

function filePath(): string {
  return `${FileManager.appGroupDocumentsDirectory}/${FILE_NAME}`
}

function randomDigits(length: number): string {
  let out = String(1 + Math.floor(Math.random() * 9))
  while (out.length < length) out += String(Math.floor(Math.random() * 10))
  return out
}

function createIdentity(): DeviceIdentity {
  return { deviceId: randomDigits(19), iid: randomDigits(19) }
}

function persist(identity: DeviceIdentity): void {
  try {
    FileManager.writeAsStringSync(filePath(), JSON.stringify(identity))
  } catch (error) {

    logError("device", "保存设备身份失败:", error)
  }
}

function isValid(value: unknown): value is DeviceIdentity {
  if (!value || typeof value !== "object") return false
  const identity = value as DeviceIdentity
  return /^\d{10,20}$/.test(identity.deviceId ?? "") && /^\d{10,20}$/.test(identity.iid ?? "")
}

export function getDeviceIdentity(): DeviceIdentity {
  if (cached) return cached

  const path = filePath()
  if (FileManager.existsSync(path)) {
    try {
      const parsed = JSON.parse(FileManager.readAsStringSync(path)) as unknown
      if (isValid(parsed)) {
        cached = parsed
        return cached
      }
    } catch (error) {
      logError("device", "读取设备身份失败，将重新生成:", error)
    }
  }

  cached = createIdentity()
  persist(cached)
  return cached
}

export function rotateDeviceIdentity(): DeviceIdentity {
  const now = Date.now()
  if (cached && now - lastRotateAt < 2000) return cached

  cached = createIdentity()
  lastRotateAt = now
  persist(cached)
  return cached
}
