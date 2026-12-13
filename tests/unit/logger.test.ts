import { mkdtempSync, readFileSync, existsSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { createLogHub, errorFields } from '../../src/main/logger'

let dir: string
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'synclab-log-'))
})
afterEach(() => rmSync(dir, { recursive: true, force: true }))

describe('log hub', () => {
  it('writes JSON lines and keeps recent entries', () => {
    const hub = createLogHub({ dir, now: () => new Date('2026-01-01T00:00:00.000Z') })
    hub.logger('main').info('hello', { a: 1 })
    hub.logger('main').child('x').warn('careful')
    const lines = readFileSync(hub.filePath, 'utf8').trim().split('\n').map((l) => JSON.parse(l))
    expect(lines).toEqual([
      { ts: '2026-01-01T00:00:00.000Z', level: 'info', scope: 'main', msg: 'hello', fields: { a: 1 } },
      { ts: '2026-01-01T00:00:00.000Z', level: 'warn', scope: 'main:x', msg: 'careful' }
    ])
    expect(hub.recent(1)).toHaveLength(1)
    expect(hub.recent(10)).toHaveLength(2)
  })

  it('respects the minimum level', () => {
    const hub = createLogHub({ dir, minLevel: 'warn' })
    hub.logger('t').info('hidden')
    hub.logger('t').error('shown')
    expect(hub.recent(10).map((e) => e.msg)).toEqual(['shown'])
  })

  it('caps the in-memory history', () => {
    const hub = createLogHub({ dir, maxRecent: 3 })
    for (let i = 0; i < 10; i++) hub.logger('t').info(`m${i}`)
    expect(hub.recent(100).map((e) => e.msg)).toEqual(['m7', 'm8', 'm9'])
  })

  it('rotates the file when it grows too large', () => {
    const hub = createLogHub({ dir, maxBytes: 200 })
    for (let i = 0; i < 20; i++) hub.logger('t').info('x'.repeat(40))
    expect(existsSync(`${hub.filePath}.1`)).toBe(true)
  })

  it('notifies subscribers, supports unsubscribe, and survives a throwing subscriber', () => {
    const hub = createLogHub({ dir })
    const seen: string[] = []
    hub.subscribe(() => {
      throw new Error('bad subscriber')
    })
    const off = hub.subscribe((e) => seen.push(e.msg))
    hub.logger('t').info('one')
    off()
    hub.logger('t').info('two')
    expect(seen).toEqual(['one'])
  })

  it('never throws, even for circular fields or an unwritable directory', () => {
    const hub = createLogHub({ dir })
    const circular: Record<string, unknown> = {}
    circular['self'] = circular
    expect(() => hub.logger('t').info('circ', circular)).not.toThrow()
    const broken = createLogHub({ dir: join(dir, 'file.txt', 'nested') })
    expect(() => broken.logger('t').info('still fine')).not.toThrow()
    expect(broken.recent(1)[0]?.msg).toBe('still fine')
  })

  it('errorFields describes errors and other values', () => {
    expect(errorFields(new TypeError('boom')).name).toBe('TypeError')
    expect(errorFields('plain')).toEqual({ message: 'plain' })
  })
})
