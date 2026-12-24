export type RequestGuard = {

  issue: () => number

  isCurrent: (token: number) => boolean

  invalidate: () => void
}

export function createRequestGuard(): RequestGuard {
  let sequence = 0
  let active = 0

  return {
    issue() {
      sequence += 1
      active = sequence
      return sequence
    },
    isCurrent(token: number) {
      return token === active
    },
    invalidate() {
      sequence += 1
      active = sequence
    },
  }
}
