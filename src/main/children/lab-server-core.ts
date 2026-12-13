/**
 * The lab server's brain, separated from Electron so it can be tested.
 *
 * In milestone 1 this child process does one honest job: it stays alive, answers
 * health checks ("ping"), and obeys the supervisor's commands, including two
 * deliberate faults you can trigger from the Systems Explorer (crash and hang).
 * Real TCP and HTTP servers are added to this same process in milestones 3 and 4.
 */
export interface LabServerEnv {
  /** Send a message to the supervisor in the main process. */
  send(message: unknown): void
  /** Terminate this process with an exit code. */
  exit(code: number): void
  /** Monotonic clock in ms. */
  mono(): number
  /** Resident memory of this process in bytes. */
  rssBytes(): number
  /** Block the event loop for `ms` milliseconds (a deliberate fault). */
  busyWait(ms: number): void
  log(message: string): void
  pid: number
}

export const MAX_HANG_MS = 60_000

export interface LabServer {
  /** Announce readiness to the supervisor. */
  start(): void
  /** Handle one message from the supervisor. Unknown or malformed messages are ignored. */
  handle(message: unknown): void
}

export function createLabServer(env: LabServerEnv): LabServer {
  const startedAt = env.mono()

  return {
    start() {
      env.log(`lab-server ready (pid ${env.pid})`)
      env.send({ type: 'ready', pid: env.pid })
    },

    handle(message) {
      if (typeof message !== 'object' || message === null) return
      const m = message as Record<string, unknown>
      switch (m['type']) {
        case 'ping':
          if (typeof m['id'] === 'number') {
            env.send({ type: 'pong', id: m['id'], uptimeMs: Math.round(env.mono() - startedAt), rssBytes: env.rssBytes() })
          }
          return
        case 'shutdown':
          env.log('shutdown requested; exiting cleanly')
          env.exit(0)
          return
        case 'crash':
          env.log('deliberate crash requested; exiting with code 1')
          env.exit(1)
          return
        case 'hang': {
          const requested = typeof m['ms'] === 'number' && Number.isFinite(m['ms']) ? m['ms'] : 0
          const ms = Math.min(Math.max(0, requested), MAX_HANG_MS)
          env.log(`deliberate hang requested: blocking the event loop for ${ms} ms`)
          env.busyWait(ms)
          env.log('hang finished')
          return
        }
        default:
          env.log('ignored an unknown message')
      }
    }
  }
}
