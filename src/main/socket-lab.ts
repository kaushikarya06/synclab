/**
 * The Socket Lab engine: a REAL TCP server and real TCP clients, all on this computer.
 *
 * Safety rules, enforced here (not just in the UI):
 *   - The server listens on 127.0.0.1 only, so nothing outside this computer can connect to it.
 *   - Clients may only connect to loopback addresses (127.x.x.x, ::1, localhost).
 *   - Hard limits on connections, message sizes and bytes sent per action.
 *   - Every socket and timer is closed on shutdown.
 *
 * What is real: the operating-system sockets, the three-way handshake, the ephemeral port
 * numbers, FIN and RST, and the chunks in which the bytes actually arrive.
 * What the learner chooses: how the SENDER writes (all at once, message by message, or in
 * small pieces with pauses). What the operating system then does with those writes is observed,
 * not simulated. On loopback it may glue or keep apart as it likes, and the log shows what happened.
 */
import type net from 'node:net'
import { createFrameDecoder, encodeFrame, concatBytes, FramingError, type FrameDecoder } from '@shared/serialization/framing'
import { fromHex, EncodingError, toHex } from '@shared/serialization/encodings'
import { utf8Decode, utf8Encode } from '@shared/serialization/utf8'
import { isLoopbackHost } from '@shared/network/ip'
import type {
  FramingChoice,
  SocketAction,
  SocketActionResult,
  SocketConn,
  SocketEvent,
  SocketState,
  SocketUpdate
} from '@shared/network/schemas'
import type { Logger } from './logger'

export const LIMITS = {
  maxClients: 6,
  maxServerConnections: 12,
  maxMessageBytes: 4096,
  maxFrameBytes: 64 * 1024,
  maxSendBytes: 16 * 1024
} as const

const HOST = '127.0.0.1'
const DRIBBLE_PAUSE_MS = 20
const CONNECT_TIMEOUT_MS = 3000
const IDLE_TIMEOUT_MS = 10 * 60 * 1000
const MAX_EVENTS = 400
const MAX_TRACKED_CLOSED = 16
const HEX_PREVIEW_BYTES = 32

export interface SocketLabDeps {
  net: Pick<typeof net, 'createServer' | 'connect'>
  log: Logger
  now: () => number
}

export interface SocketLab {
  state(): SocketState
  recentEvents(): SocketEvent[]
  act(action: SocketAction): Promise<SocketActionResult>
  subscribe(listener: (update: SocketUpdate) => void): () => void
  shutdown(): Promise<void>
}

interface Conn {
  id: number
  side: 'server' | 'client'
  socket: net.Socket
  framing: FramingChoice
  decoder: FrameDecoder | null
  state: SocketConn['state']
  localAddress: string | null
  localPort: number | null
  remoteAddress: string | null
  remotePort: number | null
  bytesIn: number
  bytesOut: number
  chunksIn: number
  messagesIn: number
  messagesOut: number
  openedAt: number | null
  closedAt: number | null
  closeReason: string | null
  timers: Set<NodeJS.Timeout>
}

const ok = (message: string): SocketActionResult => ({ ok: true, message })
const fail = (message: string): SocketActionResult => ({ ok: false, message })

/** A short, safe preview of some bytes for the event log. */
function preview(bytes: Uint8Array): string {
  const text = utf8Decode(bytes.subarray(0, 60), false)
  const shown = JSON.stringify(text).slice(1, -1)
  return `"${shown}${bytes.length > 60 ? '...' : ''}"`
}

function hexPreview(bytes: Uint8Array): string {
  const head = toHex(bytes.subarray(0, HEX_PREVIEW_BYTES))
  return bytes.length > HEX_PREVIEW_BYTES ? `${head} ...` : head
}

function explainNetError(err: NodeJS.ErrnoException, port?: number): string {
  switch (err.code) {
    case 'ECONNREFUSED':
      return `nothing is listening on ${HOST}:${port ?? '?'} (connection refused: the machine answered with RST)`
    case 'ECONNRESET':
      return 'the other side reset the connection (RST) instead of closing it politely'
    case 'EADDRINUSE':
      return `port ${port ?? '?'} is already in use by another program`
    case 'EACCES':
      return `the operating system does not allow listening on port ${port ?? '?'}`
    case 'EPIPE':
      return 'tried to write to a connection the other side had already closed'
    case 'ETIMEDOUT':
      return 'the connection attempt timed out'
    default:
      return `${err.code ?? 'error'}: ${err.message}`
  }
}

export function createSocketLab(deps: SocketLabDeps): SocketLab {
  const { log } = deps
  const conns = new Map<number, Conn>()
  const listeners = new Set<(u: SocketUpdate) => void>()
  const recent: SocketEvent[] = []
  let pending: SocketEvent[] = []
  let flushTimer: NodeJS.Timeout | null = null
  let seq = 0
  let nextConnId = 1
  let closing = false

  let server: net.Server | null = null
  let serverInfo: SocketState['server'] = { state: 'stopped', address: null, port: null, framing: 'newline', startedAt: null }

  // ---- events and state --------------------------------------------------------------------

  function snapshotState(): SocketState {
    for (const c of conns.values()) if (c.state !== 'closed') sync(c)
    const connections: SocketConn[] = [...conns.values()]
      .sort((a, b) => a.id - b.id)
      .map((c) => ({
        id: c.id,
        side: c.side,
        state: c.state,
        framing: c.framing,
        localAddress: c.localAddress,
        localPort: c.localPort,
        remoteAddress: c.remoteAddress,
        remotePort: c.remotePort,
        bytesIn: c.bytesIn,
        bytesOut: c.bytesOut,
        chunksIn: c.chunksIn,
        messagesIn: c.messagesIn,
        messagesOut: c.messagesOut,
        openedAt: c.openedAt,
        closedAt: c.closedAt,
        closeReason: c.closeReason
      }))
    return { server: { ...serverInfo }, connections, limits: { ...LIMITS } }
  }

  function flush(): void {
    flushTimer = null
    if (pending.length === 0 && listeners.size === 0) return
    const update: SocketUpdate = { state: snapshotState(), events: pending }
    pending = []
    for (const l of listeners) {
      try {
        l(update)
      } catch {
        // A broken listener must not stop the lab.
      }
    }
  }

  function scheduleFlush(): void {
    if (flushTimer === null) flushTimer = setTimeout(flush, 25)
  }

  function event(
    side: SocketEvent['side'],
    conn: number | null,
    kind: SocketEvent['kind'],
    detail: string,
    data?: Uint8Array
  ): void {
    const e: SocketEvent = {
      seq: ++seq,
      ts: deps.now(),
      side,
      conn,
      kind,
      detail,
      bytes: data ? data.length : null,
      hex: data && data.length > 0 ? hexPreview(data) : null
    }
    recent.push(e)
    if (recent.length > MAX_EVENTS) recent.splice(0, recent.length - MAX_EVENTS)
    pending.push(e)
    scheduleFlush()
    // Data events are frequent and detailed; only lifecycle and errors go to the main log at info/warn.
    const fields = { conn, side, bytes: e.bytes }
    if (kind === 'error') log.warn(`socket-lab: ${detail}`, fields)
    else if (kind === 'data' || kind === 'write' || kind === 'frame') log.debug(`socket-lab ${kind}: ${detail}`, fields)
    else log.info(`socket-lab ${kind}: ${detail}`, fields)
  }

  function pruneClosed(): void {
    const closed = [...conns.values()].filter((c) => c.state === 'closed').sort((a, b) => a.id - b.id)
    for (const c of closed.slice(0, Math.max(0, closed.length - MAX_TRACKED_CLOSED))) conns.delete(c.id)
  }

  // ---- shared socket wiring ----------------------------------------------------------------

  function makeConn(side: 'server' | 'client', socket: net.Socket, framing: FramingChoice): Conn {
    return {
      id: nextConnId++,
      side,
      socket,
      framing,
      decoder: framing === 'raw' ? null : createFrameDecoder(framing, LIMITS.maxFrameBytes),
      state: side === 'server' ? 'open' : 'connecting',
      localAddress: null,
      localPort: null,
      remoteAddress: null,
      remotePort: null,
      bytesIn: 0,
      bytesOut: 0,
      chunksIn: 0,
      messagesIn: 0,
      messagesOut: 0,
      openedAt: null,
      closedAt: null,
      closeReason: null,
      timers: new Set()
    }
  }

  function readAddresses(c: Conn): void {
    c.localAddress = c.socket.localAddress ?? null
    c.localPort = c.socket.localPort ?? null
    c.remoteAddress = c.socket.remoteAddress ?? null
    c.remotePort = c.socket.remotePort ?? null
  }

  function writeFramed(c: Conn, bytes: Uint8Array, why: string): void {
    if (c.socket.destroyed || !c.socket.writable) return
    c.socket.write(bytes)
    event(c.side, c.id, 'write', `${bytes.length} bytes written (${why})`, bytes)
  }

  /** What to do with each complete message (or raw chunk) that arrives. */
  function onData(c: Conn, chunk: Buffer): void {
    c.chunksIn++
    c.bytesIn += chunk.length
    const bytes = new Uint8Array(chunk.buffer, chunk.byteOffset, chunk.length)
    event(c.side, c.id, 'data', `chunk of ${chunk.length} byte${chunk.length === 1 ? '' : 's'} arrived: ${preview(bytes)}`, bytes)

    if (c.decoder === null) {
      // Raw mode: no message boundaries exist. The server simply echoes the chunk it was handed.
      if (c.side === 'server') writeFramed(c, bytes.slice(), 'raw echo of the same chunk')
      return
    }
    let frames: Uint8Array[]
    try {
      frames = c.decoder.push(bytes)
    } catch (err) {
      const message = err instanceof FramingError ? err.message : String(err)
      c.closeReason = `protocol error: ${message}`
      event(c.side, c.id, 'error', `protocol error, dropping the connection: ${message}`)
      c.socket.destroy()
      return
    }
    for (const frame of frames) {
      c.messagesIn++
      const text = utf8Decode(frame, false)
      event(c.side, c.id, 'frame', `message ${c.messagesIn} decoded: ${JSON.stringify(text.length > 80 ? text.slice(0, 80) + '...' : text)}`, frame)
      if (c.side === 'server') {
        try {
          const reply = encodeFrame(utf8Encode(`echo: ${text}`), c.framing as 'newline' | 'length-prefix', LIMITS.maxFrameBytes)
          writeFramed(c, reply, 'framed echo reply')
          c.messagesOut++
        } catch (err) {
          event(c.side, c.id, 'error', `could not reply: ${err instanceof Error ? err.message : String(err)}`)
        }
      }
    }
  }

  function wire(c: Conn): void {
    const { socket } = c
    socket.setTimeout(IDLE_TIMEOUT_MS)
    socket.on('timeout', () => {
      c.closeReason = 'idle timeout'
      event(c.side, c.id, 'info', 'idle for 10 minutes; closing')
      socket.destroy()
    })
    socket.on('data', (chunk: Buffer) => onData(c, chunk))
    socket.on('end', () => {
      c.state = c.state === 'half-closed-local' ? 'half-closed-local' : 'half-closed-remote'
      event(c.side, c.id, 'fin-received', 'the other side sent FIN: it has finished sending (Node now closes our side too)')
    })
    socket.on('error', (err: NodeJS.ErrnoException) => {
      if (c.closeReason === null) c.closeReason = explainNetError(err, c.remotePort ?? undefined)
      event(c.side, c.id, err.code === 'ECONNREFUSED' ? 'refused' : 'error', explainNetError(err, c.remotePort ?? undefined))
    })
    socket.on('close', (hadError: boolean) => {
      for (const t of c.timers) clearTimeout(t)
      c.timers.clear()
      c.bytesIn = Math.max(c.bytesIn, socket.bytesRead)
      c.bytesOut = socket.bytesWritten
      c.state = 'closed'
      c.closedAt = deps.now()
      if (c.closeReason === null) c.closeReason = hadError ? 'closed after an error' : 'closed normally'
      event(c.side, c.id, 'close', `connection closed (${c.closeReason}); ${c.bytesIn} bytes in, ${c.bytesOut} bytes out`)
      pruneClosed()
      scheduleFlush()
    })
    socket.on('drain', scheduleFlush)
  }

  function sync(c: Conn): void {
    // Keep the byte counters current for the snapshot (the kernel-level counters of the socket).
    c.bytesOut = c.socket.bytesWritten
    c.bytesIn = Math.max(c.bytesIn, c.socket.bytesRead)
  }

  // ---- server ------------------------------------------------------------------------------

  async function serverStart(port: number, framing: FramingChoice): Promise<SocketActionResult> {
    if (server) return fail(`the server is already listening on ${serverInfo.address}:${serverInfo.port}; stop it first`)
    if (port !== 0 && port < 1024) return fail('use port 0 (let the operating system choose) or a port from 1024 to 65535; lower ports normally need administrator rights')
    const srv = deps.net.createServer({ noDelay: true }, (socket) => {
      if (closing) {
        socket.destroy()
        return
      }
      const c = makeConn('server', socket, serverInfo.framing)
      conns.set(c.id, c)
      readAddresses(c)
      c.openedAt = deps.now()
      wire(c)
      event('server', c.id, 'accept', `accepted a connection from ${c.remoteAddress}:${c.remotePort} (their ephemeral port)`)
    })
    srv.maxConnections = LIMITS.maxServerConnections
    try {
      await new Promise<void>((resolve, reject) => {
        srv.once('error', reject)
        srv.listen({ host: HOST, port, exclusive: true }, () => {
          srv.off('error', reject)
          resolve()
        })
      })
    } catch (err) {
      const e = err as NodeJS.ErrnoException
      const message = explainNetError(e, port)
      event('server', null, 'error', `could not start: ${message}`)
      return fail(`could not start the server: ${message}`)
    }
    const addr = srv.address()
    if (addr === null || typeof addr === 'string') {
      srv.close()
      return fail('the server started but reported no address')
    }
    server = srv
    serverInfo = { state: 'listening', address: addr.address, port: addr.port, framing, startedAt: deps.now() }
    srv.on('error', (err: NodeJS.ErrnoException) => event('server', null, 'error', `server error: ${explainNetError(err)}`))
    event('server', null, 'listening', `listening on ${addr.address}:${addr.port} (${framing} framing). Only this computer can reach it.`)
    return ok(`listening on ${addr.address}:${addr.port}`)
  }

  async function serverStop(): Promise<SocketActionResult> {
    const srv = server
    if (!srv) return fail('the server is not running')
    server = null
    const port = serverInfo.port
    for (const c of conns.values()) if (c.side === 'server' && c.state !== 'closed') c.socket.destroy()
    await new Promise<void>((resolve) => {
      const t = setTimeout(resolve, 2000)
      srv.close(() => {
        clearTimeout(t)
        resolve()
      })
    })
    serverInfo = { state: 'stopped', address: null, port: null, framing: serverInfo.framing, startedAt: null }
    event('server', null, 'stopped', `stopped listening on port ${port}; its connections were closed`)
    return ok('server stopped')
  }

  // ---- clients -----------------------------------------------------------------------------

  function clientConnect(a: Extract<SocketAction, { action: 'client-connect' }>): SocketActionResult {
    if (!isLoopbackHost(a.host)) {
      event('system', null, 'error', `refused to connect to "${a.host}": the Socket Lab only talks to this computer (localhost, 127.x.x.x, ::1)`)
      return fail('the Socket Lab only connects to this computer: use 127.0.0.1, localhost or ::1')
    }
    const active = [...conns.values()].filter((c) => c.side === 'client' && c.state !== 'closed').length
    if (active >= LIMITS.maxClients) return fail(`at most ${LIMITS.maxClients} clients at once; close one first`)
    if (closing) return fail('the lab is shutting down')

    const socket = deps.net.connect({ host: a.host.replace(/^\[|\]$/g, ''), port: a.port, noDelay: a.noDelay })
    const c = makeConn('client', socket, a.framing)
    conns.set(c.id, c)
    wire(c)
    c.remotePort = a.port
    event('client', c.id, 'connecting', `connecting to ${a.host}:${a.port} (the operating system picks our own port)`)
    const t = setTimeout(() => {
      if (c.state === 'connecting') {
        c.closeReason = 'connect timed out'
        event('client', c.id, 'error', 'the connection attempt took longer than 3 seconds; giving up')
        socket.destroy()
      }
    }, CONNECT_TIMEOUT_MS)
    c.timers.add(t)
    socket.once('connect', () => {
      clearTimeout(t)
      c.timers.delete(t)
      c.state = 'open'
      c.openedAt = deps.now()
      readAddresses(c)
      event('client', c.id, 'connect', `connected: our port ${c.localPort} (ephemeral) to ${c.remoteAddress}:${c.remotePort}. The handshake (SYN, SYN-ACK, ACK) is done.`)
    })
    return ok(`connecting (connection #${c.id})`)
  }

  function findOpen(id: number, side: 'client' | 'server'): Conn | string {
    const c = conns.get(id)
    if (!c || c.side !== side) return `there is no ${side} connection #${id}`
    if (c.state === 'closed' || c.socket.destroyed) return `connection #${id} is already closed`
    return c
  }

  function clientSend(a: Extract<SocketAction, { action: 'client-send' }>): SocketActionResult {
    const found = findOpen(a.id, 'client')
    if (typeof found === 'string') return fail(found)
    const c = found
    if (c.state === 'connecting') return fail('still connecting; wait for the connect event')
    if (c.state === 'half-closed-local') return fail('this side already sent FIN (close): it cannot send any more')

    const frames: Uint8Array[] = []
    try {
      for (const m of a.messages) {
        const payload = utf8Encode(m)
        if (payload.length > LIMITS.maxMessageBytes) return fail(`a message is ${payload.length} bytes; the lab allows at most ${LIMITS.maxMessageBytes}`)
        frames.push(c.framing === 'raw' ? payload : encodeFrame(payload, c.framing, LIMITS.maxFrameBytes))
      }
    } catch (err) {
      return fail(err instanceof Error ? err.message : String(err))
    }
    const all = concatBytes(frames)
    if (all.length > LIMITS.maxSendBytes) return fail(`that is ${all.length} bytes; the lab sends at most ${LIMITS.maxSendBytes} per action`)

    c.messagesOut += frames.length
    switch (a.delivery) {
      case 'separate':
        for (const f of frames) writeFramed(c, f, 'one write per message')
        return ok(`wrote ${frames.length} message${frames.length === 1 ? '' : 's'} as ${frames.length} separate write${frames.length === 1 ? '' : 's'}`)
      case 'joined':
        writeFramed(c, all, `all ${frames.length} message${frames.length === 1 ? '' : 's'} in ONE write`)
        return ok(`wrote ${all.length} bytes in a single write`)
      case 'dribble': {
        const pieces: Uint8Array[] = []
        for (let i = 0; i < all.length; i += a.pieceSize) pieces.push(all.subarray(i, Math.min(i + a.pieceSize, all.length)))
        pieces.forEach((piece, i) => {
          const timer = setTimeout(() => {
            c.timers.delete(timer)
            writeFramed(c, piece, `piece ${i + 1} of ${pieces.length}`)
          }, i * DRIBBLE_PAUSE_MS)
          c.timers.add(timer)
        })
        return ok(`writing ${all.length} bytes as ${pieces.length} piece${pieces.length === 1 ? '' : 's'}, ${DRIBBLE_PAUSE_MS} ms apart`)
      }
    }
  }

  function clientSendHex(a: Extract<SocketAction, { action: 'client-send-hex' }>): SocketActionResult {
    const found = findOpen(a.id, 'client')
    if (typeof found === 'string') return fail(found)
    if (found.state === 'connecting') return fail('still connecting; wait for the connect event')
    if (found.state === 'half-closed-local') return fail('this side already sent FIN: it cannot send any more')
    let bytes: Uint8Array
    try {
      bytes = fromHex(a.hex)
    } catch (err) {
      return fail(err instanceof EncodingError ? err.message : String(err))
    }
    if (bytes.length === 0) return fail('no bytes to send')
    if (bytes.length > 2048) return fail('at most 2048 raw bytes per action')
    writeFramed(found, bytes, 'raw bytes you typed; no framing applied')
    return ok(`wrote ${bytes.length} raw bytes`)
  }

  function closeConn(side: 'client' | 'server', id: number, mode: 'graceful' | 'reset'): SocketActionResult {
    const found = findOpen(id, side)
    if (typeof found === 'string') return fail(found)
    const c = found
    if (mode === 'graceful') {
      c.state = 'half-closed-local'
      c.socket.end()
      event(side, id, 'fin-sent', 'sent FIN: we have finished sending (a polite close). We can still receive until the other side closes too.')
      return ok(`sent FIN on connection #${id}`)
    }
    event(side, id, 'reset-sent', 'sent RST: an abrupt abort. Unread data is discarded and the other side sees "connection reset".')
    c.closeReason = 'we aborted with RST'
    try {
      // resetAndDestroy sends a TCP RST rather than the normal FIN.
      const s = c.socket as net.Socket & { resetAndDestroy?: () => void }
      if (typeof s.resetAndDestroy === 'function' && c.state !== 'connecting') s.resetAndDestroy()
      else s.destroy()
    } catch {
      c.socket.destroy()
    }
    return ok(`aborted connection #${id} with RST`)
  }

  // ---- public API --------------------------------------------------------------------------

  return {
    state() {
      for (const c of conns.values()) sync(c)
      return snapshotState()
    },
    recentEvents: () => [...recent],
    async act(action) {
      if (closing) return fail('the lab is shutting down')
      switch (action.action) {
        case 'server-start':
          return serverStart(action.port, action.framing)
        case 'server-stop':
          return serverStop()
        case 'server-kick':
          return closeConn('server', action.id, action.mode)
        case 'client-connect':
          return clientConnect(action)
        case 'client-send':
          return clientSend(action)
        case 'client-send-hex':
          return clientSendHex(action)
        case 'client-close':
          return closeConn('client', action.id, action.mode)
      }
    },
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    async shutdown() {
      closing = true
      if (flushTimer) clearTimeout(flushTimer)
      const closing_: Array<Promise<void>> = []
      for (const c of conns.values()) {
        for (const t of c.timers) clearTimeout(t)
        c.timers.clear()
        if (c.state !== 'closed') {
          // destroy() finishes asynchronously: wait for the 'close' event so nothing is left half-open.
          closing_.push(new Promise<void>((resolve) => c.socket.once('close', () => resolve())))
          c.socket.destroy()
        }
      }
      await Promise.race([Promise.all(closing_), new Promise<void>((r) => setTimeout(r, 1000))])
      const srv = server
      server = null
      if (srv) {
        await new Promise<void>((resolve) => {
          const t = setTimeout(resolve, 2000)
          srv.close(() => {
            clearTimeout(t)
            resolve()
          })
        })
      }
      listeners.clear()
      log.info('socket lab shut down', { connections: conns.size })
    }
  }
}
