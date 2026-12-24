export interface PlayerSourceEvents {
  ready(source: PlayerSource): void
  status(source: PlayerSource, status: TimeControlStatus): void
  ended(source: PlayerSource): void
  error(source: PlayerSource, message: string): void
}

export class PlayerSource {
  readonly player: AVPlayer
  loaded = false
  ready = false
  private disposed = false
  private failed = false

  constructor(events: PlayerSourceEvents) {
    const player = new AVPlayer()
    this.player = player
    try {
      player.onReadyToPlay = () => {
        if (!this.isLive || !this.loaded) return
        this.ready = true
        events.ready(this)
      }
      player.onTimeControlStatusChanged = status => {
        if (this.isLive && this.loaded) events.status(this, status)
      }
      player.onEnded = () => {
        if (!this.isLive || !this.loaded) return
        this.loaded = false
        this.ready = false
        events.ended(this)
      }
      player.onError = message => {
        if (!this.isLive) return
        this.failed = true
        this.loaded = false
        this.ready = false
        events.error(this, message)
      }
    } catch (error) {
      this.dispose()
      throw error
    }
  }

  private get isLive(): boolean {
    return !this.disposed && !this.failed
  }

  load(url: string): boolean {
    if (!this.isLive) return false

    this.loaded = true
    try {
      if (!this.player.setSource(url)) {
        this.loaded = false
        this.ready = false
      }
      return this.loaded && this.isLive
    } catch (error) {
      this.loaded = false
      this.ready = false
      this.failed = true
      throw error
    }
  }

  dispose(): void {
    if (this.disposed) return
    this.disposed = true
    this.loaded = false
    this.ready = false
    try {
      this.player.pause()
    } finally {
      this.player.dispose()
    }
  }
}
