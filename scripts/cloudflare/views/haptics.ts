function fireTransient(intensity: number, sharpness: number): void {
  try {
    if (typeof Haptics === "undefined" || !Haptics.supportsHaptics) return
    void Haptics.transient(intensity, sharpness).catch(() => {})
  } catch {

  }
}

export function hapticSelect(): void {
  fireTransient(0.45, 0.55)
}

export function hapticSuccess(): void {
  fireTransient(0.75, 0.85)
}

export function hapticWarning(): void {
  fireTransient(0.9, 0.35)
}
