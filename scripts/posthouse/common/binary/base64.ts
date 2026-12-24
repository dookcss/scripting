const CHUNK_SIZE = 8 * 1024

export function bytesToBase64(bytes: Uint8Array): string {
  if (bytes.byteLength === 0) return ""

  let binary = ""
  for (let offset = 0; offset < bytes.length; offset += CHUNK_SIZE) {
    const chunk = bytes.subarray(offset, offset + CHUNK_SIZE)
    let chunkText = ""
    for (let index = 0; index < chunk.length; index++) {
      chunkText += String.fromCharCode(chunk[index])
    }
    binary += chunkText
  }
  return btoa(binary)
}

export function base64ToBytes(base64: string): Uint8Array {
  if (!base64) return new Uint8Array(0)

  const binary = atob(base64)
  const bytes = new Uint8Array(binary.length)
  for (let index = 0; index < binary.length; index++) {
    bytes[index] = binary.charCodeAt(index)
  }
  return bytes
}

export function extractFileName(path: string): string {
  const segments = path.split(/[/\\]/)
  return segments[segments.length - 1] || path
}
