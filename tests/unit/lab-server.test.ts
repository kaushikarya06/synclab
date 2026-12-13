import { describe, expect, it } from 'vitest'
import { createLabServer, MAX_HANG_MS, type LabServerEnv } from '../../src/main/children/lab-server-core'

function setup() {
  const sent: unknown[] = []
  const exits: number[] = []
  const waits: number[] = []
  const logs: string[] = []
  let clock = 1000
  const env: LabServerEnv = {
    pid: 4242,
    send: (m) => sent.push(m),
    exit: (c) => exits.push(c),
    mono: () => clock,
    rssBytes: () => 55_000_000,
    busyWait: (ms) => waits.push(ms),
    log: (m) => logs.push(m)
  }
  return { server: createLabServer(env), sent, exits, waits, logs, advance: (ms: number) => (clock += ms) }
}

describe('lab server child', () => {
  it('announces readiness with its pid', () => {
    const t = setup()
    t.server.start()
    expect(t.sent).toEqual([{ type: 'ready', pid: 4242 }])
  })

  it('answers a ping with the same id, its uptime and its memory', () => {
    const t = setup()
    t.server.start()
    t.advance(1500)
    t.server.handle({ type: 'ping', id: 7 })
    expect(t.sent[1]).toEqual({ type: 'pong', id: 7, uptimeMs: 1500, rssBytes: 55_000_000 })
  })

  it('ignores a ping without a numeric id', () => {
    const t = setup()
    t.server.handle({ type: 'ping' })
    t.server.handle({ type: 'ping', id: 'x' })
    expect(t.sent).toEqual([])
  })

  it('exits 0 on shutdown and 1 on a deliberate crash', () => {
    const a = setup()
    a.server.handle({ type: 'shutdown' })
    expect(a.exits).toEqual([0])
    const b = setup()
    b.server.handle({ type: 'crash', mode: 'exit' })
    expect(b.exits).toEqual([1])
  })

  it('hangs for the requested time, capped, never negative', () => {
    const t = setup()
    t.server.handle({ type: 'hang', ms: 5000 })
    t.server.handle({ type: 'hang', ms: 10 ** 9 })
    t.server.handle({ type: 'hang', ms: -5 })
    t.server.handle({ type: 'hang', ms: 'long' })
    expect(t.waits).toEqual([5000, MAX_HANG_MS, 0, 0])
  })

  it('ignores garbage without crashing', () => {
    const t = setup()
    for (const junk of [null, undefined, 5, 'ping', [], {}, { type: 'nope' }]) t.server.handle(junk)
    expect(t.sent).toEqual([])
    expect(t.exits).toEqual([])
  })
})
