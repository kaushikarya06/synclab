/**
 * A measured snapshot of the computer and of SyncLab's own processes.
 *
 * Everything comes from real operating-system or Electron APIs. Nothing is
 * estimated or invented. The sources are injected so the logic is testable.
 */
import type { SystemSnapshot } from '@shared/ipc-contract'

/** The part of Electron's `app.getAppMetrics()` entries that we use. */
export interface ProcessMetricLike {
  pid: number
  type: string
  name?: string
  serviceName?: string
  creationTime?: number
  cpu: { percentCPUUsage: number }
  /** Kilobytes. */
  memory: { workingSetSize: number }
}

export interface OsLike {
  platform(): string
  arch(): string
  release(): string
  uptime(): number
  cpus(): Array<{ model: string }>
  totalmem(): number
  freemem(): number
  loadavg(): number[]
}

export interface LoopStats {
  minMs: number
  meanMs: number
  p99Ms: number
  maxMs: number
  samples: number
}

export interface SystemDeps {
  os: OsLike
  appMetrics: () => ProcessMetricLike[]
  memoryUsage: () => { rss: number; heapUsed: number; heapTotal: number }
  processUptimeSec: () => number
  pid: number
  loop: () => LoopStats
  now: () => number
  /** pid -> service name, for children the supervisor started. */
  supervisedPids: () => Map<number, string>
}

const round = (n: number, places = 2): number => {
  const f = 10 ** places
  return Math.round(n * f) / f
}

export function buildSystemSnapshot(deps: SystemDeps): SystemSnapshot {
  const { os } = deps
  const supervised = deps.supervisedPids()
  const mem = deps.memoryUsage()
  const loop = deps.loop()
  const cpus = os.cpus()
  const load = os.loadavg()
  return {
    takenAt: deps.now(),
    os: {
      platform: os.platform(),
      arch: os.arch(),
      release: os.release(),
      uptimeSec: Math.floor(os.uptime()),
      cpuCount: cpus.length,
      cpuModel: cpus[0]?.model.trim() ?? 'unknown',
      totalMemBytes: os.totalmem(),
      freeMemBytes: os.freemem(),
      // Windows has no load average; it returns zeros, which would be a made-up value.
      loadAvg: os.platform() === 'win32' || load.length < 3 ? null : [round(load[0] ?? 0), round(load[1] ?? 0), round(load[2] ?? 0)]
    },
    main: {
      pid: deps.pid,
      rssBytes: mem.rss,
      heapUsedBytes: mem.heapUsed,
      heapTotalBytes: mem.heapTotal,
      uptimeSec: Math.floor(deps.processUptimeSec())
    },
    eventLoop: { minMs: round(loop.minMs), meanMs: round(loop.meanMs), p99Ms: round(loop.p99Ms), maxMs: round(loop.maxMs), samples: loop.samples },
    processes: deps
      .appMetrics()
      .map((p) => ({
        pid: p.pid,
        type: p.type,
        // `name` carries the serviceName we passed to utilityProcess.fork; serviceName is Chromium's own label.
        name: p.name ?? p.serviceName ?? p.type,
        cpuPercent: round(p.cpu.percentCPUUsage),
        workingSetBytes: Math.round(p.memory.workingSetSize * 1024),
        creationTime: typeof p.creationTime === 'number' ? p.creationTime : null,
        supervisedAs: supervised.get(p.pid) ?? null
      }))
      .sort((a, b) => a.pid - b.pid)
  }
}

/**
 * Measures how busy the main process is.
 *
 * A timer is asked to fire every `intervalMs`. If the event loop is free it fires on
 * time; if the loop is busy running other code, it fires late. The lateness is the
 * measurement. It is the simplest honest answer to "is this process keeping up?".
 *
 * Caveat: operating-system clocks tick at a fixed step (about 15.6 ms on Windows by
 * default), so even an idle process can show a steady lateness of several ms. That
 * constant is the smallest value in the window (`minMs`); only what is ABOVE it
 * reflects the process being busy.
 */
export interface LoopMonitor {
  stats(): LoopStats
  stop(): void
}

export function createLoopMonitor(
  intervalMs = 20,
  windowSize = 150,
  clock: () => number = () => performance.now(),
  setTimer: typeof setInterval = setInterval,
  clearTimer: typeof clearInterval = clearInterval
): LoopMonitor {
  const lags: number[] = []
  let last = clock()
  const timer = setTimer(() => {
    const t = clock()
    lags.push(Math.max(0, t - last - intervalMs))
    last = t
    if (lags.length > windowSize) lags.shift()
  }, intervalMs)
  if (typeof timer === 'object' && 'unref' in timer) timer.unref() // never keep the app alive for this
  return {
    stats() {
      if (lags.length === 0) return { minMs: 0, meanMs: 0, p99Ms: 0, maxMs: 0, samples: 0 }
      const sorted = [...lags].sort((a, b) => a - b)
      const mean = lags.reduce((a, b) => a + b, 0) / lags.length
      const p99 = sorted[Math.min(sorted.length - 1, Math.ceil(sorted.length * 0.99) - 1)] ?? 0
      return { minMs: sorted[0] ?? 0, meanMs: mean, p99Ms: p99, maxMs: sorted[sorted.length - 1] ?? 0, samples: lags.length }
    },
    stop: () => clearTimer(timer)
  }
}
