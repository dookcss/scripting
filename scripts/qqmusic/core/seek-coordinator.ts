export const UNPAIRED_SEEK_COMMIT_DELAY_MS = 180

export const EDIT_MOVE_THRESHOLD_SECONDS = 0.5

const VALUE_EPSILON = 1e-6

export interface SeekObservableAdapter {
  getValue: () => number
  setValue: (value: number) => void
}

export interface SeekCoordinatorHandlers {

  onScrub: (value: number, crossedSecond: boolean) => void

  onCommitSeek: (target: number) => number

  onSeekingChanged: (seeking: boolean) => void

  onCancelSeek?: () => void
}

export function normalizeProgressValue(value: number): number {
  if (!Number.isFinite(value) || value <= 0) return 0
  return value === 0 ? 0 : value
}

export function clampSliderProgress(currentTime: number, duration: number): number {
  const max = Number.isFinite(duration) && duration > 0 ? duration : 1
  const safe = normalizeProgressValue(currentTime)
  return Math.min(safe, max)
}

export class SeekCoordinator {
  private expectedProgrammaticValue: number | null = null
  private lastSyncedValue: number
  private editBaseline = 0
  private dragValue: number
  private editing = false
  private seeking = false
  private hasDraggedInEdit = false
  private lastScrubSecond = -1
  private unpairedTimer: ReturnType<typeof setTimeout> | null = null
  private disposed = false

  constructor(
    private readonly adapter: SeekObservableAdapter,
    private readonly handlers: SeekCoordinatorHandlers,
  ) {
    const initial = normalizeProgressValue(adapter.getValue())
    this.lastSyncedValue = initial
    this.dragValue = initial
  }

  get isSeeking(): boolean {
    return this.seeking
  }

  get currentTarget(): number {
    return this.dragValue
  }

  syncFromPlayer(timeSeconds: number): void {
    if (this.disposed || this.seeking) return
    this.writeObservableProgrammatic(timeSeconds)
  }

  reset(timeSeconds: number): void {
    if (this.disposed) return
    this.clearUnpairedTimer()
    this.editing = false
    this.hasDraggedInEdit = false
    this.lastScrubSecond = -1
    const safe = normalizeProgressValue(timeSeconds)
    this.editBaseline = safe
    this.dragValue = safe
    this.setSeeking(false)
    this.writeObservableProgrammatic(safe)
  }

  handleObservableChange(nextValue: number): void {
    if (this.disposed) return
    const normalized = normalizeProgressValue(nextValue)

    if (this.expectedProgrammaticValue !== null) {
      const expected = this.expectedProgrammaticValue
      this.expectedProgrammaticValue = null
      if (Object.is(normalized, expected) || Math.abs(normalized - expected) <= VALUE_EPSILON) {
        return
      }
    }

    if (!this.editing && !this.seeking && Math.abs(normalized - this.lastSyncedValue) <= VALUE_EPSILON) {
      return
    }

    this.handleUserScrub(normalized)
  }

  handleEditingChanged(editing: boolean): void {
    if (this.disposed) return
    if (editing) {
      this.clearUnpairedTimer()
      this.editing = true
      if (!this.hasDraggedInEdit) {
        this.editBaseline = this.lastSyncedValue
        const currentObs = normalizeProgressValue(this.adapter.getValue())
        this.dragValue = currentObs
        this.lastScrubSecond = Math.floor(currentObs)
      }
      this.setSeeking(true)
      return
    }

    const didDrag = this.hasDraggedInEdit
    const target = normalizeProgressValue(this.adapter.getValue())
    const baseline = this.editBaseline
    this.dragValue = target

    if (didDrag || Math.abs(target - baseline) > EDIT_MOVE_THRESHOLD_SECONDS) {
      this.commit(target)
      return
    }

    this.clearUnpairedTimer()
    this.editing = false
    this.hasDraggedInEdit = false
    this.lastScrubSecond = -1
    this.setSeeking(false)
    this.handlers.onCancelSeek?.()
  }

  dispose(): void {
    this.disposed = true
    this.clearUnpairedTimer()
    this.expectedProgrammaticValue = null
  }

  private handleUserScrub(value: number): void {
    this.hasDraggedInEdit = true
    this.dragValue = value
    this.setSeeking(true)

    const second = Math.floor(value)
    const crossedSecond = second !== this.lastScrubSecond
    if (crossedSecond) {
      this.lastScrubSecond = second
    }
    this.handlers.onScrub(value, crossedSecond)

    if (!this.editing) {
      this.clearUnpairedTimer()
      this.unpairedTimer = setTimeout(() => {
        this.unpairedTimer = null
        if (!this.disposed && !this.editing && this.seeking) {
          this.commit(this.dragValue)
        }
      }, UNPAIRED_SEEK_COMMIT_DELAY_MS)
    }
  }

  private commit(target: number): void {
    this.clearUnpairedTimer()
    this.editing = false
    this.hasDraggedInEdit = false
    this.lastScrubSecond = -1
    this.setSeeking(false)
    const resolved = normalizeProgressValue(this.handlers.onCommitSeek(target))
    this.writeObservableProgrammatic(resolved)
  }

  private writeObservableProgrammatic(value: number): void {
    const normalized = normalizeProgressValue(value)
    this.lastSyncedValue = normalized
    if (Object.is(this.adapter.getValue(), normalized)) return
    this.expectedProgrammaticValue = normalized
    this.adapter.setValue(normalized)
  }

  private setSeeking(next: boolean): void {
    if (this.seeking === next) return
    this.seeking = next
    this.handlers.onSeekingChanged(next)
  }

  private clearUnpairedTimer(): void {
    if (this.unpairedTimer !== null) {
      clearTimeout(this.unpairedTimer)
      this.unpairedTimer = null
    }
  }
}
