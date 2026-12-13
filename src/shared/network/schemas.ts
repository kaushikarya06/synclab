/**
 * The shapes of the network features' messages (milestone 3).
 *
 * These schemas are used twice: by the main process to validate what the page asks for and what
 * it answers, and by the page for its TypeScript types.
 */
import { z } from 'zod'

// ---- Networking Playground -----------------------------------------------------------------

export const networkInterfaceSchema = z.object({
  name: z.string(),
  family: z.enum(['IPv4', 'IPv6']),
  address: z.string(),
  netmask: z.string(),
  /** Address with prefix length, e.g. 192.168.1.10/24, as reported by the operating system. */
  cidr: z.string().nullable(),
  mac: z.string(),
  /** True for the loopback interface (traffic that never leaves the computer). */
  internal: z.boolean(),
  kind: z.string(),
  kindLabel: z.string(),
  explain: z.string()
})

export const dnsLookupRequestSchema = z.object({ host: z.string().min(1).max(253) })

export const dnsLookupResultSchema = z.object({
  host: z.string(),
  ok: z.boolean(),
  addresses: z.array(z.object({ address: z.string(), family: z.union([z.literal(4), z.literal(6)]) })),
  elapsedMs: z.number(),
  /** The operating system's error code (for example ENOTFOUND), or null. */
  code: z.string().nullable(),
  message: z.string()
})

export const portCheckRequestSchema = z.object({ port: z.number().int().min(1).max(65535) })

export const portCheckResultSchema = z.object({
  port: z.number().int(),
  status: z.enum(['free', 'in-use', 'denied', 'error']),
  code: z.string().nullable(),
  message: z.string()
})

// ---- Socket Lab ----------------------------------------------------------------------------

export const framingChoiceSchema = z.enum(['raw', 'newline', 'length-prefix'])

export const connStateSchema = z.enum(['connecting', 'open', 'half-closed-local', 'half-closed-remote', 'closed'])

export const socketConnSchema = z.object({
  id: z.number().int(),
  side: z.enum(['server', 'client']),
  state: connStateSchema,
  framing: framingChoiceSchema,
  localAddress: z.string().nullable(),
  localPort: z.number().int().nullable(),
  remoteAddress: z.string().nullable(),
  remotePort: z.number().int().nullable(),
  /** Bytes the operating system's socket has delivered to / accepted from this program. */
  bytesIn: z.number().int(),
  bytesOut: z.number().int(),
  /** How many separate chunks arrived (a chunk is whatever one read returned). */
  chunksIn: z.number().int(),
  messagesIn: z.number().int(),
  messagesOut: z.number().int(),
  openedAt: z.number().nullable(),
  closedAt: z.number().nullable(),
  closeReason: z.string().nullable()
})

export const socketServerSchema = z.object({
  state: z.enum(['stopped', 'listening']),
  address: z.string().nullable(),
  port: z.number().int().nullable(),
  framing: framingChoiceSchema,
  startedAt: z.number().nullable()
})

export const socketLimitsSchema = z.object({
  maxClients: z.number().int(),
  maxServerConnections: z.number().int(),
  maxMessageBytes: z.number().int(),
  maxFrameBytes: z.number().int(),
  maxSendBytes: z.number().int()
})

export const socketStateSchema = z.object({
  server: socketServerSchema,
  connections: z.array(socketConnSchema),
  limits: socketLimitsSchema
})

export const socketEventKindSchema = z.enum([
  'listening',
  'stopped',
  'accept',
  'connecting',
  'connect',
  'refused',
  'write',
  'data',
  'frame',
  'fin-sent',
  'fin-received',
  'reset-sent',
  'close',
  'error',
  'info'
])

export const socketEventSchema = z.object({
  seq: z.number().int(),
  ts: z.number(),
  side: z.enum(['server', 'client', 'system']),
  conn: z.number().int().nullable(),
  kind: socketEventKindSchema,
  detail: z.string(),
  bytes: z.number().int().nullable(),
  /** The first bytes in hexadecimal, for events that carry data. */
  hex: z.string().nullable()
})

export const socketSnapshotSchema = z.object({
  state: socketStateSchema,
  /** The most recent events (oldest first). */
  events: z.array(socketEventSchema)
})

export const socketUpdateSchema = z.object({
  state: socketStateSchema,
  /** Events that happened since the previous update. */
  events: z.array(socketEventSchema)
})

export const socketActionSchema = z.discriminatedUnion('action', [
  z.object({ action: z.literal('server-start'), port: z.number().int().min(0).max(65535), framing: framingChoiceSchema }),
  z.object({ action: z.literal('server-stop') }),
  z.object({ action: z.literal('server-kick'), id: z.number().int(), mode: z.enum(['graceful', 'reset']) }),
  z.object({
    action: z.literal('client-connect'),
    host: z.string().min(1).max(64),
    port: z.number().int().min(1).max(65535),
    framing: framingChoiceSchema,
    noDelay: z.boolean()
  }),
  z.object({
    action: z.literal('client-send'),
    id: z.number().int(),
    messages: z.array(z.string().max(1024)).min(1).max(10),
    delivery: z.enum(['separate', 'joined', 'dribble']),
    pieceSize: z.number().int().min(1).max(64)
  }),
  z.object({ action: z.literal('client-send-hex'), id: z.number().int(), hex: z.string().min(1).max(4096) }),
  z.object({ action: z.literal('client-close'), id: z.number().int(), mode: z.enum(['graceful', 'reset']) })
])

export const socketActionResultSchema = z.object({ ok: z.boolean(), message: z.string() })

export type NetworkInterfaceInfo = z.infer<typeof networkInterfaceSchema>
export type DnsLookupResult = z.infer<typeof dnsLookupResultSchema>
export type PortCheckResult = z.infer<typeof portCheckResultSchema>
export type FramingChoice = z.infer<typeof framingChoiceSchema>
export type SocketConn = z.infer<typeof socketConnSchema>
export type SocketState = z.infer<typeof socketStateSchema>
export type SocketEvent = z.infer<typeof socketEventSchema>
export type SocketSnapshot = z.infer<typeof socketSnapshotSchema>
export type SocketUpdate = z.infer<typeof socketUpdateSchema>
export type SocketAction = z.infer<typeof socketActionSchema>
export type SocketActionResult = z.infer<typeof socketActionResultSchema>
