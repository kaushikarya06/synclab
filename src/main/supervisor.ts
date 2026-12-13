/**
 * The process supervisor.
 *
 * A supervisor starts other programs ("children"), watches them, and decides what
 * to do when they die. This is the same job `systemd`, `pm2`, Kubernetes and
 * Erlang's supervisors do, in miniature. The rules it enforces:
 *
 *   - A child must say "ready" within a time limit, or it is killed (start timeout).
 *   - A requested stop is polite first ("shutdown" message), forceful after a grace period.
 *   - An UNEXPECTED exit is a crash. The supervisor restarts the child after a delay that
 *     doubles each time (exponential backoff: 0.5s, 1s, 2s, 4s...), so a child that crashes
 *     instantly cannot spin the CPU.
 *   - After too many crashes in a row it gives up ("failed") instead of restarting forever.
 *   - A child that stays up long enough is considered stable and its crash counter resets.
 *   - Health checks ping the child regularly. A child that stops answering (stuck in a
 *     loop, for example) is killed and restarted even though it never "crashed".
 *
 * This file does not import Electron: the way children are launched is injected
 * (`spawn`), so every rule above is unit-tested with a fake child.
 */
import type { ServiceHealth, ServiceState, ServiceStatus } from '@shared/ipc-contract'
import type { Logger } from './logger'

/** What the supervisor needs from a running child. */
export interface ChildHandle {
  readonly pid: number | undefined
  postMessage(message: unknown): void
  /** Forcefully end the child. */
  kill(): void
  onMessage(listener: (message: unknown) => void): void
  /** `code` is null when the child was killed by a signal. */
  onExit(listener: (code: number | null) => void): void
}

export interface ServiceDef {
  name: string
  description: string
  capabilities: string[]
  /** Automatic restarts allowed in a row before the supervisor gives up. */
  maxRestarts: number
  baseDelayMs: number
  maxDelayMs: number
  /** Running this long without crashing resets the crash counter. */
  stableAfterMs: number
  startTimeoutMs: number
  /** How long a polite stop may take before the child is killed. */
  stopGraceMs: number
  health: { intervalMs: number; timeoutMs: number; maxMisses: number }
}

export interface SupervisorDeps {
  services: ServiceDef[]
  spawn: (def: ServiceDef) => ChildHandle
  log: Logger
  /** Wall-clock time in ms (Date.now). */
  now?: () => number
  /** Monotonic high-resolution time in ms (performance.now): used to measure round trips. */
  mono?: () => number
}

export interface ActionResult {
  ok: boolean
  message: string
}

export interface Supervisor {
  status(): ServiceStatus[]
  subscribe(listener: (services: ServiceStatus[]) => void): () => void
  has(name: string): boolean
  start(name: string): ActionResult
  stop(name: string): Promise<ActionResult>
  restart(name: string): Promise<ActionResult>
  ping(name: string): Promise<ActionResult>
  /** Make the child fail for real (exit with an error code) so the restart logic can be watched. */
  crash(name: string): ActionResult
  /** Make the child's event loop stall so the health check can be watched. */
  hang(name: string, ms?: number): ActionResult
  shutdownAll(): Promise<void>
}

/** Delay before automatic restart number `n` (1-based): base, 2x, 4x... capped. */
export function backoffDelay(n: number, baseMs: number, maxMs: number): number {
  return Math.min(maxMs, baseMs * 2 ** Math.max(0, n - 1))
}

interface PendingPing {
  sentAt: number
  resolve: (result: PingOutcome) => void
  timer: ReturnType<typeof setTimeout>
}

interface PingOutcome {
  ok: boolean
  rttMs: number | null
}

interface Runtime {
  def: ServiceDef
  state: ServiceState
  child: ChildHandle | null
  /** Increases on every spawn so late events from an old child are ignored. */
  generation: number
  pid: number | null
  startedAt: number | null
  health: ServiceHealth
  crashes: number
  consecutive: number
  nextRetryAt: number | null
  lastExit: ServiceStatus['lastExit']
  lastPing: ServiceStatus['lastPing']
  missedPings: number
  killReason: string | null
  retryTimer?: ReturnType<typeof setTimeout>
  startTimer?: ReturnType<typeof setTimeout>
  stableTimer?: ReturnType<typeof setTimeout>
  healthTimer?: ReturnType<typeof setInterval>
  killTimer?: ReturnType<typeof setTimeout>
  pings: Map<number, PendingPing>
  nextPingId: number
  stopWaiters: Array<() => void>
}

export function createSupervisor(deps: SupervisorDeps): Supervisor {
  const { spawn, log } = deps
  const now = deps.now ?? Date.now
  const mono = deps.mono ?? (() => performance.now())
  const runtimes = new Map<string, Runtime>()
  const listeners = new Set<(services: ServiceStatus[]) => void>()
  let closing = false

  for (const def of deps.services) {
    runtimes.set(def.name, {
      def,
      state: 'stopped',
      child: null,
      generation: 0,
      pid: null,
      startedAt: null,
      health: 'unknown',
      crashes: 0,
      consecutive: 0,
      nextRetryAt: null,
      lastExit: null,
      lastPing: null,
      missedPings: 0,
      killReason: null,
      pings: new Map(),
      nextPingId: 1,
      stopWaiters: []
    })
  }

  const toStatus = (rt: Runtime): ServiceStatus => ({
    name: rt.def.name,
    description: rt.def.description,
    capabilities: [...rt.def.capabilities],
    state: rt.state,
    pid: rt.pid,
    startedAt: rt.startedAt,
    health: rt.health,
    crashes: rt.crashes,
    consecutiveCrashes: rt.consecutive,
    maxRestarts: rt.def.maxRestarts,
    nextRetryAt: rt.nextRetryAt,
    lastExit: rt.lastExit ? { ...rt.lastExit } : null,
    lastPing: rt.lastPing ? { ...rt.lastPing } : null
  })

  const status = (): ServiceStatus[] => [...runtimes.values()].map(toStatus)

  function emit(): void {
    const snapshot = status()
    for (const listener of listeners) {
      try {
        listener(snapshot)
      } catch (err) {
        log.error('status listener failed', { message: err instanceof Error ? err.message : String(err) })
      }
    }
  }

  function clearTimers(rt: Runtime): void {
    clearTimeout(rt.retryTimer)
    clearTimeout(rt.startTimer)
    clearTimeout(rt.stableTimer)
    clearInterval(rt.healthTimer)
    clearTimeout(rt.killTimer)
    rt.retryTimer = rt.startTimer = rt.stableTimer = rt.healthTimer = rt.killTimer = undefined
    for (const pending of rt.pings.values()) {
      clearTimeout(pending.timer)
      pending.resolve({ ok: false, rttMs: null })
    }
    rt.pings.clear()
  }

  function isObject(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null
  }

  function launch(rt: Runtime): void {
    rt.generation += 1
    const generation = rt.generation
    rt.state = 'starting'
    rt.health = 'unknown'
    rt.missedPings = 0
    rt.killReason = null
    rt.nextRetryAt = null
    rt.startedAt = null
    rt.lastPing = null // a ping answered by the previous child says nothing about this one
    let child: ChildHandle
    try {
      child = spawn(rt.def)
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      log.error('service failed to launch', { service: rt.def.name, message })
      rt.child = null
      rt.pid = null
      handleExit(rt, generation, null, `could not launch: ${message}`)
      return
    }
    rt.child = child
    rt.pid = child.pid ?? null
    log.info('service launching', { service: rt.def.name, pid: rt.pid, generation })

    child.onMessage((message) => onMessage(rt, generation, message))
    child.onExit((code) => handleExit(rt, generation, code))

    rt.startTimer = setTimeout(() => {
      if (rt.generation !== generation || rt.state !== 'starting') return
      log.error('service did not become ready in time; killing it', {
        service: rt.def.name,
        startTimeoutMs: rt.def.startTimeoutMs
      })
      rt.killReason = 'start timeout'
      child.kill()
    }, rt.def.startTimeoutMs)
    emit()
  }

  function onMessage(rt: Runtime, generation: number, message: unknown): void {
    if (rt.generation !== generation || !isObject(message)) return
    if (message['type'] === 'ready' && rt.state === 'starting') {
      clearTimeout(rt.startTimer)
      rt.pid = rt.child?.pid ?? rt.pid
      rt.state = 'running'
      rt.startedAt = now()
      log.info('service ready', { service: rt.def.name, pid: rt.pid })
      rt.stableTimer = setTimeout(() => {
        if (rt.generation === generation && rt.state === 'running' && rt.consecutive > 0) {
          log.info('service is stable; crash counter reset', { service: rt.def.name })
          rt.consecutive = 0
          emit()
        }
      }, rt.def.stableAfterMs)
      rt.healthTimer = setInterval(() => void healthCheck(rt, generation), rt.def.health.intervalMs)
      emit()
    } else if (message['type'] === 'pong' && typeof message['id'] === 'number') {
      const pending = rt.pings.get(message['id'])
      if (!pending) return // a late answer to a ping we already gave up on
      rt.pings.delete(message['id'])
      clearTimeout(pending.timer)
      const rttMs = Math.round((mono() - pending.sentAt) * 100) / 100
      rt.lastPing = {
        at: now(),
        ok: true,
        rttMs,
        childUptimeMs: typeof message['uptimeMs'] === 'number' ? message['uptimeMs'] : null,
        rssBytes: typeof message['rssBytes'] === 'number' ? message['rssBytes'] : null
      }
      pending.resolve({ ok: true, rttMs })
    }
  }

  function sendPing(rt: Runtime): Promise<PingOutcome> {
    const child = rt.child
    if (!child || rt.state !== 'running') return Promise.resolve({ ok: false, rttMs: null })
    const id = rt.nextPingId++
    return new Promise<PingOutcome>((resolve) => {
      const timer = setTimeout(() => {
        rt.pings.delete(id)
        rt.lastPing = { at: now(), ok: false, rttMs: null, childUptimeMs: null, rssBytes: null }
        resolve({ ok: false, rttMs: null })
      }, rt.def.health.timeoutMs)
      rt.pings.set(id, { sentAt: mono(), resolve, timer })
      try {
        child.postMessage({ type: 'ping', id })
      } catch {
        // The child is already gone; the exit handler will deal with it.
      }
    })
  }

  async function healthCheck(rt: Runtime, generation: number): Promise<void> {
    const outcome = await sendPing(rt)
    if (rt.generation !== generation || rt.state !== 'running') return
    if (outcome.ok) {
      rt.missedPings = 0
      rt.health = 'healthy'
    } else {
      rt.missedPings += 1
      log.warn('health check missed', { service: rt.def.name, missed: rt.missedPings, of: rt.def.health.maxMisses })
      if (rt.missedPings >= rt.def.health.maxMisses) {
        rt.health = 'unresponsive'
        log.error('service is unresponsive; killing it so it can restart', { service: rt.def.name, pid: rt.pid })
        rt.killReason = 'unresponsive (missed health checks)'
        rt.child?.kill()
      }
    }
    emit()
  }

  function handleExit(rt: Runtime, generation: number, code: number | null, reasonOverride?: string): void {
    if (rt.generation !== generation) return
    const wasStopping = rt.state === 'stopping' || closing
    const killReason = rt.killReason
    clearTimers(rt)
    rt.child = null
    rt.pid = null
    rt.startedAt = null
    rt.health = 'unknown'
    rt.lastPing = null // the dead process can no longer answer; lastExit keeps the story
    const at = now()

    if (wasStopping) {
      rt.state = 'stopped'
      rt.lastExit = { at, code, expected: true, reason: 'stopped on request' }
      log.info('service stopped', { service: rt.def.name, code })
      const waiters = rt.stopWaiters.splice(0)
      emit()
      for (const waiter of waiters) waiter()
      return
    }

    rt.crashes += 1
    rt.consecutive += 1
    const reason = reasonOverride ?? killReason ?? (code === null ? 'killed by a signal' : `exited with code ${code}`)
    rt.lastExit = { at, code, expected: false, reason }
    if (rt.consecutive > rt.def.maxRestarts) {
      rt.state = 'failed'
      rt.nextRetryAt = null
      log.error('service keeps crashing; giving up', {
        service: rt.def.name,
        consecutiveCrashes: rt.consecutive,
        maxRestarts: rt.def.maxRestarts,
        reason
      })
    } else {
      const delay = backoffDelay(rt.consecutive, rt.def.baseDelayMs, rt.def.maxDelayMs)
      rt.state = 'backoff'
      rt.nextRetryAt = at + delay
      log.warn('service crashed; restarting after backoff', {
        service: rt.def.name,
        reason,
        restart: rt.consecutive,
        of: rt.def.maxRestarts,
        delayMs: delay
      })
      rt.retryTimer = setTimeout(() => {
        if (rt.state === 'backoff' && !closing) launch(rt)
      }, delay)
    }
    emit()
  }

  function get(name: string): Runtime | undefined {
    return runtimes.get(name)
  }

  function start(name: string): ActionResult {
    const rt = get(name)
    if (!rt) return { ok: false, message: `unknown service "${name}"` }
    if (closing) return { ok: false, message: 'the app is shutting down' }
    if (rt.state === 'running' || rt.state === 'starting' || rt.state === 'stopping') {
      return { ok: false, message: `already ${rt.state}` }
    }
    clearTimeout(rt.retryTimer)
    rt.consecutive = 0 // a person asked: start counting afresh
    launch(rt)
    return { ok: true, message: 'starting' }
  }

  function stop(name: string): Promise<ActionResult> {
    const rt = get(name)
    if (!rt) return Promise.resolve({ ok: false, message: `unknown service "${name}"` })
    if (rt.state === 'stopped') return Promise.resolve({ ok: true, message: 'already stopped' })
    if (rt.state === 'backoff' || rt.state === 'failed') {
      clearTimers(rt)
      rt.state = 'stopped'
      rt.nextRetryAt = null
      log.info('service stopped while waiting to restart', { service: name })
      emit()
      return Promise.resolve({ ok: true, message: 'stopped' })
    }
    const child = rt.child
    return new Promise<ActionResult>((resolve) => {
      rt.stopWaiters.push(() => resolve({ ok: true, message: 'stopped' }))
      if (rt.state === 'stopping' || !child) return
      rt.state = 'stopping'
      log.info('stopping service politely', { service: name, graceMs: rt.def.stopGraceMs })
      emit()
      try {
        child.postMessage({ type: 'shutdown' })
      } catch {
        // Already gone.
      }
      rt.killTimer = setTimeout(() => {
        if (rt.state !== 'stopping') return
        log.warn('service ignored the polite stop; killing it', { service: name })
        child.kill()
      }, rt.def.stopGraceMs)
    })
  }

  async function restart(name: string): Promise<ActionResult> {
    const stopped = await stop(name)
    if (!stopped.ok) return stopped
    return start(name)
  }

  async function ping(name: string): Promise<ActionResult> {
    const rt = get(name)
    if (!rt) return { ok: false, message: `unknown service "${name}"` }
    if (rt.state !== 'running') return { ok: false, message: `not running (${rt.state})` }
    const outcome = await sendPing(rt)
    emit()
    return outcome.ok
      ? { ok: true, message: `answered in ${outcome.rttMs} ms` }
      : { ok: false, message: `no answer within ${rt.def.health.timeoutMs} ms` }
  }

  function command(name: string, message: unknown, what: string): ActionResult {
    const rt = get(name)
    if (!rt) return { ok: false, message: `unknown service "${name}"` }
    if (rt.state !== 'running' || !rt.child) return { ok: false, message: `not running (${rt.state})` }
    log.warn(`fault requested: ${what}`, { service: name, pid: rt.pid })
    rt.child.postMessage(message)
    return { ok: true, message: `${what} requested` }
  }

  return {
    status,
    subscribe(listener) {
      listeners.add(listener)
      return () => {
        listeners.delete(listener)
      }
    },
    has: (name) => runtimes.has(name),
    start,
    stop,
    restart,
    ping,
    crash: (name) => command(name, { type: 'crash', mode: 'exit' }, 'crash'),
    hang: (name, ms = 15000) => command(name, { type: 'hang', ms }, 'hang'),
    async shutdownAll() {
      closing = true
      const names = [...runtimes.keys()].reverse() // last started, first stopped
      for (const name of names) await stop(name)
    }
  }
}
