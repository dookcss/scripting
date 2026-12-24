import { useEffect, useMemo, useState } from "scripting"
import {
  getAccessTotal, getZoneSetting, listAccessRank, listSecurityEvents,
  setZonePaused, updateZoneSetting,
  type AccessDimension, type AccessRankItem, type SecurityEvent,
} from "../API"

export type TimeWindow = 24 | 168 | 720

export const TIME_WINDOW_OPTIONS: Array<{ tag: string; label: string; hours: TimeWindow }> = [
  { tag: "24h", label: "24 小时", hours: 24 },
  { tag: "7d", label: "7 天", hours: 168 },
  { tag: "30d", label: "30 天", hours: 720 },
]

export function hoursOfWindow(tag: string): TimeWindow {
  return TIME_WINDOW_OPTIONS.find(o => o.tag === tag)?.hours ?? 24
}

export interface ZoneTrafficState {
  events: SecurityEvent[]
  eventsLoading: boolean
  eventsError: string
  countries: AccessRankItem[]
  countriesLoading: boolean
  countriesError: string
  rank: AccessRankItem[]
  rankLoading: boolean
  rankError: string
  totalRequests: number
  reload: () => void
}

export function useZoneTraffic(zoneId: string, hours: TimeWindow, dimension: AccessDimension): ZoneTrafficState {
  const [events, setEvents] = useState<SecurityEvent[]>([])
  const [eventsLoading, setEventsLoading] = useState(true)
  const [eventsError, setEventsError] = useState("")

  const [countries, setCountries] = useState<AccessRankItem[]>([])
  const [countriesLoading, setCountriesLoading] = useState(true)
  const [countriesError, setCountriesError] = useState("")

  const [rank, setRank] = useState<AccessRankItem[]>([])
  const [rankLoading, setRankLoading] = useState(true)
  const [rankError, setRankError] = useState("")

  const [totalRequests, setTotalRequests] = useState(0)
  const [reloadTick, setReloadTick] = useState(0)

  useEffect(() => {
    let cancelled = false
    setEventsLoading(true)
    listSecurityEvents(zoneId, hours, 60)
      .then(list => {
        if (cancelled) return
        setEvents(list)
        setEventsError("")
      })
      .catch(e => {
        if (cancelled) return
        setEventsError(e instanceof Error ? e.message : String(e))
      })
      .finally(() => {
        if (!cancelled) setEventsLoading(false)
      })
    return () => { cancelled = true }
  }, [zoneId, hours, reloadTick])

  useEffect(() => {
    let cancelled = false
    setCountriesLoading(true)
    listAccessRank(zoneId, "country", hours, 10)
      .then(list => {
        if (cancelled) return
        setCountries(list)
        setCountriesError("")
      })
      .catch(e => {
        if (cancelled) return
        setCountriesError(e instanceof Error ? e.message : String(e))
      })
      .finally(() => {
        if (!cancelled) setCountriesLoading(false)
      })
    return () => { cancelled = true }
  }, [zoneId, hours, reloadTick])

  useEffect(() => {
    if (dimension === "country") return
    let cancelled = false
    setRankLoading(true)
    listAccessRank(zoneId, dimension, hours, 10)
      .then(list => {
        if (cancelled) return
        setRank(list)
        setRankError("")
      })
      .catch(e => {
        if (cancelled) return
        setRankError(e instanceof Error ? e.message : String(e))
      })
      .finally(() => {
        if (!cancelled) setRankLoading(false)
      })
    return () => { cancelled = true }
  }, [zoneId, hours, dimension, reloadTick])

  useEffect(() => {
    let cancelled = false
    getAccessTotal(zoneId, hours)
      .then(n => {
        if (!cancelled) setTotalRequests(n)
      })
      .catch(() => {
        if (!cancelled) setTotalRequests(0)
      })
    return () => { cancelled = true }
  }, [zoneId, hours, reloadTick])

  const topCountries = useMemo(() => countries.slice(0, 8), [countries])
  const effectiveRank = dimension === "country" ? countries : rank
  const effectiveRankLoading = dimension === "country" ? countriesLoading : rankLoading
  const effectiveRankError = dimension === "country" ? countriesError : rankError

  return {
    events,
    eventsLoading,
    eventsError,
    countries: topCountries,
    countriesLoading,
    countriesError,
    rank: effectiveRank,
    rankLoading: effectiveRankLoading,
    rankError: effectiveRankError,
    totalRequests,
    reload: () => setReloadTick(t => t + 1),
  }
}

const DEFAULT_SECURITY_LEVEL = "medium"

export interface ZoneOperationsState {
  securityLevel: string
  developmentMode: string
  developmentRemaining: number
  paused: boolean
  loading: boolean
  savingKey: string
  error: string
  setUnderAttack: (on: boolean) => Promise<void>
  setDevelopmentMode: (on: boolean) => Promise<void>
  setPaused: (paused: boolean) => Promise<void>
  reload: () => void
}

export function useZoneOperations(
  zoneId: string,
  initialPaused: boolean,
  onPausedChange?: (paused: boolean) => void,
): ZoneOperationsState {
  const [securityLevel, setSecurityLevel] = useState(DEFAULT_SECURITY_LEVEL)
  const [developmentMode, setDevelopmentModeState] = useState("off")
  const [developmentRemaining, setDevelopmentRemaining] = useState(0)
  const [paused, setPausedState] = useState(initialPaused)
  const [loading, setLoading] = useState(true)
  const [savingKey, setSavingKey] = useState("")
  const [error, setError] = useState("")
  const [reloadTick, setReloadTick] = useState(0)

  useEffect(() => {
    setPausedState(initialPaused)
  }, [initialPaused])

  useEffect(() => {
    let cancelled = false
    setLoading(true)
    setError("")
    Promise.allSettled([
      getZoneSetting(zoneId, "security_level"),
      getZoneSetting(zoneId, "development_mode"),
    ]).then(results => {
      if (cancelled) return
      const [levelRes, devRes] = results
      if (levelRes.status === "fulfilled") {
        setSecurityLevel(String(levelRes.value?.value ?? DEFAULT_SECURITY_LEVEL))
      }
      if (devRes.status === "fulfilled") {
        setDevelopmentModeState(String(devRes.value?.value ?? "off"))
        setDevelopmentRemaining(Number(devRes.value?.time_remaining ?? 0))
      }
      const firstRejected = results.find(r => r.status === "rejected") as PromiseRejectedResult | undefined
      if (firstRejected) {
        const reason = firstRejected.reason
        setError(reason instanceof Error ? reason.message : String(reason))
      }
    }).finally(() => {
      if (!cancelled) setLoading(false)
    })
    return () => { cancelled = true }
  }, [zoneId, reloadTick])

  async function setUnderAttack(on: boolean) {
    if (savingKey) return
    const previous = securityLevel
    const nextValue = on ? "under_attack" : (previous === "under_attack" ? DEFAULT_SECURITY_LEVEL : previous)
    setSecurityLevel(nextValue)
    setSavingKey("security")
    setError("")
    try {
      const result = await updateZoneSetting(zoneId, "security_level", nextValue)
      setSecurityLevel(String(result?.value ?? nextValue))
    } catch (e) {
      setSecurityLevel(previous)
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSavingKey("")
    }
  }

  async function setDevelopmentMode(on: boolean) {
    if (savingKey) return
    const previous = developmentMode
    const nextValue = on ? "on" : "off"
    setDevelopmentModeState(nextValue)
    setDevelopmentRemaining(on ? 3 * 3600 : 0)
    setSavingKey("development")
    setError("")
    try {
      const result = await updateZoneSetting(zoneId, "development_mode", nextValue)
      setDevelopmentModeState(String(result?.value ?? nextValue))
      setDevelopmentRemaining(Number(result?.time_remaining ?? (on ? 3 * 3600 : 0)))
    } catch (e) {
      setDevelopmentModeState(previous)
      setDevelopmentRemaining(0)
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSavingKey("")
    }
  }

  async function setPaused(next: boolean) {
    if (savingKey) return
    const previous = paused
    setPausedState(next)
    setSavingKey("paused")
    setError("")
    try {
      const zone = await setZonePaused(zoneId, next)
      const resolved = Boolean(zone?.paused ?? next)
      setPausedState(resolved)
      onPausedChange?.(resolved)
    } catch (e) {
      setPausedState(previous)
      setError(e instanceof Error ? e.message : String(e))
    } finally {
      setSavingKey("")
    }
  }

  return {
    securityLevel,
    developmentMode,
    developmentRemaining,
    paused,
    loading,
    savingKey,
    error,
    setUnderAttack,
    setDevelopmentMode,
    setPaused,
    reload: () => setReloadTick(t => t + 1),
  }
}
