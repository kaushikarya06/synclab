import { describe, expect, it, vi } from 'vitest'
import { CHANNELS } from '../../src/shared/channels'
import { createIpcRegistry, type IpcEventLike } from '../../src/main/ipc-core'
import type { Logger } from '../../src/main/logger'

type Listener = (event: IpcEventLike, ...args: unknown[]) => unknown

function setup(trusted = (url: string | undefined) => url === 'app://synclab/index.html') {
  const listeners = new Map<string, Listener>()
  const log: Logger = {
    debug: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    child: () => log
  }
  const registry = createIpcRegistry({
    ipcMain: { handle: (channel, listener) => void listeners.set(channel, listener) },
    isTrustedUrl: trusted,
    log
  })
  const call = (channel: string, event: IpcEventLike, ...args: unknown[]) => {
    const listener = listeners.get(channel)
    if (!listener) throw new Error('not registered')
    return Promise.resolve(listener(event, ...args))
  }
  return { registry, call, log }
}

const good: IpcEventLike = { senderFrame: { url: 'app://synclab/index.html' } }

describe('secure IPC registry', () => {
  it('answers a valid request from the trusted origin', async () => {
    const { registry, call } = setup()
    registry.handle(CHANNELS.logGetRecent, ({ limit }) => [
      { ts: 'now', level: 'info', scope: 'test', msg: `limit ${limit}` }
    ])
    await expect(call(CHANNELS.logGetRecent, good, { limit: 5 })).resolves.toEqual([
      { ts: 'now', level: 'info', scope: 'test', msg: 'limit 5' }
    ])
  })

  it('rejects an untrusted sender before running the handler', async () => {
    const { registry, call, log } = setup()
    const handler = vi.fn(() => [])
    registry.handle(CHANNELS.logGetRecent, handler)
    await expect(call(CHANNELS.logGetRecent, { senderFrame: { url: 'https://evil.example/' } }, { limit: 5 })).rejects.toThrow(
      'Untrusted sender'
    )
    await expect(call(CHANNELS.logGetRecent, { senderFrame: null }, { limit: 5 })).rejects.toThrow('Untrusted sender')
    expect(handler).not.toHaveBeenCalled()
    expect(log.warn).toHaveBeenCalled()
  })

  it('rejects malformed payloads', async () => {
    const { registry, call } = setup()
    const handler = vi.fn(() => [])
    registry.handle(CHANNELS.logGetRecent, handler)
    for (const bad of [undefined, null, 'x', {}, { limit: 0 }, { limit: 501 }, { limit: 1.5 }, { limit: '5' }]) {
      await expect(call(CHANNELS.logGetRecent, good, bad)).rejects.toThrow('Invalid request')
    }
    expect(handler).not.toHaveBeenCalled()
  })

  it('strips unexpected fields from responses', async () => {
    const { registry, call } = setup()
    registry.handle(CHANNELS.appOpenExternal, () => ({ opened: true, secret: 'leak' }) as { opened: boolean })
    const result = await call(CHANNELS.appOpenExternal, good, { url: 'https://example.com' })
    expect(result).toEqual({ opened: true })
  })

  it('rejects a handler response that breaks the contract', async () => {
    const { registry, call } = setup()
    registry.handle(CHANNELS.appOpenExternal, () => ({ opened: 'yes' }) as unknown as { opened: boolean })
    await expect(call(CHANNELS.appOpenExternal, good, { url: 'https://example.com' })).rejects.toThrow()
  })
})
