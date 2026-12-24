export function normalizeText(value: string): string {
  return value
    .replace(/\r\n?/g, "\n")

    .replace(/\u2029/g, "\n\n")
    .replace(/[\u2028\u0085]/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
}
