import { Script } from "scripting"

let visible = true
const listeners = new Set<(visible: boolean) => void>()

if (Script.env === "home_screen") {
  Script.onHomeTabEvent((event) => {
    const next = event !== "deselected"
    if (next === visible) return
    visible = next
    for (const fn of listeners) fn(next)
  })
}

export function isHomeTabVisible(): boolean {
  return visible
}

export function onHomeTabVisibilityChange(
  listener: (visible: boolean) => void,
): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}
