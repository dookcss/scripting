import { Path } from "scripting"
import { log } from "../../core/logging/logger"

const TAG = "session_store"

const SESSION_SHARED = { shared: true } as const
const BUS_DIR_NAME = "Scripting KUW"
const BUS_SUBDIR = "session-bus"

let busDirReady = false

function busDir(): string {
  return Path.join(FileManager.appGroupDocumentsDirectory, BUS_DIR_NAME, BUS_SUBDIR)
}

function busPath(key: string): string {
  const safe = key.replace(/[^a-zA-Z0-9._-]/g, "_")
  return Path.join(busDir(), `${safe}.json`)
}

function ensureBusDirSync(): void {
  if (busDirReady) return
  try {
    void FileManager.createDirectory(busDir(), true).then(() => {
      busDirReady = true
    })
  } catch (e) {
    log.warn(TAG, "创建 bus 目录失败:", e)
  }
}

function readFileJson<T>(key: string): T | null {
  try {
    ensureBusDirSync()
    const path = busPath(key)
    const text = FileManager.readAsStringSync(path, "utf8")
    if (!text) return null
    return JSON.parse(text) as T
  } catch (e) {
    log.warn(TAG, "readFileJson 失败:", key, e)
    return null
  }
}

function writeFileJson(key: string, value: unknown): boolean {
  try {
    ensureBusDirSync()
    const path = busPath(key)
    const text = JSON.stringify(value)
    try {
      FileManager.writeAsStringSync(path, text, "utf8")
      busDirReady = true
      return true
    } catch (e) {
      log.warn(TAG, "writeAsStringSync 失败，改走异步:", key, e)
      void FileManager.createDirectory(busDir(), true)
        .then(() => FileManager.writeAsString(path, text, "utf8"))
        .then(() => {
          busDirReady = true
        })
        .catch((e2) => {
          log.error(TAG, "异步写入失败:", key, e2)
        })
      void FileManager.writeAsString(path, text, "utf8")
      return true
    }
  } catch (e) {
    log.error(TAG, "writeFileJson 失败:", key, e)
    return false
  }
}

function removeFileJson(key: string): void {
  try {
    const path = busPath(key)
    void FileManager.remove(path)
  } catch (e) {
    log.warn(TAG, "removeFileJson 失败:", key, e)
  }
}

function storageSet<T>(key: string, value: T): void {
  try {
    Storage.set(key, value, SESSION_SHARED)
  } catch (e) {
    log.warn(TAG, "Storage.set(shared) 失败:", key, e)
  }
  try {
    Storage.set(key, value)
  } catch (e) {
    log.warn(TAG, "Storage.set 失败:", key, e)
  }
}

function storageGet<T>(key: string): T | null {
  try {
    const shared = Storage.get<T>(key, SESSION_SHARED)
    if (shared != null) return shared
  } catch (e) {
    log.warn(TAG, "Storage.get(shared) 失败:", key, e)
  }
  try {
    return Storage.get<T>(key)
  } catch (e) {
    log.warn(TAG, "Storage.get 失败:", key, e)
    return null
  }
}

function storageRemove(key: string): void {
  try {
    Storage.remove(key, SESSION_SHARED)
  } catch (e) {
    log.warn(TAG, "Storage.remove(shared) 失败:", key, e)
  }
  try {
    Storage.remove(key)
  } catch (e) {
    log.warn(TAG, "Storage.remove 失败:", key, e)
  }
}

export function sessionSet<T>(key: string, value: T): boolean {
  log.debug(TAG, "sessionSet:", key)
  const ok = writeFileJson(key, value)
  storageSet(key, value)
  return ok
}

export function sessionGet<T>(key: string): T | null {
  log.debug(TAG, "sessionGet:", key)
  const fromFile = readFileJson<T>(key)
  if (fromFile != null) return fromFile

  const fromStorage = storageGet<T>(key)
  if (fromStorage != null) {
    writeFileJson(key, fromStorage)
    return fromStorage
  }
  log.debug(TAG, "sessionGet 未命中:", key)
  return null
}

export function sessionRemove(key: string): void {
  log.debug(TAG, "sessionRemove:", key)
  removeFileJson(key)
  storageRemove(key)
}

export function sessionBusPath(key: string): string {
  return busPath(key)
}
