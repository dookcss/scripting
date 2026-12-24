import { Path } from "scripting"
import { log } from "../logging/logger"

const KEYS = {
  session: "kuw_session",
  quality: "kuw_quality",
  storageLocation: "kuw_storage_location",
  volume: "kuw_volume",
  mixWithOthers: "kuw_mix_with_others",
  overrideToSpeaker: "kuw_override_to_speaker",
  cacheEnabled: "kuw_cache_enabled",
  debugLog: "kuw_debug_log",
  prewarmEnabled: "kuw_prewarm_enabled",
} as const

export type StorageLocation = "appGroup" | "iCloud"
export type MusicQuality = "128" | "320" | "high" | "flac"

class Settings {
  getQuality(): MusicQuality {
    const q = (Storage.get<MusicQuality>(KEYS.quality) ?? "320") as MusicQuality
    log.debug("settings", "getQuality=", q)
    return q
  }

  setQuality(quality: MusicQuality) {
    log.info("settings", "setQuality=", quality)
    Storage.set(KEYS.quality, quality)
  }

  getStorageLocation(): StorageLocation {
    return (Storage.get<StorageLocation>(KEYS.storageLocation) ?? "appGroup") as StorageLocation
  }

  setStorageLocation(location: StorageLocation) {
    Storage.set(KEYS.storageLocation, location)
  }

  getBasePath(): string {
    const location = this.getStorageLocation()
    return location === "iCloud"
      ? Path.join(FileManager.iCloudDocumentsDirectory, "Scripting KUW")
      : Path.join(FileManager.appGroupDocumentsDirectory, "Scripting KUW")
  }

  getVolume(): number {
    return Storage.get<number>(KEYS.volume) ?? 1.0
  }

  setVolume(value: number) {
    Storage.set(KEYS.volume, Math.max(0, Math.min(1.0, value)))
  }

  getMixWithOthers(): boolean {
    return Storage.get<boolean>(KEYS.mixWithOthers) ?? false
  }

  setMixWithOthers(value: boolean) {
    Storage.set(KEYS.mixWithOthers, value)
  }

  getOverrideToSpeaker(): boolean {
    return Storage.get<boolean>(KEYS.overrideToSpeaker) ?? false
  }

  setOverrideToSpeaker(value: boolean) {
    Storage.set(KEYS.overrideToSpeaker, value)
  }

  getCacheEnabled(): boolean {
    return Storage.get<boolean>(KEYS.cacheEnabled) ?? true
  }

  setCacheEnabled(value: boolean) {
    Storage.set(KEYS.cacheEnabled, value)
  }

  getDebugLog(): boolean {
    return Storage.get<boolean>(KEYS.debugLog) ?? true
  }

  setDebugLog(value: boolean) {
    Storage.set(KEYS.debugLog, value)
  }

  getPrewarmEnabled(): boolean {
    return Storage.get<boolean>(KEYS.prewarmEnabled) ?? true
  }

  setPrewarmEnabled(value: boolean) {
    Storage.set(KEYS.prewarmEnabled, value)
  }
}

export const settings = new Settings()
