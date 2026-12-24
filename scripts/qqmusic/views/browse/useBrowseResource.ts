import { useCallback, useEffect, useRef, useState } from "scripting"
import { CookieJar } from "../../core/cookie"
import { createLogger } from "../../core/logger"
import { isLoginExpiredError } from "../request-feedback"

export type BrowseFailure = "expired" | "request"

const log = createLogger("browse")

type BrowseLoader<T> = (jar: CookieJar) => Promise<T>

export function useBrowseResource<T>(load: BrowseLoader<T>, enabled = true) {
  const [value, setValue] = useState<T | null>(null)
  const [pending, setPending] = useState(enabled)
  const [failure, setFailure] = useState<BrowseFailure | null>(null)
  const [revision, setRevision] = useState(0)
  const generation = useRef(0)
  const nextLoader = useRef<BrowseLoader<T> | null>(null)

  const reload = useCallback((override?: BrowseLoader<T>) => {
    nextLoader.current = typeof override === "function" ? override : null
    generation.current += 1
    setPending(true)
    setFailure(null)
    setRevision(previous => previous + 1)
  }, [])

  useEffect(() => {
    if (!enabled) return
    const request = ++generation.current
    const jar = CookieJar.load()
    const loader = nextLoader.current ?? load
    nextLoader.current = null
    const ownsRequest = () => generation.current === request
    setPending(true)
    setFailure(null)

    void loader(jar)
      .then(result => {
        if (ownsRequest() && jar.isCurrentSession()) setValue(result)
      })
      .catch(error => {
        if (!ownsRequest() || !jar.isCurrentSession()) return
        log.event("warn", "browse.request_failed", { error })
        setFailure(isLoginExpiredError(error) ? "expired" : "request")
      })
      .finally(() => {
        if (ownsRequest()) setPending(false)
      })

    return () => {
      if (ownsRequest()) generation.current += 1
    }
  }, [enabled, load, revision])

  return { value, pending: enabled && pending, failure: enabled ? failure : null, reload }
}
