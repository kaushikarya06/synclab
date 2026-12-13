import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { backoffDelay, createSupervisor, type ChildHandle, type ServiceDef, type Supervisor } from '../../src/main/supervisor'
import type { Logger } from '../../src/main/logger'

class FakeChild implements ChildHandle {
  pid: number | undefined
  posted: unknown[] = []
  killed = 0
  private messageListener: (m: unknown) => void = () => undefined
  private exitListener: (c: number | null) => void = () => undefined
  constructor(pid: number) {
    this.pid = pid
  }
  postMessage(m: unknown): void {
    this.posted.push(m)
  }
  kill(): void {
    this.killed += 1
  }
  onMessage(l: (m: unknown) => void): void {
    this.messageListener = l
  }
  onExit(l: (c: number | null) => void): void {
    this.exitListener = l
  }
  // ---- test controls ----
  say(m: unknown): void {
    this.messageListener(m)
  }
  ready(): void {
    this.say({ type: 'ready' })
  }
  die(code: number | null): void {
    this.exitListener(code)
  }
  postedTypes(): string[] {
    return this.posted.map((m) => (m as { type: string }).type)
  }
}

const silent: Logger = {
  debug: () => undefined,
  info: () => undefined,
  warn: () => undefined,
  error: () => undefined,
  child: () => silent
}

const def = (over: Partial<ServiceDef> = {}): ServiceDef => ({
  name: 'svc',
  description: 'test service',
  capabilities: ['x'],
  maxRestarts: 3,
  baseDelayMs: 500,
  maxDelayMs: 4000,
  stableAfterMs: 10_000,
  startTimeoutMs: 3000,
  stopGraceMs: 1000,
  health: { intervalMs: 2000, timeoutMs: 1000, maxMisses: 3 },
  ...over
})

let children: FakeChild[]
let sup: Supervisor
let mono: number

function make(defs: ServiceDef[] = [def()], spawnImpl?: (d: ServiceDef) => ChildHandle): Supervisor {
  children = []
  let pid = 1000
  return createSupervisor({
    services: defs,
    spawn:
      spawnImpl ??
      ((d) => {
        void d
        const c = new FakeChild(++pid)
        children.push(c)
        return c
      }),
    log: silent,
    now: () => Date.now(),
    mono: () => mono
  })
}

const status = () => sup.status()[0]!
const last = () => children[children.length - 1]!

beforeEach(() => {
  vi.useFakeTimers()
  vi.setSystemTime(new Date('2026-01-01T00:00:00Z'))
  mono = 0
  sup = make()
})
afterEach(() => {
  vi.useRealTimers()
})

describe('backoffDelay', () => {
  it('doubles each time and is capped', () => {
    expect([1, 2, 3, 4, 5, 6].map((n) => backoffDelay(n, 500, 4000))).toEqual([500, 1000, 2000, 4000, 4000, 4000])
  })
})

describe('starting', () => {
  it('goes starting -> running when the child says ready', () => {
    expect(sup.start('svc').ok).toBe(true)
    expect(status().state).toBe('starting')
    expect(status().pid).toBe(1001)
    last().ready()
    expect(status().state).toBe('running')
    expect(status().startedAt).toBe(Date.now())
  })

  it('refuses to start something already running, and unknown names', () => {
    sup.start('svc')
    expect(sup.start('svc').ok).toBe(false)
    expect(sup.start('nope').ok).toBe(false)
    expect(sup.has('nope')).toBe(false)
  })

  it('kills a child that never says ready, and counts it as a crash', () => {
    sup.start('svc')
    vi.advanceTimersByTime(3000)
    expect(last().killed).toBe(1)
    last().die(null)
    expect(status().state).toBe('backoff')
    expect(status().lastExit?.reason).toBe('start timeout')
    expect(status().crashes).toBe(1)
  })

  it('treats a spawn that throws as a crash and backs off', () => {
    sup = make([def()], () => {
      throw new Error('no such file')
    })
    sup.start('svc')
    expect(status().state).toBe('backoff')
    expect(status().lastExit?.reason).toContain('no such file')
  })
})

describe('stopping', () => {
  beforeEach(() => {
    sup.start('svc')
    last().ready()
  })

  it('asks politely first; a clean exit is expected and never restarted', async () => {
    const done = sup.stop('svc')
    expect(last().postedTypes()).toContain('shutdown')
    expect(status().state).toBe('stopping')
    last().die(0)
    await expect(done).resolves.toEqual({ ok: true, message: 'stopped' })
    expect(status().state).toBe('stopped')
    expect(status().lastExit).toMatchObject({ expected: true, code: 0 })
    expect(status().crashes).toBe(0)
    vi.advanceTimersByTime(60_000)
    expect(children).toHaveLength(1)
  })

  it('kills a child that ignores the polite request after the grace period', async () => {
    const done = sup.stop('svc')
    vi.advanceTimersByTime(999)
    expect(last().killed).toBe(0)
    vi.advanceTimersByTime(1)
    expect(last().killed).toBe(1)
    last().die(null)
    await done
    expect(status().state).toBe('stopped')
  })

  it('restart stops then starts a new child', async () => {
    const done = sup.restart('svc')
    last().die(0)
    await done
    expect(children).toHaveLength(2)
    expect(status().state).toBe('starting')
  })
})

describe('crash handling and backoff', () => {
  it('restarts after a doubling delay and counts crashes', () => {
    sup.start('svc')
    last().ready()
    last().die(1)
    expect(status()).toMatchObject({ state: 'backoff', crashes: 1, consecutiveCrashes: 1, pid: null })
    expect(status().nextRetryAt).toBe(Date.now() + 500)
    expect(status().lastExit).toMatchObject({ expected: false, code: 1, reason: 'exited with code 1' })

    vi.advanceTimersByTime(499)
    expect(children).toHaveLength(1)
    vi.advanceTimersByTime(1)
    expect(children).toHaveLength(2)
    last().ready()
    last().die(1) // crash again
    expect(status().nextRetryAt).toBe(Date.now() + 1000)
    expect(status().consecutiveCrashes).toBe(2)
  })

  it('gives up after maxRestarts and then only a person can restart it', () => {
    sup.start('svc')
    for (let i = 0; i < 3; i++) {
      last().ready()
      last().die(1)
      vi.advanceTimersByTime(10_000)
    }
    last().ready()
    last().die(1) // the 4th crash in a row exceeds maxRestarts = 3
    expect(status().state).toBe('failed')
    expect(status().nextRetryAt).toBeNull()
    const spawned = children.length
    vi.advanceTimersByTime(60_000)
    expect(children).toHaveLength(spawned)

    expect(sup.start('svc').ok).toBe(true)
    expect(status().consecutiveCrashes).toBe(0)
    expect(children).toHaveLength(spawned + 1)
  })

  it('resets the consecutive counter once the child has been stable', () => {
    sup.start('svc')
    last().ready()
    last().die(1)
    vi.advanceTimersByTime(500)
    last().ready()
    expect(status().consecutiveCrashes).toBe(1)
    vi.advanceTimersByTime(10_000)
    expect(status().consecutiveCrashes).toBe(0)
    expect(status().crashes).toBe(1) // the lifetime total is kept
  })

  it('stopping during backoff cancels the restart', async () => {
    sup.start('svc')
    last().ready()
    last().die(1)
    await expect(sup.stop('svc')).resolves.toMatchObject({ ok: true })
    expect(status().state).toBe('stopped')
    vi.advanceTimersByTime(60_000)
    expect(children).toHaveLength(1)
  })

  it('ignores late events from an older child', () => {
    sup.start('svc')
    const first = last()
    first.ready()
    first.die(1)
    vi.advanceTimersByTime(500)
    const second = last()
    second.ready()
    first.die(1) // a stale, duplicate exit report
    first.say({ type: 'pong', id: 1 })
    expect(status().state).toBe('running')
    expect(status().crashes).toBe(1)
  })

  it('forgets a dead child\'s ping result', async () => {
    sup.start('svc')
    last().ready()
    const result = sup.ping('svc')
    const ping = last().posted.find((m) => (m as { type: string }).type === 'ping') as { id: number }
    last().say({ type: 'pong', id: ping.id, uptimeMs: 1, rssBytes: 1 })
    await result
    expect(status().lastPing).not.toBeNull()
    last().die(1)
    expect(status().lastPing).toBeNull() // cleared as soon as the child is gone
    vi.advanceTimersByTime(500)
    expect(status().lastPing).toBeNull()
  })

  it('reports a signal kill as such', () => {
    sup.start('svc')
    last().ready()
    last().die(null)
    expect(status().lastExit?.reason).toBe('killed by a signal')
  })
})

describe('health checks and ping', () => {
  beforeEach(() => {
    sup.start('svc')
    last().ready()
  })

  it('measures the round trip with the monotonic clock', async () => {
    mono = 100
    const result = sup.ping('svc')
    const message = last().posted.find((m) => (m as { type: string }).type === 'ping') as { id: number }
    mono = 112.5
    last().say({ type: 'pong', id: message.id, uptimeMs: 4200, rssBytes: 50_000_000 })
    await expect(result).resolves.toEqual({ ok: true, message: 'answered in 12.5 ms' })
    expect(status().lastPing).toMatchObject({ ok: true, rttMs: 12.5, childUptimeMs: 4200, rssBytes: 50_000_000 })
  })

  it('reports a ping that gets no answer', async () => {
    const result = sup.ping('svc')
    vi.advanceTimersByTime(1000)
    await expect(result).resolves.toMatchObject({ ok: false })
    expect(status().lastPing?.ok).toBe(false)
  })

  it('refuses to ping something that is not running', async () => {
    const stopped = sup.stop('svc')
    last().die(0)
    await stopped
    await expect(sup.ping('svc')).resolves.toMatchObject({ ok: false })
  })

  it('answers from the regular health check mark the service healthy', async () => {
    await vi.advanceTimersByTimeAsync(2000)
    const ping = last().posted.find((m) => (m as { type: string }).type === 'ping') as { id: number }
    last().say({ type: 'pong', id: ping.id })
    await vi.advanceTimersByTimeAsync(0)
    expect(status().health).toBe('healthy')
  })

  it('kills a child that misses three health checks in a row, then restarts it', async () => {
    await vi.advanceTimersByTimeAsync(2000 + 1000) // ping 1 sent, times out
    expect(status().health).toBe('unknown')
    await vi.advanceTimersByTimeAsync(2000) // ping 2
    await vi.advanceTimersByTimeAsync(2000) // ping 3
    await vi.advanceTimersByTimeAsync(1000) // ... times out: third miss
    expect(status().health).toBe('unresponsive')
    const stuck = last()
    expect(stuck.killed).toBe(1)
    stuck.die(null)
    expect(status().lastExit?.reason).toContain('unresponsive')
    expect(status().state).toBe('backoff')
    await vi.advanceTimersByTimeAsync(500)
    expect(children).toHaveLength(2)
  })

  it('a late pong after the timeout is ignored', async () => {
    const result = sup.ping('svc')
    const ping = last().posted.find((m) => (m as { type: string }).type === 'ping') as { id: number }
    vi.advanceTimersByTime(1000)
    await result
    last().say({ type: 'pong', id: ping.id })
    expect(status().lastPing?.ok).toBe(false)
  })
})

describe('fault injection commands', () => {
  it('only work on a running service and send the right message', () => {
    expect(sup.crash('svc').ok).toBe(false)
    sup.start('svc')
    last().ready()
    expect(sup.crash('svc').ok).toBe(true)
    expect(last().posted).toContainEqual({ type: 'crash', mode: 'exit' })
    expect(sup.hang('svc', 5000).ok).toBe(true)
    expect(last().posted).toContainEqual({ type: 'hang', ms: 5000 })
    expect(sup.crash('missing').ok).toBe(false)
  })
})

describe('shutdownAll', () => {
  it('stops services in reverse order and never restarts them afterwards', async () => {
    const order: string[] = []
    const kids = new Map<string, FakeChild>()
    sup = make([def({ name: 'a' }), def({ name: 'b' })], (d) => {
      const c = new FakeChild(kids.size + 1)
      const post = c.postMessage.bind(c)
      c.postMessage = (m) => {
        post(m)
        if ((m as { type: string }).type === 'shutdown') {
          order.push(d.name)
          queueMicrotask(() => c.die(0))
        }
      }
      kids.set(d.name, c)
      return c
    })
    sup.start('a')
    sup.start('b')
    kids.get('a')!.ready()
    kids.get('b')!.ready()
    await sup.shutdownAll()
    expect(order).toEqual(['b', 'a'])
    expect(sup.status().map((s) => s.state)).toEqual(['stopped', 'stopped'])
    expect(sup.start('a').ok).toBe(false)
  })
})

describe('status updates', () => {
  it('notify subscribers on every change, and a throwing subscriber does not break others', () => {
    const seen: string[] = []
    sup.subscribe(() => {
      throw new Error('bad listener')
    })
    const off = sup.subscribe((all) => seen.push(all[0]!.state))
    sup.start('svc')
    last().ready()
    expect(seen).toEqual(['starting', 'running'])
    off()
    last().die(1)
    expect(seen).toEqual(['starting', 'running'])
  })
})
