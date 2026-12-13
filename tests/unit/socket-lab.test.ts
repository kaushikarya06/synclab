import net from 'node:net'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createSocketLab, LIMITS, type SocketLab } from '../../src/main/socket-lab'
import type { Logger } from '../../src/main/logger'
import type { SocketEvent } from '../../src/shared/network/schemas'

const noopLog: Logger = { debug() {}, info() {}, warn() {}, error() {}, child: () => noopLog }

/** These tests use REAL sockets on 127.0.0.1: nothing is mocked. */
let lab: SocketLab
beforeEach(() => {
  lab = createSocketLab({ net, log: noopLog, now: Date.now })
})
afterEach(async () => {
  await lab.shutdown()
})

async function waitFor<T>(fn: () => T | undefined | false, ms = 3000): Promise<T> {
  const end = Date.now() + ms
  for (;;) {
    const v = fn()
    if (v) return v
    if (Date.now() > end) throw new Error('timed out waiting; events: ' + JSON.stringify(lab.recentEvents().map((e) => `${e.side}#${e.conn} ${e.kind} ${e.detail}`), null, 1))
    await new Promise((r) => setTimeout(r, 10))
  }
}
const events = (pred: (e: SocketEvent) => boolean): SocketEvent[] => lab.recentEvents().filter(pred)
const conn = (id: number) => lab.state().connections.find((c) => c.id === id)

async function startServer(framing: 'raw' | 'newline' | 'length-prefix' = 'newline', port = 0): Promise<number> {
  const r = await lab.act({ action: 'server-start', port, framing })
  expect(r.ok, r.message).toBe(true)
  return lab.state().server.port!
}
async function connect(port: number, framing: 'raw' | 'newline' | 'length-prefix' = 'newline', host = '127.0.0.1'): Promise<number> {
  const r = await lab.act({ action: 'client-connect', host, port, framing, noDelay: true })
  expect(r.ok, r.message).toBe(true)
  const id = Number(/#(\d+)/.exec(r.message)![1])
  await waitFor(() => conn(id)?.state === 'open')
  return id
}
const send = (id: number, messages: string[], delivery: 'separate' | 'joined' | 'dribble' = 'separate', pieceSize = 4) =>
  lab.act({ action: 'client-send', id, messages, delivery, pieceSize })

describe('server', () => {
  it('listens on loopback only, on a port the operating system chose', async () => {
    const port = await startServer()
    const s = lab.state().server
    expect(s).toMatchObject({ state: 'listening', address: '127.0.0.1' })
    expect(port).toBeGreaterThan(1023)
  })

  it('refuses a second start, low ports and a busy port, with clear messages', async () => {
    const port = await startServer()
    expect((await lab.act({ action: 'server-start', port: 0, framing: 'raw' })).message).toMatch(/already listening/)
    await lab.act({ action: 'server-stop' })
    expect((await lab.act({ action: 'server-start', port: 80, framing: 'raw' })).message).toMatch(/1024/)

    const blocker = net.createServer().listen({ host: '127.0.0.1', port })
    await new Promise((r) => blocker.once('listening', r))
    const busy = await lab.act({ action: 'server-start', port, framing: 'raw' })
    expect(busy.ok).toBe(false)
    expect(busy.message).toMatch(/already in use/)
    await new Promise((r) => blocker.close(r))
  })

  it('stop closes the listener and every connection', async () => {
    const port = await startServer()
    const id = await connect(port)
    expect((await lab.act({ action: 'server-stop' })).ok).toBe(true)
    await waitFor(() => conn(id)?.state === 'closed')
    expect(lab.state().server.state).toBe('stopped')
    expect(events((e) => e.kind === 'stopped')).toHaveLength(1)
    expect((await lab.act({ action: 'server-stop' })).ok).toBe(false)
  })
})

describe('framed echo over real TCP', () => {
  for (const framing of ['newline', 'length-prefix'] as const) {
    it(`${framing}: three messages in ONE write come back as three replies`, async () => {
      const port = await startServer(framing)
      const id = await connect(port, framing)
      await send(id, ['one', 'two', 'héllo'], 'joined')
      await waitFor(() => conn(id)!.messagesIn === 3)
      const replies = events((e) => e.side === 'client' && e.kind === 'frame').map((e) => e.detail)
      expect(replies.join('|')).toContain('echo: one')
      expect(replies.join('|')).toContain('echo: two')
      expect(replies.join('|')).toContain('echo: héllo')
      const serverSide = lab.state().connections.find((c) => c.side === 'server')!
      expect(serverSide.messagesIn).toBe(3)
    })

    it(`${framing}: a message written one byte at a time still arrives whole`, async () => {
      const port = await startServer(framing)
      const id = await connect(port, framing)
      await send(id, ['hello world'], 'dribble', 1)
      await waitFor(() => conn(id)!.messagesIn === 1, 5000)
      const server = lab.state().connections.find((c) => c.side === 'server')!
      expect(server.messagesIn).toBe(1)
      // Written as many separate pieces 20 ms apart, it should arrive in more than one chunk: this is observed, not forced.
      expect(server.chunksIn).toBeGreaterThan(1)
      expect(events((e) => e.side === 'client' && e.kind === 'frame')[0]!.detail).toContain('echo: hello world')
    })
  }

  it('counts bytes using the operating system sockets', async () => {
    const port = await startServer('newline')
    const id = await connect(port, 'newline')
    await send(id, ['abc'], 'separate')
    await waitFor(() => conn(id)!.messagesIn === 1)
    expect(conn(id)!.bytesOut).toBe(4) // "abc\n"
    expect(conn(id)!.bytesIn).toBe(10) // "echo: abc\n"
  })
})

describe('raw mode has no message boundaries', () => {
  it('the server echoes whatever chunks arrive, with no messages counted', async () => {
    const port = await startServer('raw')
    const id = await connect(port, 'raw')
    await send(id, ['hello'], 'separate')
    await waitFor(() => conn(id)!.bytesIn === 5)
    expect(conn(id)!.messagesIn).toBe(0)
    expect(events((e) => e.side === 'client' && e.kind === 'data')[0]!.hex).toBe('68 65 6c 6c 6f')
  })
})

describe('protocol errors drop the connection, as real servers do', () => {
  it('a client using the wrong framing is disconnected', async () => {
    const port = await startServer('length-prefix')
    const id = await connect(port, 'newline')
    await send(id, ['hello'], 'separate') // "hello\n" read as a 4-byte length = a huge number
    await waitFor(() => conn(id)?.state === 'closed')
    const err = events((e) => e.side === 'server' && e.kind === 'error')[0]!
    expect(err.detail).toMatch(/protocol error/)
    expect(err.detail).toMatch(/maximum/)
  })

  it('an absurd announced length is refused before any memory is spent on it', async () => {
    const port = await startServer('length-prefix')
    const id = await connect(port, 'length-prefix')
    const r = await lab.act({ action: 'client-send-hex', id, hex: 'ff ff ff ff' })
    expect(r.ok).toBe(true)
    await waitFor(() => conn(id)?.state === 'closed')
    expect(events((e) => e.kind === 'error' && e.side === 'server')[0]!.detail).toMatch(/more than the maximum/)
  })

  it('bad hex is rejected without touching the socket', async () => {
    const port = await startServer('raw')
    const id = await connect(port, 'raw')
    expect((await lab.act({ action: 'client-send-hex', id, hex: 'zz' })).ok).toBe(false)
    expect(conn(id)!.bytesOut).toBe(0)
  })

  it('a message containing the newline delimiter is refused before sending', async () => {
    const port = await startServer('newline')
    const id = await connect(port, 'newline')
    const r = await send(id, ['two\nlines'])
    expect(r.ok).toBe(false)
    expect(r.message).toMatch(/newline/)
    expect(conn(id)!.bytesOut).toBe(0)
  })
})

describe('closing: FIN versus RST', () => {
  it('a graceful close sends FIN; the server sees it and the connection closes cleanly on both sides', async () => {
    const port = await startServer('newline')
    const id = await connect(port, 'newline')
    await lab.act({ action: 'client-close', id, mode: 'graceful' })
    await waitFor(() => conn(id)?.state === 'closed')
    expect(events((e) => e.kind === 'fin-sent')).toHaveLength(1)
    await waitFor(() => events((e) => e.kind === 'fin-received' && e.side === 'server').length === 1)
    const server = await waitFor(() => lab.state().connections.find((c) => c.side === 'server' && c.state === 'closed'))
    expect(server.closeReason).toBe('closed normally')
  })

  it('an abort sends RST; the other side reports a reset', async () => {
    const port = await startServer('newline')
    const id = await connect(port, 'newline')
    await lab.act({ action: 'client-close', id, mode: 'reset' })
    await waitFor(() => conn(id)?.state === 'closed')
    expect(events((e) => e.kind === 'reset-sent')).toHaveLength(1)
    const serverClosed = await waitFor(() => lab.state().connections.find((c) => c.side === 'server' && c.state === 'closed'))
    expect(serverClosed.closeReason).toMatch(/reset/)
  })

  it('the server can kick a connection, and a closed connection cannot be used', async () => {
    const port = await startServer('newline')
    const id = await connect(port, 'newline')
    const serverId = (await waitFor(() => lab.state().connections.find((c) => c.side === 'server')))!.id
    expect((await lab.act({ action: 'server-kick', id: serverId, mode: 'graceful' })).ok).toBe(true)
    await waitFor(() => conn(id)?.state === 'closed')
    expect((await send(id, ['late'])).ok).toBe(false)
    expect((await lab.act({ action: 'client-close', id, mode: 'graceful' })).message).toMatch(/already closed/)
  })
})

describe('connection failures are real', () => {
  it('connecting to a port nobody listens on is refused by the operating system', async () => {
    // Find a port that is certainly free by opening and closing a listener.
    const probe = net.createServer().listen({ host: '127.0.0.1', port: 0 })
    await new Promise((r) => probe.once('listening', r))
    const port = (probe.address() as net.AddressInfo).port
    await new Promise((r) => probe.close(r))

    const r = await lab.act({ action: 'client-connect', host: '127.0.0.1', port, framing: 'raw', noDelay: true })
    const id = Number(/#(\d+)/.exec(r.message)![1])
    await waitFor(() => conn(id)?.state === 'closed')
    expect(events((e) => e.kind === 'refused')[0]!.detail).toMatch(/nothing is listening/)
    expect(conn(id)!.closeReason).toMatch(/nothing is listening/)
  })
})

describe('safety limits', () => {
  it('refuses to connect anywhere except this computer, and creates no socket', async () => {
    for (const host of ['8.8.8.8', 'example.com', '192.168.1.1', '0.0.0.0', '127.0.0.1.evil.com']) {
      const r = await lab.act({ action: 'client-connect', host, port: 80, framing: 'raw', noDelay: true })
      expect(r.ok, host).toBe(false)
    }
    expect(lab.state().connections).toHaveLength(0)
    expect(events((e) => e.kind === 'error' && e.side === 'system').length).toBeGreaterThan(0)
  })

  it('limits the number of clients', async () => {
    const port = await startServer('raw')
    for (let i = 0; i < LIMITS.maxClients; i++) await connect(port, 'raw')
    const r = await lab.act({ action: 'client-connect', host: '127.0.0.1', port, framing: 'raw', noDelay: true })
    expect(r.ok).toBe(false)
    expect(r.message).toMatch(/at most/)
  })

  it('limits message and send sizes', async () => {
    const port = await startServer('raw')
    const id = await connect(port, 'raw')
    expect((await send(id, ['x'.repeat(LIMITS.maxMessageBytes + 1)])).ok).toBe(false)
    const many = Array.from({ length: 5 }, () => 'y'.repeat(LIMITS.maxMessageBytes))
    expect((await send(id, many)).message).toMatch(/at most 16384/)
    expect((await lab.act({ action: 'client-send-hex', id, hex: '00 '.repeat(3000) })).ok).toBe(false)
  })

  it('unknown connection ids are rejected', async () => {
    expect((await send(999, ['x'])).ok).toBe(false)
    expect((await lab.act({ action: 'client-close', id: 999, mode: 'graceful' })).ok).toBe(false)
    expect((await lab.act({ action: 'server-kick', id: 999, mode: 'graceful' })).ok).toBe(false)
  })

  it('shutdown closes everything and further actions are refused', async () => {
    const port = await startServer('raw')
    const id = await connect(port, 'raw')
    await lab.shutdown()
    expect(conn(id)!.state).toBe('closed')
    // Nothing may still be listening on the port.
    await expect(new Promise<void>((resolve, reject) => {
      const s = net.connect({ host: '127.0.0.1', port })
      s.once('connect', () => { s.destroy(); resolve() })
      s.once('error', reject)
    })).rejects.toMatchObject({ code: 'ECONNREFUSED' })
    expect((await lab.act({ action: 'server-start', port: 0, framing: 'raw' })).ok).toBe(false)
  })

  it('keeps only a bounded number of finished connections', async () => {
    const port = await startServer('raw')
    for (let i = 0; i < 24; i++) {
      const id = await connect(port, 'raw')
      await lab.act({ action: 'client-close', id, mode: 'graceful' })
      await waitFor(() => conn(id)?.state === 'closed')
    }
    await waitFor(() => lab.state().connections.every((c) => c.state === 'closed'))
    expect(lab.state().connections.length).toBeLessThanOrEqual(20)
  })
})

describe('updates for the UI', () => {
  it('pushed updates carry current byte counters, not only state() snapshots', async () => {
    const port = await startServer('newline')
    const id = await connect(port, 'newline')
    let lastBytesOut = -1
    const off = lab.subscribe((u) => {
      const c = u.state.connections.find((x) => x.id === id)
      if (c) lastBytesOut = c.bytesOut
    })
    await send(id, ['abc'], 'separate')
    await waitFor(() => lastBytesOut === 4) // "abc\n"
    off()
  })

  it('pushes state and only the new events, batched', async () => {
    const got: Array<{ events: number; listening: boolean }> = []
    const off = lab.subscribe((u) => got.push({ events: u.events.length, listening: u.state.server.state === 'listening' }))
    await startServer('raw')
    await waitFor(() => got.length > 0)
    expect(got[0]).toEqual({ events: 1, listening: true })
    off()
    const before = got.length
    await lab.act({ action: 'server-stop' })
    await new Promise((r) => setTimeout(r, 80))
    expect(got.length).toBe(before)
  })

  it('keeps a bounded event history', async () => {
    const port = await startServer('raw')
    const id = await connect(port, 'raw')
    for (let i = 0; i < 250; i++) await send(id, ['x'], 'separate')
    await waitFor(() => conn(id)!.bytesIn >= 250, 5000)
    expect(lab.recentEvents().length).toBeLessThanOrEqual(400)
    const seqs = lab.recentEvents().map((e) => e.seq)
    expect([...seqs].sort((a, b) => a - b)).toEqual(seqs) // strictly ordered
  })
})
