import { useEffect, useState } from "scripting"
import { acquireRemoteImage, peekRemoteImage } from "../core/image"

export function useRemoteImage(url: string): UIImage | null {
  const [image, setImage] = useState<UIImage | null>(() => peekRemoteImage(url))

  useEffect(() => {
    if (!url) {
      setImage(prev => (prev === null ? prev : null))
      return
    }

    const cached = peekRemoteImage(url)
    if (cached) {
      setImage(prev => (prev === cached ? prev : cached))
      return
    }

    let alive = true
    setImage(prev => (prev === null ? prev : null))

    const handle = acquireRemoteImage(url)
    handle.promise
      .then(result => {
        if (alive) setImage(prev => (prev === result ? prev : result))
      })
      .catch(() => {
        if (alive) setImage(prev => (prev === null ? prev : null))
      })

    return () => {
      alive = false
      handle.release()
    }
  }, [url])

  return image
}
