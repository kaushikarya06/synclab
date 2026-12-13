/**
 * A small structured logger.
 *
 * - Writes one JSON object per line to a file ("JSON Lines"), which is easy to
 *   read with `tail`, `Get-Content`, or `jq`.
 * - Keeps the most recent entries in memory so the UI can show a live feed.
 * - Rotates the file when it grows too large so it can never fill your disk.
 * - NEVER throws: a failing logger must not crash the app it is trying to report on.
 */
import { appendFileSync, mkdirSync, renameSync, statSync } from 'node:fs'
import { join } from 'node:path'
import type { LogEntry, LogLevel } from '@shared/ipc-contract'

export interface Logger {
  debug(msg: string, fields?: Record<string, unknown>): void
  info(msg: string, fields?: Record<string, unknown>): void
  warn(msg: string, fields?: Record<string, unknown>): void
  error(msg: string, fields?: Record<string, unknown>): void
  child(scope: string): Logger
}

export interface LogHub {
  logger(scope: string): Logger
  recent(limit: number): LogEntry[]
  subscribe(listener: (entry: LogEntry) => void): () => void
  readonly filePath: string
}

export interface LogHubOptions {
  dir: string
  fileName?: string
  maxBytes?: number
  maxRecent?: number
  minLevel?: LogLevel
  now?: () => Date
}

const LEVEL_ORDER: Record<LogLevel, number> = { debug: 10, info: 20, warn: 30, error: 40 }

/** Turn an unknown thrown value into plain, loggable fields. */
export function errorFields(err: unknown): Record<string, unknown> {
  if (err instanceof Error) {
    return { name: err.name, message: err.message, stack: err.stack }
  }
  return { message: String(err) }
}

function safeStringify(entry: LogEntry): string {
  try {
    return JSON.stringify(entry, (_key, value: unknown) =>
      typeof value === 'bigint' ? value.toString() : value
    )
  } catch {
    // Circular structures and similar: fall back to a safe summary.
    return JSON.stringify({ ...entry, fields: { unserializable: true } })
  }
}

export function createLogHub(options: LogHubOptions): LogHub {
  const {
    dir,
    fileName = 'synclab.log',
    maxBytes = 1_000_000,
    maxRecent = 500,
    minLevel = 'info',
    now = () => new Date()
  } = options

  const filePath = join(dir, fileName)
  const recent: LogEntry[] = []
  const listeners = new Set<(entry: LogEntry) => void>()
  let fileFailed = false

  try {
    mkdirSync(dir, { recursive: true })
  } catch {
    fileFailed = true
  }

  function rotateIfNeeded(): void {
    try {
      if (statSync(filePath).size >= maxBytes) {
        // Keep exactly one previous generation: synclab.log -> synclab.log.1
        renameSync(filePath, `${filePath}.1`)
      }
    } catch {
      // File does not exist yet: nothing to rotate.
    }
  }

  function write(level: LogLevel, scope: string, msg: string, fields?: Record<string, unknown>): void {
    if (LEVEL_ORDER[level] < LEVEL_ORDER[minLevel]) return
    const entry: LogEntry = {
      ts: now().toISOString(),
      level,
      scope,
      msg,
      ...(fields ? { fields } : {})
    }
    recent.push(entry)
    if (recent.length > maxRecent) recent.splice(0, recent.length - maxRecent)

    if (!fileFailed) {
      try {
        rotateIfNeeded()
        appendFileSync(filePath, safeStringify(entry) + '\n', 'utf8')
      } catch (err) {
        fileFailed = true
        console.error('[logger] cannot write log file, continuing in memory only:', err)
      }
    }
    for (const listener of listeners) {
      try {
        listener(entry)
      } catch {
        // A broken subscriber must not break logging.
      }
    }
  }

  function make(scope: string): Logger {
    return {
      debug: (msg, fields) => write('debug', scope, msg, fields),
      info: (msg, fields) => write('info', scope, msg, fields),
      warn: (msg, fields) => write('warn', scope, msg, fields),
      error: (msg, fields) => write('error', scope, msg, fields),
      child: (child) => make(`${scope}:${child}`)
    }
  }

  return {
    logger: make,
    recent: (limit) => recent.slice(-limit),
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    filePath
  }
}
