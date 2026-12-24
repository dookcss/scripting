export type QueueMode = "sequential" | "shuffle" | "repeat-one" | "repeat-all"

export function nextQueueIndex(
  currentIndex: number,
  queueLength: number,
  mode: QueueMode,
  random: () => number = Math.random,
): number {
  if (queueLength <= 0) return -1
  if (mode === "shuffle") return nextShuffleIndex(currentIndex, queueLength, random)
  return (Math.max(-1, currentIndex) + 1) % queueLength
}

export function previousQueueIndex(
  currentIndex: number,
  queueLength: number,
  mode: QueueMode,
  random: () => number = Math.random,
): number {
  if (queueLength <= 0) return -1
  if (mode === "shuffle") return nextShuffleIndex(currentIndex, queueLength, random)
  return (Math.max(0, currentIndex) - 1 + queueLength) % queueLength
}

function nextShuffleIndex(
  currentIndex: number,
  queueLength: number,
  random: () => number,
): number {
  if (queueLength <= 1) return 0
  if (currentIndex < 0 || currentIndex >= queueLength) {
    return Math.floor(random() * queueLength)
  }
  let next = Math.floor(random() * queueLength)
  let guard = 0
  while (next === currentIndex && guard < 8) {
    next = Math.floor(random() * queueLength)
    guard++
  }
  return next
}
