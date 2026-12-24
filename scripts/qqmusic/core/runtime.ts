import {
  INSTANCE_HEARTBEAT_MS,
  INSTANCE_TTL_MS,
  LEASE_HEARTBEAT_MS,
  LEASE_TTL_MS,
  MAX_LIVE_INSTANCES,
} from "./config"
import { createLogger } from "./logger"
import { paths } from './paths'
import { migrateRuntimeLayout } from './runtime-layout'

const log = createLogger("runtime")

export type InstanceRole = "primary" | "observer"

interface InstanceRecord {
  protocol: number
  id: string
  startedAt: number
  heartbeatAt: number
}

interface ClaimKey {
  epoch: number
  instanceId: string
}

interface AcquireRecord extends ClaimKey {
  protocol: number
  acquiredAt: number
}

interface ClaimRecord extends AcquireRecord {
  heartbeatAt: number
}

interface AcquireSnapshot {
  latest: ClaimKey | null
  records: ClaimKey[]
}

interface InstanceSnapshot {
  live: InstanceRecord[]
  unresolved: number
}

type LeaseLostListener = (holderId: string | null) => void

const PROTOCOL_VERSION = 2
const INSTANCE_PREFIX = "instance-v2-"
const ACQUIRE_PREFIX = "acquire-v2-"
const CLAIM_PREFIX = "claim-v2-"
const ACQUIRE_NAME_PATTERN = /^acquire-v2-([1-9][0-9]*)-(i[a-z0-9]+)\.json$/
const CLAIM_NAME_PATTERN = /^claim-v2-([1-9][0-9]*)-(i[a-z0-9]+)\.json$/

const STALE_RECORD_GC_MS = 3_600_000
const INSTANCE_ID = `i${Date.now().toString(36)}${Math.random().toString(36).slice(2)}${Math.random().toString(36).slice(2)}`

let role: InstanceRole = "primary"
let holdingLease = false
let ownClaim: AcquireRecord | null = null
let maxObservedEpoch = 0
let instanceTimer: ReturnType<typeof setInterval> | null = null
let leaseTimer: ReturnType<typeof setInterval> | null = null
let started = false
let startedAt = Date.now()
let lastInstanceBeatAt = 0
let lastRoleCheckAt = 0
let dirEnsured = false
let warnedWriteFailure = false

const leaseLostListeners = new Set<LeaseLostListener>()

function instancePath(id: string): string {
  return `${paths.runtimeDirectory}/${INSTANCE_PREFIX}${id}.json`
}

function acquirePath(key: ClaimKey): string {
  return `${paths.runtimeDirectory}/${ACQUIRE_PREFIX}${key.epoch}-${key.instanceId}.json`
}

function claimPath(key: ClaimKey): string {
  return `${paths.runtimeDirectory}/${CLAIM_PREFIX}${key.epoch}-${key.instanceId}.json`
}

function ensureDirectory(): void {
  if (dirEnsured) return
  if (!FileManager.existsSync(paths.runtimeDirectory)) {
    FileManager.createDirectorySync(paths.runtimeDirectory, true)
  }
  dirEnsured = true
}

function readNames(): string[] | null {
  try {
    ensureDirectory()
    return FileManager.readDirectorySync(paths.runtimeDirectory)
  } catch (error) {
    dirEnsured = false
    log.warn(`读取运行时目录失败：${String(error)}`)
    return null
  }
}

function readJSON(path: string, options: { missingIsExpected?: boolean } = {}): unknown {
  try {
    if (options.missingIsExpected && !FileManager.existsSync(path)) return null
    return JSON.parse(FileManager.readAsStringSync(path))
  } catch (error) {
    if (options.missingIsExpected) {
      try {

        if (!FileManager.existsSync(path)) return null
      } catch (checkError) {
        log.warn(`确认 ${path.split("/").pop()} 状态失败：${String(checkError)}`)
      }
    }

    log.warn(`读取 ${path.split("/").pop()} 失败：${String(error)}`)
    return null
  }
}

function writeJSON(path: string, value: unknown): boolean {
  try {
    ensureDirectory()
    FileManager.writeAsStringSync(path, JSON.stringify(value))
    return true
  } catch (error) {
    dirEnsured = false
    if (!warnedWriteFailure) {
      warnedWriteFailure = true
      log.warn(`写入运行时状态失败：${String(error)}`)
    }
    return false
  }
}

function removeQuietly(path: string): void {
  try {
    if (FileManager.existsSync(path)) FileManager.removeSync(path)
  } catch (error) {
    log.warn(`清理 ${path.split("/").pop()} 失败：${String(error)}`)
  }
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
}

function isTimestamp(value: unknown): value is number {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0
}

function isFresh(heartbeatAt: number, ttl: number, now: number): boolean {
  return heartbeatAt <= now && now - heartbeatAt <= ttl
}

function isInstanceRecord(value: unknown, id: string): value is InstanceRecord {
  return isObject(value) && value.protocol === PROTOCOL_VERSION && value.id === id &&
    isTimestamp(value.startedAt) && isTimestamp(value.heartbeatAt) && value.heartbeatAt >= value.startedAt
}

function isAcquireRecord(value: unknown, key: ClaimKey): value is AcquireRecord {
  return isObject(value) && value.protocol === PROTOCOL_VERSION &&
    value.epoch === key.epoch && value.instanceId === key.instanceId && isTimestamp(value.acquiredAt)
}

function isClaimRecord(value: unknown, acquire: AcquireRecord): value is ClaimRecord {
  return isAcquireRecord(value, acquire) && value.acquiredAt === acquire.acquiredAt &&
    "heartbeatAt" in value && isTimestamp(value.heartbeatAt) && value.heartbeatAt >= value.acquiredAt
}

function compareKeys(left: ClaimKey, right: ClaimKey): number {
  if (left.epoch !== right.epoch) return left.epoch < right.epoch ? -1 : 1
  if (left.instanceId === right.instanceId) return 0
  return left.instanceId < right.instanceId ? -1 : 1
}

function matchesKey(left: ClaimKey | null, right: ClaimKey | null): boolean {
  return left !== null && right !== null && compareKeys(left, right) === 0
}

function collectAcquires(): AcquireSnapshot | null {
  const names = readNames()
  if (!names) return null
  const records: ClaimKey[] = []
  let latest: ClaimKey | null = null

  for (const name of names) {
    if (!name.startsWith(ACQUIRE_PREFIX)) continue
    const match = ACQUIRE_NAME_PATTERN.exec(name)
    const epoch = match ? Number(match[1]) : NaN
    if (!match || !Number.isSafeInteger(epoch)) {
      log.warn(`无法判定 acquire 优先级：${name}`)
      return null
    }
    const key = { epoch, instanceId: match[2] }
    records.push(key)
    if (!latest || compareKeys(key, latest) > 0) latest = key
  }

  if (latest) maxObservedEpoch = Math.max(maxObservedEpoch, latest.epoch)
  return { latest, records }
}

function collectLiveInstances(now: number): InstanceSnapshot | null {
  const names = readNames()
  if (!names) return null
  const live: InstanceRecord[] = []
  let unresolved = 0

  for (const name of names) {
    if (!name.startsWith(INSTANCE_PREFIX) || !name.endsWith(".json")) continue
    const id = name.slice(INSTANCE_PREFIX.length, -5)
    const record = readJSON(instancePath(id))
    if (!isInstanceRecord(record, id)) {
      unresolved++
      continue
    }
    if (isFresh(record.heartbeatAt, INSTANCE_TTL_MS, now)) live.push(record)
  }

  live.sort((left, right) => left.startedAt - right.startedAt ||
    (left.id === right.id ? 0 : left.id < right.id ? -1 : 1))
  return { live, unresolved }
}

function readWinner(): AcquireRecord | null {
  const snapshot = collectAcquires()
  if (!snapshot?.latest) return null
  const key = snapshot.latest
  const acquire = readJSON(acquirePath(key))
  if (!isAcquireRecord(acquire, key)) return null

  const claim = readJSON(claimPath(key), { missingIsExpected: true })
  if (!isClaimRecord(claim, acquire)) return null
  const now = Date.now()
  let instanceHeartbeatAt: number
  if (key.instanceId === INSTANCE_ID && started && isFresh(lastInstanceBeatAt, INSTANCE_TTL_MS, now)) {
    instanceHeartbeatAt = lastInstanceBeatAt
  } else {
    const instance = readJSON(instancePath(key.instanceId), { missingIsExpected: true })
    if (!isInstanceRecord(instance, key.instanceId)) return null
    instanceHeartbeatAt = instance.heartbeatAt
  }

  const confirmed = collectAcquires()
  if (!matchesKey(confirmed?.latest ?? null, key)) return null
  const checkNow = Date.now()
  if (!isFresh(claim.heartbeatAt, LEASE_TTL_MS, checkNow) ||
      !isFresh(instanceHeartbeatAt, INSTANCE_TTL_MS, checkNow)) return null
  return acquire
}

function withdrawOwnClaim(): void {
  const claim = ownClaim
  holdingLease = false
  ownClaim = null
  if (claim) removeQuietly(claimPath(claim))
}

function notifyLeaseLost(holderId: string | null): void {

  withdrawOwnClaim()
  log.event("info", "lease.lost", { instanceId: INSTANCE_ID, holderId })
  for (const listener of [...leaseLostListeners]) {
    try {
      listener(holderId)
    } catch (error) {
      log.warn(`播放权丢失回调异常：${String(error)}`)
    }
  }
}

function reconcileRole(): void {
  if (!started || role === "observer") return
  const snapshot = collectLiveInstances(Date.now())
  lastRoleCheckAt = Date.now()
  const index = snapshot?.live.findIndex(item => item.id === INSTANCE_ID) ?? -1
  const capacity = MAX_LIVE_INSTANCES - (snapshot?.unresolved ?? MAX_LIVE_INSTANCES)
  if (index >= 0 && index < capacity) return
  role = "observer"
  log.warn("实例登记不可确认或超出并发上限，本窗口进入只读模式")
  if (holdingLease) notifyLeaseLost(null)
}

function synchronizeOwnership(): boolean {

  if (started && role !== "observer" && Date.now() - lastRoleCheckAt >= INSTANCE_HEARTBEAT_MS) {
    reconcileRole()
  }
  if (!started || role === "observer" || !holdingLease || !ownClaim) return false
  const winner = readWinner()
  if (matchesKey(winner, ownClaim)) return true
  notifyLeaseLost(winner?.instanceId ?? null)
  return false
}

function writeInstanceBeat(now: number): boolean {
  const ok = writeJSON(instancePath(INSTANCE_ID), {
    protocol: PROTOCOL_VERSION,
    id: INSTANCE_ID,
    startedAt,
    heartbeatAt: now,
  } satisfies InstanceRecord)
  if (ok) lastInstanceBeatAt = now
  return ok
}

function pruneStaleRuntimeFiles(): void {
  const names = readNames()
  if (!names || names.length <= MAX_LIVE_INSTANCES * 2) return
  const latest = collectAcquires()?.latest ?? null
  const now = Date.now()

  for (const name of names) {
    if (name.startsWith(INSTANCE_PREFIX) && name.endsWith(".json")) {
      const id = name.slice(INSTANCE_PREFIX.length, -5)
      if (id === INSTANCE_ID || (latest && id === latest.instanceId)) continue
      const record = readJSON(`${paths.runtimeDirectory}/${name}`, { missingIsExpected: true })
      if (isInstanceRecord(record, id) && now - record.heartbeatAt > STALE_RECORD_GC_MS) {
        removeQuietly(`${paths.runtimeDirectory}/${name}`)
      }
      continue
    }
    if (name.startsWith(CLAIM_PREFIX) && name.endsWith(".json")) {
      const match = CLAIM_NAME_PATTERN.exec(name)
      const epoch = match ? Number(match[1]) : NaN
      if (!match || !Number.isSafeInteger(epoch)) continue
      const key: ClaimKey = { epoch, instanceId: match[2] }
      if (latest && compareKeys(key, latest) >= 0) continue
      const raw = readJSON(`${paths.runtimeDirectory}/${name}`, { missingIsExpected: true })
      if (isObject(raw) && isTimestamp(raw.heartbeatAt) && now - raw.heartbeatAt > STALE_RECORD_GC_MS) {
        removeQuietly(`${paths.runtimeDirectory}/${name}`)
      }
    }
  }
}

function instanceHeartbeat(): void {
  if (!started) return
  if (!writeInstanceBeat(Date.now())) {
    role = "observer"
    if (holdingLease) notifyLeaseLost(null)
    return
  }
  reconcileRole()
}

function pruneAcquires(records: ClaimKey[], barrier: ClaimKey): void {
  for (const key of records) {
    if (compareKeys(key, barrier) < 0) removeQuietly(acquirePath(key))
  }
}

function continuePlayback(): boolean {
  if (!synchronizeOwnership() || !ownClaim) return false
  const claim = ownClaim
  if (!writeJSON(claimPath(claim), { ...claim, heartbeatAt: Date.now() } satisfies ClaimRecord)) {
    notifyLeaseLost(null)
    return false
  }

  const confirmed = collectAcquires()
  if (!matchesKey(confirmed?.latest ?? null, claim)) {
    notifyLeaseLost(confirmed?.latest?.instanceId ?? null)
    return false
  }
  return true
}

export const Runtime = {
  get instanceId(): string {
    return INSTANCE_ID
  },

  get role(): InstanceRole {
    reconcileRole()
    return role
  },

  get canPlay(): boolean {
    reconcileRole()
    return started && role === "primary"
  },

  liveInstanceCount(): number {
    const snapshot = collectLiveInstances(Date.now())
    return snapshot ? snapshot.live.length + snapshot.unresolved : MAX_LIVE_INSTANCES
  },

  get isObserver(): boolean {
    reconcileRole()
    return role === "observer"
  },

  start(): InstanceRole {
    if (started) return Runtime.role
    migrateRuntimeLayout()
    dirEnsured = false
    lastRoleCheckAt = 0
    lastInstanceBeatAt = 0
    started = true
    startedAt = Date.now()
    pruneStaleRuntimeFiles()
    role = writeInstanceBeat(startedAt) ? "primary" : "observer"
    reconcileRole()
    log.event("info", "runtime.started", { instanceId: INSTANCE_ID, role, liveCount: Runtime.liveInstanceCount() })
    instanceTimer = setInterval(instanceHeartbeat, INSTANCE_HEARTBEAT_MS)
    leaseTimer = setInterval(() => { continuePlayback() }, LEASE_HEARTBEAT_MS)
    return role
  },

  stop(): void {
    if (!started) return
    log.event("info", "runtime.stopped", { instanceId: INSTANCE_ID })
    started = false
    lastInstanceBeatAt = 0
    lastRoleCheckAt = 0
    if (instanceTimer !== null) {
      clearInterval(instanceTimer)
      instanceTimer = null
    }
    if (leaseTimer !== null) {
      clearInterval(leaseTimer)
      leaseTimer = null
    }
    withdrawOwnClaim()
    removeQuietly(instancePath(INSTANCE_ID))
  },

  acquirePlayback(): boolean {
    if (!Runtime.canPlay) return false
    const snapshot = collectAcquires()
    if (!snapshot || maxObservedEpoch >= Number.MAX_SAFE_INTEGER) {
      if (holdingLease) notifyLeaseLost(null)
      return false
    }
    const previous = ownClaim
    const wasHolding = holdingLease
    withdrawOwnClaim()
    const acquire: AcquireRecord = {
      protocol: PROTOCOL_VERSION,
      epoch: ++maxObservedEpoch,
      instanceId: INSTANCE_ID,
      acquiredAt: Date.now(),
    }
    ownClaim = acquire

    if (!writeJSON(acquirePath(acquire), acquire)) {
      withdrawOwnClaim()
      if (wasHolding) notifyLeaseLost(null)
      return false
    }
    pruneAcquires(snapshot.records, acquire)
    const wroteClaim = writeJSON(claimPath(acquire), {
      ...acquire,
      heartbeatAt: Date.now(),
    } satisfies ClaimRecord)
    const winner = wroteClaim ? readWinner() : null
    if (!matchesKey(winner, acquire)) {
      withdrawOwnClaim()
      if (wasHolding) notifyLeaseLost(winner?.instanceId ?? null)
      return false
    }
    holdingLease = true
    log.event("debug", "lease.acquired", { instanceId: INSTANCE_ID, epoch: acquire.epoch, previousEpoch: previous?.epoch })
    return true
  },

  continuePlayback,

  get isPlaybackOwner(): boolean {
    return synchronizeOwnership()
  },

  releasePlayback(): void {
    if (ownClaim) log.event("debug", "lease.released", { instanceId: INSTANCE_ID, epoch: ownClaim.epoch })
    withdrawOwnClaim()
  },

  playbackOwnerId(): string | null {
    const winner = readWinner()
    if (holdingLease && !matchesKey(winner, ownClaim)) notifyLeaseLost(winner?.instanceId ?? null)
    return winner?.instanceId ?? null
  },

  onPlaybackLost(listener: LeaseLostListener): () => void {
    leaseLostListeners.add(listener)
    return () => {
      leaseLostListeners.delete(listener)
    }
  },
}
