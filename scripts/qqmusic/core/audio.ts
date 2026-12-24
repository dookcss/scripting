import { STORAGE_KEY_MIX_WITH_OTHERS } from "./config"
import { createLogger } from "./logger"

const log = createLogger("audio")

const AUDIO_SESSION_WARM_TTL_MS = 120_000
let sessionReady = false
let lastActivatedAt = 0
let activatingPromise: Promise<void> | null = null

export function isMixWithOthersEnabled(): boolean {
  return Storage.get<boolean>(STORAGE_KEY_MIX_WITH_OTHERS) === true
}

export async function setMixWithOthersEnabled(enabled: boolean): Promise<void> {
  Storage.set(STORAGE_KEY_MIX_WITH_OTHERS, enabled)
  sessionReady = false
  lastActivatedAt = 0
  await activateAudioSession(true)
}

export function invalidateAudioSession(): void {
  sessionReady = false
  lastActivatedAt = 0
}

function categoryOptions(): AudioSessionCategoryOptions[] {
  return isMixWithOthersEnabled() ? ["mixWithOthers"] : []
}

export async function activateAudioSession(force = false, traceId?: string): Promise<void> {
  const now = Date.now()
  if (!force && sessionReady && now - lastActivatedAt < AUDIO_SESSION_WARM_TTL_MS) return
  if (activatingPromise) return activatingPromise

  const startedAt = now
  let task!: Promise<void>
  task = (async () => {
    try {
      await SharedAudioSession.setCategory("playback", categoryOptions())
      await SharedAudioSession.setActive(true)
      sessionReady = true
      lastActivatedAt = Date.now()
      log.event("debug", "audio.activated", { traceId, elapsedMs: Date.now() - startedAt })
    } catch (error) {
      sessionReady = false
      lastActivatedAt = 0

      log.event("warn", "audio.activation_failed", { traceId, elapsedMs: Date.now() - startedAt, fallback: "系统默认会话", error })
    } finally {
      if (activatingPromise === task) activatingPromise = null
    }
  })()
  activatingPromise = task
  return task
}
