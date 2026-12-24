export function haptic(intensity = 0.5, sharpness = 0.5): void {
  try {
    Haptics.transient(intensity, sharpness).catch(() => {})
  } catch {

  }
}
