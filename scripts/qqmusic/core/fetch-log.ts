import { createLogger, newTraceId } from "./logger"
const log = createLogger("network")

export async function loggedFetch<Response extends { status: number }>(
  perform: () => Promise<Response>,
  options: { endpoint: string; method?: string; traceId?: string; quiet?: boolean },
): Promise<Response> {
  const startedAt = Date.now()
  const fields = { requestId: newTraceId("net"), traceId: options.traceId, endpoint: options.endpoint, method: options.method ?? "GET" }
  if (!options.quiet) log.event("debug", "fetch.started", fields)
  try {
    const response = await perform()
    if (!options.quiet || response.status >= 400) log.event(response.status >= 400 ? "warn" : "debug", "fetch.headers_received", {
      ...fields, status: response.status, elapsedMs: Date.now() - startedAt,
    })
    return response
  } catch (error) {
    log.event("warn", "fetch.failed", { ...fields, elapsedMs: Date.now() - startedAt, error })
    throw error
  }
}
