export const DOUBLE_TAP_WINDOW_MS = 280

export const POST_DOUBLE_COOLDOWN_MS = 400

export interface TapGestureHandlers {

  onSingle: () => void

  onDouble: () => void

  isStillValid?: () => boolean
}

export class TapGesture {
  private timer: ReturnType<typeof setTimeout> | null = null
  private cooldownUntil = 0
  private disposed = false

  constructor(private readonly handlers: TapGestureHandlers) {}

  tap(): "single-pending" | "double" | "ignored" {
    if (this.disposed) return "ignored"

    if (Date.now() < this.cooldownUntil) return "ignored"

    if (this.handlers.isStillValid && !this.handlers.isStillValid()) {
      this.cancelPending()
      return "ignored"
    }

    if (this.timer !== null) {
      this.cancelPending()
      this.cooldownUntil = Date.now() + POST_DOUBLE_COOLDOWN_MS
      this.handlers.onDouble()
      return "double"
    }

    this.timer = setTimeout(() => {
      this.timer = null
      if (this.disposed) return
      if (this.handlers.isStillValid && !this.handlers.isStillValid()) return
      this.handlers.onSingle()
    }, DOUBLE_TAP_WINDOW_MS)

    return "single-pending"
  }

  cancelPending(): void {
    if (this.timer !== null) {
      clearTimeout(this.timer)
      this.timer = null
    }
  }

  hasPending(): boolean {
    return this.timer !== null
  }

  dispose(): void {
    this.disposed = true
    this.cancelPending()
  }
}
