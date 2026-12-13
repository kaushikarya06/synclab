/**
 * The IPC contract: for every request channel, the exact shape of what the
 * renderer may send and what the main process will answer.
 *
 * Why validate? The renderer is "untrusted" by design: if an attacker ever got
 * script running inside it (for example through a malicious document), the
 * main process must not blindly trust what it receives. So the main process
 * re-checks every message against these schemas before acting on it.
 */
import { z } from 'zod'
import { CHANNELS } from './channels'
import {
  dnsLookupRequestSchema,
  dnsLookupResultSchema,
  networkInterfaceSchema,
  portCheckRequestSchema,
  portCheckResultSchema,
  socketActionResultSchema,
  socketActionSchema,
  socketSnapshotSchema,
  type DnsLookupResult,
  type NetworkInterfaceInfo,
  type PortCheckResult,
  type SocketAction,
  type SocketActionResult,
  type SocketSnapshot,
  type SocketUpdate
} from './network/schemas'

export const logLevelSchema = z.enum(['debug', 'info', 'warn', 'error'])

export const logEntrySchema = z.object({
  ts: z.string(),
  level: logLevelSchema,
  scope: z.string(),
  msg: z.string(),
  fields: z.record(z.string(), z.unknown()).optional()
})

export const appInfoSchema = z.object({
  name: z.string(),
  version: z.string(),
  electron: z.string(),
  chrome: z.string(),
  node: z.string(),
  v8: z.string(),
  platform: z.string(),
  arch: z.string(),
  osRelease: z.string(),
  pid: z.number().int(),
  /** Unix time (ms) when the main process started. */
  startedAt: z.number(),
  isPackaged: z.boolean(),
  isDev: z.boolean(),
  logFile: z.string(),
  /** The settings the window was created with (the same object that creates it). */
  webPreferences: z.object({
    contextIsolation: z.boolean(),
    sandbox: z.boolean(),
    nodeIntegration: z.boolean(),
    webSecurity: z.boolean()
  })
})

// ---- Supervised services (milestone 1) --------------------------------------

export const serviceStateSchema = z.enum(['stopped', 'starting', 'running', 'stopping', 'backoff', 'failed'])
export const serviceHealthSchema = z.enum(['unknown', 'healthy', 'unresponsive'])
export const serviceActionSchema = z.enum(['start', 'stop', 'restart', 'ping', 'crash', 'hang'])

export const serviceStatusSchema = z.object({
  name: z.string(),
  description: z.string(),
  /** What this service can really do today (honest: milestones add more). */
  capabilities: z.array(z.string()),
  state: serviceStateSchema,
  pid: z.number().int().nullable(),
  /** Unix ms when the current child became ready. */
  startedAt: z.number().nullable(),
  health: serviceHealthSchema,
  /** Unexpected exits since the app started. */
  crashes: z.number().int(),
  /** Unexpected exits in a row (reset once the service stays up). */
  consecutiveCrashes: z.number().int(),
  maxRestarts: z.number().int(),
  /** Unix ms of the next automatic restart attempt while in backoff. */
  nextRetryAt: z.number().nullable(),
  lastExit: z
    .object({ at: z.number(), code: z.number().int().nullable(), expected: z.boolean(), reason: z.string() })
    .nullable(),
  lastPing: z
    .object({
      at: z.number(),
      ok: z.boolean(),
      rttMs: z.number().nullable(),
      childUptimeMs: z.number().nullable(),
      rssBytes: z.number().nullable()
    })
    .nullable()
})

export const serviceActionResultSchema = z.object({ ok: z.boolean(), message: z.string() })

// ---- System snapshot (milestone 1) ------------------------------------------

export const systemSnapshotSchema = z.object({
  takenAt: z.number(),
  os: z.object({
    platform: z.string(),
    arch: z.string(),
    release: z.string(),
    uptimeSec: z.number(),
    cpuCount: z.number().int(),
    cpuModel: z.string(),
    totalMemBytes: z.number(),
    freeMemBytes: z.number(),
    /** null on Windows, which has no load average. */
    loadAvg: z.tuple([z.number(), z.number(), z.number()]).nullable()
  }),
  main: z.object({
    pid: z.number().int(),
    rssBytes: z.number(),
    heapUsedBytes: z.number(),
    heapTotalBytes: z.number(),
    uptimeSec: z.number()
  }),
  /** How late the main process's timer fires: a direct measure of how busy its event loop is. */
  eventLoop: z.object({
    /** Smallest lateness seen: this machine's timer floor (not load). */
    minMs: z.number(),
    meanMs: z.number(),
    p99Ms: z.number(),
    maxMs: z.number(),
    samples: z.number().int()
  }),
  processes: z.array(
    z.object({
      pid: z.number().int(),
      type: z.string(),
      name: z.string(),
      cpuPercent: z.number(),
      workingSetBytes: z.number(),
      creationTime: z.number().nullable(),
      supervisedAs: z.string().nullable()
    })
  )
})

export const ipcContract = {
  [CHANNELS.appGetInfo]: {
    request: z.undefined(),
    response: appInfoSchema
  },
  [CHANNELS.appOpenExternal]: {
    request: z.object({ url: z.string().max(2048) }),
    response: z.object({ opened: z.boolean() })
  },
  [CHANNELS.logGetRecent]: {
    request: z.object({ limit: z.number().int().min(1).max(500) }),
    response: z.array(logEntrySchema)
  },
  [CHANNELS.systemGetSnapshot]: {
    request: z.undefined(),
    response: systemSnapshotSchema
  },
  [CHANNELS.serviceList]: {
    request: z.undefined(),
    response: z.array(serviceStatusSchema)
  },
  [CHANNELS.serviceAction]: {
    request: z.object({ name: z.string().min(1).max(64), action: serviceActionSchema }),
    response: serviceActionResultSchema
  },
  [CHANNELS.networkInterfaces]: {
    request: z.undefined(),
    response: z.array(networkInterfaceSchema)
  },
  [CHANNELS.networkDnsLookup]: {
    request: dnsLookupRequestSchema,
    response: dnsLookupResultSchema
  },
  [CHANNELS.networkPortCheck]: {
    request: portCheckRequestSchema,
    response: portCheckResultSchema
  },
  [CHANNELS.socketState]: {
    request: z.undefined(),
    response: socketSnapshotSchema
  },
  [CHANNELS.socketAction]: {
    request: socketActionSchema,
    response: socketActionResultSchema
  }
} as const

export type RequestChannel = keyof typeof ipcContract
export type LogLevel = z.infer<typeof logLevelSchema>
export type LogEntry = z.infer<typeof logEntrySchema>
export type AppInfo = z.infer<typeof appInfoSchema>
export type ServiceState = z.infer<typeof serviceStateSchema>
export type ServiceHealth = z.infer<typeof serviceHealthSchema>
export type ServiceAction = z.infer<typeof serviceActionSchema>
export type ServiceStatus = z.infer<typeof serviceStatusSchema>
export type ServiceActionResult = z.infer<typeof serviceActionResultSchema>
export type SystemSnapshot = z.infer<typeof systemSnapshotSchema>

/** The API the preload script exposes to the renderer as `window.synclab`. */
export interface SyncLabApi {
  /** The operating system the app runs on ("win32", "darwin", "linux"). */
  readonly platform: string
  getAppInfo(): Promise<AppInfo>
  getRecentLogs(limit?: number): Promise<LogEntry[]>
  openExternal(url: string): Promise<boolean>
  /** Subscribe to new log entries. Returns an unsubscribe function. */
  onLog(listener: (entry: LogEntry) => void): () => void
  /** A fresh, measured snapshot of the operating system and SyncLab's own processes. */
  getSystemSnapshot(): Promise<SystemSnapshot>
  listServices(): Promise<ServiceStatus[]>
  serviceAction(name: string, action: ServiceAction): Promise<ServiceActionResult>
  /** Subscribe to supervised-service status changes. Returns an unsubscribe function. */
  onServices(listener: (services: ServiceStatus[]) => void): () => void
  /** This computer's network interfaces and addresses (read-only). */
  listNetworkInterfaces(): Promise<NetworkInterfaceInfo[]>
  /** Resolve a hostname with the operating system's resolver. */
  dnsLookup(host: string): Promise<DnsLookupResult>
  /** Is this local port free? (tries to listen on 127.0.0.1 for an instant) */
  checkPort(port: number): Promise<PortCheckResult>
  /** Socket Lab: current state plus recent events. */
  getSocketState(): Promise<SocketSnapshot>
  /** Socket Lab: start or stop the server, connect, send, close. */
  socketAction(action: SocketAction): Promise<SocketActionResult>
  /** Subscribe to Socket Lab updates (state plus new events). Returns an unsubscribe function. */
  onSocketUpdate(listener: (update: SocketUpdate) => void): () => void
}
