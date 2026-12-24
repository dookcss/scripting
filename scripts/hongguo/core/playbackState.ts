let pipPlaybackActive = false
let retainedPlayer: AVPlayer | null = null

export function setPipPlaybackActive(active: boolean): void {
  pipPlaybackActive = active
  if (!active && retainedPlayer) {
    try {
      retainedPlayer.dispose()
    } catch {}
    retainedPlayer = null
  }
}

export function isPipPlaybackActive(): boolean {
  return pipPlaybackActive
}

export function retainPipPlayer(player: AVPlayer): void {
  if (retainedPlayer && retainedPlayer !== player) {
    try {
      retainedPlayer.dispose()
    } catch {}
  }
  retainedPlayer = player
}

export function releaseRetainedPlayer(): void {
  if (retainedPlayer) {
    try {
      retainedPlayer.dispose()
    } catch {}
    retainedPlayer = null
  }
  pipPlaybackActive = false
}
