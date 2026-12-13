/**
 * Reliable shutdown.
 *
 * Servers, sockets and database connections must be closed in the right order,
 * or you can lose data or leave processes running after the window closes.
 * Anything that owns a resource registers a "shutdown hook" here. On quit we run
 * the hooks in REVERSE order of registration (last started, first stopped - the
 * same way you unwind a stack), each with a time limit so one stuck hook can
 * never keep the app alive forever.
 */
import type { Logger } from './logger'

export interface ShutdownResult {
  name: string
  ok: boolean
  ms: number
  timedOut?: boolean
  error?: string
}

interface Hook {
  name: string
  run: () => void | Promise<void>
  timeoutMs: number
}

export interface Lifecycle {
  register(name: string, run: () => void | Promise<void>, opts?: { timeoutMs?: number }): void
  /** Idempotent: calling it twice returns the same promise and runs hooks once. */
  shutdown(reason: string): Promise<ShutdownResult[]>
  isShuttingDown(): boolean
}

export function createLifecycle(log: Logger, defaultTimeoutMs = 5000): Lifecycle {
  const hooks: Hook[] = []
  let pending: Promise<ShutdownResult[]> | null = null

  async function runHook(hook: Hook): Promise<ShutdownResult> {
    const started = Date.now()
    let timer: NodeJS.Timeout | undefined
    try {
      const timeout = new Promise<'timeout'>((resolve) => {
        timer = setTimeout(() => resolve('timeout'), hook.timeoutMs)
      })
      const outcome = await Promise.race([
        Promise.resolve().then(hook.run).then(() => 'done' as const),
        timeout
      ])
      const ms = Date.now() - started
      if (outcome === 'timeout') {
        log.warn('shutdown hook timed out', { hook: hook.name, timeoutMs: hook.timeoutMs })
        return { name: hook.name, ok: false, ms, timedOut: true }
      }
      return { name: hook.name, ok: true, ms }
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err)
      log.error('shutdown hook failed', { hook: hook.name, message })
      return { name: hook.name, ok: false, ms: Date.now() - started, error: message }
    } finally {
      if (timer) clearTimeout(timer)
    }
  }

  return {
    register(name, run, opts) {
      hooks.push({ name, run, timeoutMs: opts?.timeoutMs ?? defaultTimeoutMs })
    },
    shutdown(reason) {
      if (pending) return pending
      log.info('shutdown started', { reason, hooks: hooks.length })
      pending = (async () => {
        const results: ShutdownResult[] = []
        for (const hook of [...hooks].reverse()) {
          results.push(await runHook(hook))
        }
        log.info('shutdown finished', { results })
        return results
      })()
      return pending
    },
    isShuttingDown: () => pending !== null
  }
}
