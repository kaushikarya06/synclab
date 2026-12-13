/**
 * Launches supervised services as Electron "utility processes".
 *
 * This is the only file that knows how a child is really started; the supervisor
 * itself only sees the small `ChildHandle` interface.
 */
import { utilityProcess } from 'electron'
import { join } from 'node:path'
import type { ChildHandle, ServiceDef } from './supervisor'
import type { Logger } from './logger'

export function createElectronSpawner(dir: string, log: Logger): (def: ServiceDef) => ChildHandle {
  return (def) => {
    const entry = join(dir, `${def.name}.js`)
    const proc = utilityProcess.fork(entry, [], { serviceName: `synclab-${def.name}`, stdio: 'pipe' })

    // Whatever the child prints becomes a log line, so you can see what it says.
    const forward = (stream: 'stdout' | 'stderr') => (chunk: Buffer) => {
      for (const line of chunk.toString('utf8').split(/\r?\n/)) {
        if (!line.trim()) continue
        if (stream === 'stderr') log.warn(`[${def.name}] ${line}`)
        else log.info(`[${def.name}] ${line}`)
      }
    }
    proc.stdout?.on('data', forward('stdout'))
    proc.stderr?.on('data', forward('stderr'))

    return {
      get pid() {
        return proc.pid
      },
      postMessage: (message) => proc.postMessage(message),
      kill: () => {
        proc.kill()
      },
      onMessage: (listener) => {
        proc.on('message', listener)
      },
      onExit: (listener) => {
        proc.on('exit', (code) => listener(typeof code === 'number' ? code : null))
      }
    }
  }
}

/** The supervised services of this milestone. Later milestones add more. */
export const SERVICE_DEFS: ServiceDef[] = [
  {
    name: 'lab-server',
    description: 'A separate process that will host the labs\' real TCP and HTTP servers. Today it answers health checks.',
    capabilities: ['health checks (ping)', 'graceful shutdown', 'deliberate crash and hang for experiments'],
    maxRestarts: 5,
    baseDelayMs: 500,
    maxDelayMs: 8000,
    stableAfterMs: 20_000,
    startTimeoutMs: 8000,
    stopGraceMs: 2000,
    health: { intervalMs: 2000, timeoutMs: 1000, maxMisses: 3 }
  }
]
