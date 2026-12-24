export type PlaybackMode = "sequence" | "repeatAll" | "shuffle" | "repeatOne"

export interface PlayQueueOptions {

  skipDisliked?: boolean

  randomStart?: boolean
}

export type NextSongReason = "auto" | "manual" | "disliked" | "retry"

export interface QueueSongEntry {
  songId?: number | string
}

export function pickInitialQueueIndex<T extends QueueSongEntry>(
  songs: readonly T[],
  startIndex: number,
  options: PlayQueueOptions | undefined,
  isSongDisliked: (song: T) => boolean,
  randomFn: () => number = Math.random,
): number {
  if (!songs.length) return -1
  const clampedStart = Math.max(0, Math.min(startIndex, songs.length - 1))

  if (!options?.skipDisliked) {
    if (options?.randomStart) {
      return Math.floor(randomFn() * songs.length)
    }
    return clampedStart
  }

  if (options.randomStart) {
    const playable: number[] = []
    for (let i = 0; i < songs.length; i++) {
      if (!isSongDisliked(songs[i])) playable.push(i)
    }
    if (!playable.length) return -1
    return playable[Math.floor(randomFn() * playable.length)]
  }

  for (let offset = 0; offset < songs.length; offset++) {
    const idx = (clampedStart + offset) % songs.length
    if (!isSongDisliked(songs[idx])) return idx
  }
  return -1
}

export function hasPlayablePrevious<T extends QueueSongEntry>(
  queue: readonly T[],
  queueIndex: number,
  mode: PlaybackMode,
  shuffleHistory: readonly number[],
  isSongDisliked: (song: T) => boolean,
): boolean {
  if (queueIndex < 0 || queueIndex >= queue.length || queue.length === 0) return false

  if (mode === "shuffle") {
    for (let i = shuffleHistory.length - 1; i >= 0; i--) {
      const idx = shuffleHistory[i]
      if (idx >= 0 && idx < queue.length && !isSongDisliked(queue[idx])) {
        return true
      }
    }
    return false
  }

  if (mode === "repeatAll") {
    if (queue.length <= 1) return false
    for (let step = 1; step < queue.length; step++) {
      const idx = (queueIndex - step + queue.length) % queue.length
      if (!isSongDisliked(queue[idx])) return true
    }
    return false
  }

  for (let i = queueIndex - 1; i >= 0; i--) {
    if (!isSongDisliked(queue[i])) return true
  }
  return false
}

export function findPreviousPlayableIndex<T extends QueueSongEntry>(
  queue: readonly T[],
  queueIndex: number,
  mode: PlaybackMode,
  shuffleHistory: readonly number[],
  isSongDisliked: (song: T) => boolean,
): { index: number; nextShuffleHistory: number[] } {
  if (queueIndex < 0 || queueIndex >= queue.length || queue.length === 0) {
    return { index: -1, nextShuffleHistory: [...shuffleHistory] }
  }

  if (mode === "shuffle") {
    const nextHistory = [...shuffleHistory]
    while (nextHistory.length > 0) {
      const candidate = nextHistory.pop()!
      if (candidate >= 0 && candidate < queue.length && !isSongDisliked(queue[candidate])) {
        return { index: candidate, nextShuffleHistory: nextHistory }
      }
    }
    return { index: -1, nextShuffleHistory: [] }
  }

  if (mode === "repeatAll") {
    if (queue.length <= 1) return { index: -1, nextShuffleHistory: [...shuffleHistory] }
    for (let step = 1; step < queue.length; step++) {
      const idx = (queueIndex - step + queue.length) % queue.length
      if (!isSongDisliked(queue[idx])) {
        return { index: idx, nextShuffleHistory: [...shuffleHistory] }
      }
    }
    return { index: -1, nextShuffleHistory: [...shuffleHistory] }
  }

  for (let i = queueIndex - 1; i >= 0; i--) {
    if (!isSongDisliked(queue[i])) {
      return { index: i, nextShuffleHistory: [...shuffleHistory] }
    }
  }
  return { index: -1, nextShuffleHistory: [...shuffleHistory] }
}

export function hasPlayableNext<T extends QueueSongEntry>(
  queue: readonly T[],
  queueIndex: number,
  mode: PlaybackMode,
  isSongDisliked: (song: T) => boolean,
): boolean {
  if (queueIndex < 0 || queueIndex >= queue.length || queue.length === 0) return false

  if (mode === "repeatOne") {
    if (!isSongDisliked(queue[queueIndex])) return true
    return queue.some((song, idx) => idx !== queueIndex && !isSongDisliked(song))
  }

  if (mode === "repeatAll") {
    return queue.some(song => !isSongDisliked(song))
  }

  if (mode === "shuffle") {
    return queue.some((song, idx) => idx !== queueIndex && !isSongDisliked(song))
  }

  for (let i = queueIndex + 1; i < queue.length; i++) {
    if (!isSongDisliked(queue[i])) return true
  }
  return false
}

export function findNextPlayableIndex<T extends QueueSongEntry>(
  queue: readonly T[],
  queueIndex: number,
  mode: PlaybackMode,
  reason: NextSongReason,
  isSongDisliked: (song: T) => boolean,
  randomFn: () => number = Math.random,
): number {
  if (queueIndex < 0 || queueIndex >= queue.length || queue.length === 0) return -1

  const allowStayOnCurrent = reason === "auto" || reason === "manual"

  if (mode === "repeatOne") {
    if (allowStayOnCurrent && !isSongDisliked(queue[queueIndex])) {
      return queueIndex
    }
    for (let step = 1; step < queue.length; step++) {
      const idx = (queueIndex + step) % queue.length
      if (!isSongDisliked(queue[idx])) return idx
    }
    return -1
  }

  if (mode === "shuffle") {
    const playable: number[] = []
    for (let i = 0; i < queue.length; i++) {
      if (i !== queueIndex && !isSongDisliked(queue[i])) playable.push(i)
    }
    if (!playable.length) return -1
    return playable[Math.floor(randomFn() * playable.length)]
  }

  if (mode === "sequence") {
    for (let i = queueIndex + 1; i < queue.length; i++) {
      if (!isSongDisliked(queue[i])) return i
    }
    return -1
  }

  const maxStep = allowStayOnCurrent ? queue.length : queue.length - 1
  for (let step = 1; step <= maxStep; step++) {
    const idx = (queueIndex + step) % queue.length
    if (!isSongDisliked(queue[idx])) return idx
  }
  return -1
}
