const INSTANCE_KEY = "ql.instance.heartbeat"
const STALE_MS = 15_000
const HEARTBEAT_MS = 5_000

type InstanceMarker = {
  instanceId: string
  at: number
}

export type SingleInstanceHandle = {
  release(): void
}

export function acquireSingleInstance(): SingleInstanceHandle | null {
  const now = Date.now()
  const marker = Storage.get<InstanceMarker>(INSTANCE_KEY)
  if (marker && now - marker.at < STALE_MS) {
    return null
  }

  const instanceId = Math.random().toString(36).slice(2) + Date.now().toString(36)
  Storage.set(INSTANCE_KEY, { instanceId, at: now })

  let timer: ReturnType<typeof setTimeout> | null = null
  let released = false

  function beat() {
    if (released) return
    const cur = Storage.get<InstanceMarker>(INSTANCE_KEY)
    if (!cur || cur.instanceId !== instanceId) {
      released = true
      timer = null
      return
    }
    Storage.set(INSTANCE_KEY, { instanceId, at: Date.now() })
    timer = setTimeout(beat, HEARTBEAT_MS)
  }
  timer = setTimeout(beat, HEARTBEAT_MS)

  return {
    release() {
      released = true
      if (timer !== null) clearTimeout(timer)
      const cur = Storage.get<InstanceMarker>(INSTANCE_KEY)
      if (cur && cur.instanceId === instanceId) {
        Storage.remove(INSTANCE_KEY)
      }
    },
  }
}
