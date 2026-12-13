import { describe, expect, it } from 'vitest'
import { buildSystemSnapshot, createLoopMonitor, type OsLike, type SystemDeps } from '../../src/main/system'
import { systemSnapshotSchema } from '../../src/shared/ipc-contract'

const os = (platform = 'linux'): OsLike => ({
  platform: () => platform,
  arch: () => 'x64',
  release: () => '10.0.1',
  uptime: () => 1234.9,
  cpus: () => [{ model: '  Fast CPU @ 3GHz ' }, { model: 'Fast CPU @ 3GHz' }],
  totalmem: () => 16e9,
  freemem: () => 4e9,
  loadavg: () => [0.5123, 0.4, 0.3]
})

const deps = (over: Partial<SystemDeps> = {}): SystemDeps => ({
  os: os(),
  appMetrics: () => [
    { pid: 30, type: 'Utility', name: 'synclab-lab-server', serviceName: 'node.mojom.NodeService', cpu: { percentCPUUsage: 0.123 }, memory: { workingSetSize: 2048 } },
    { pid: 10, type: 'Browser', cpu: { percentCPUUsage: 1.5 }, memory: { workingSetSize: 100_000 }, creationTime: 1700000000000 }
  ],
  memoryUsage: () => ({ rss: 1, heapUsed: 2, heapTotal: 3 }),
  processUptimeSec: () => 12.7,
  pid: 10,
  loop: () => ({ minMs: 0.051, meanMs: 0.123456, p99Ms: 1.2, maxMs: 3, samples: 50 }),
  now: () => 1_000,
  supervisedPids: () => new Map([[30, 'lab-server']]),
  ...over
})

describe('system snapshot', () => {
  it('produces data that satisfies the IPC contract', () => {
    expect(() => systemSnapshotSchema.parse(buildSystemSnapshot(deps()))).not.toThrow()
  })

  it('converts units, sorts by pid and links supervised children', () => {
    const snap = buildSystemSnapshot(deps())
    expect(snap.processes.map((p) => p.pid)).toEqual([10, 30])
    expect(snap.processes[1]).toMatchObject({ name: 'synclab-lab-server', workingSetBytes: 2048 * 1024, supervisedAs: 'lab-server' })
    expect(snap.processes[0]).toMatchObject({ name: 'Browser', supervisedAs: null, creationTime: 1700000000000 })
    expect(snap.os).toMatchObject({ cpuCount: 2, cpuModel: 'Fast CPU @ 3GHz', uptimeSec: 1234, loadAvg: [0.51, 0.4, 0.3] })
    expect(snap.eventLoop.meanMs).toBe(0.12)
    expect(snap.eventLoop.minMs).toBe(0.05)
    expect(snap.main.uptimeSec).toBe(12)
  })

  it('reports no load average on Windows instead of a made-up zero', () => {
    expect(buildSystemSnapshot(deps({ os: os('win32') })).os.loadAvg).toBeNull()
  })
})

describe('event loop monitor', () => {
  function fakeTimers() {
    let tick: () => void = () => undefined
    let now = 0
    return {
      setTimer: ((fn: () => void) => {
        tick = fn
        return { unref() {} } as unknown as ReturnType<typeof setInterval>
      }) as unknown as typeof setInterval,
      clearTimer: (() => undefined) as unknown as typeof clearInterval,
      clock: () => now,
      fire: (elapsed: number) => {
        now += elapsed
        tick()
      }
    }
  }

  it('reports zero samples before anything has been measured', () => {
    const f = fakeTimers()
    expect(createLoopMonitor(20, 100, f.clock, f.setTimer, f.clearTimer).stats().samples).toBe(0)
  })

  it('measures lateness: a timer that fires late means a busy loop', () => {
    const f = fakeTimers()
    const m = createLoopMonitor(20, 100, f.clock, f.setTimer, f.clearTimer)
    for (const elapsed of [20, 20, 20, 120, 20]) f.fire(elapsed) // one tick was 100 ms late
    const s = m.stats()
    expect(s.samples).toBe(5)
    expect(s.minMs).toBe(0)
    expect(s.maxMs).toBe(100)
    expect(s.p99Ms).toBe(100)
    expect(s.meanMs).toBe(20)
  })

  it('exposes the constant floor of a clock that ticks in coarse steps', () => {
    const f = fakeTimers()
    const m = createLoopMonitor(20, 100, f.clock, f.setTimer, f.clearTimer)
    for (let i = 0; i < 10; i++) f.fire(31.25) // an idle process whose clock only ticks every 15.6 ms
    const s = m.stats()
    expect(s.minMs).toBeCloseTo(11.25, 5)
    expect(s.maxMs - s.minMs).toBeCloseTo(0, 5) // nothing above the floor: not busy
  })

  it('never reports negative lateness and keeps only a recent window', () => {
    const f = fakeTimers()
    const m = createLoopMonitor(20, 3, f.clock, f.setTimer, f.clearTimer)
    for (const elapsed of [10, 500, 20, 20, 20]) f.fire(elapsed)
    const s = m.stats()
    expect(s.samples).toBe(3)
    expect(s.maxMs).toBe(0) // the old 480 ms spike has left the window
  })
})
