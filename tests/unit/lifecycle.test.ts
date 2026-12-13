import { describe, expect, it, vi } from 'vitest'
import { createLifecycle } from '../../src/main/lifecycle'
import type { Logger } from '../../src/main/logger'

const log: Logger = { debug: vi.fn(), info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: () => log }

describe('lifecycle shutdown', () => {
  it('runs hooks in reverse registration order', async () => {
    const order: string[] = []
    const lc = createLifecycle(log)
    lc.register('database', () => void order.push('database'))
    lc.register('server', () => void order.push('server'))
    lc.register('window', () => void order.push('window'))
    const results = await lc.shutdown('test')
    expect(order).toEqual(['window', 'server', 'database'])
    expect(results.every((r) => r.ok)).toBe(true)
  })

  it('is idempotent: hooks run once even if shutdown is called repeatedly', async () => {
    const hook = vi.fn()
    const lc = createLifecycle(log)
    lc.register('once', hook)
    expect(lc.isShuttingDown()).toBe(false)
    const [a, b] = await Promise.all([lc.shutdown('first'), lc.shutdown('second')])
    expect(hook).toHaveBeenCalledTimes(1)
    expect(a).toBe(b)
    expect(lc.isShuttingDown()).toBe(true)
  })

  it('a failing hook does not stop the others', async () => {
    const after = vi.fn()
    const lc = createLifecycle(log)
    lc.register('last-to-run', after)
    lc.register('explodes', () => {
      throw new Error('boom')
    })
    const results = await lc.shutdown('test')
    expect(after).toHaveBeenCalled()
    expect(results.find((r) => r.name === 'explodes')).toMatchObject({ ok: false, error: 'boom' })
  })

  it('a stuck hook is abandoned after its timeout', async () => {
    const lc = createLifecycle(log)
    lc.register('stuck', () => new Promise<void>(() => {}), { timeoutMs: 30 })
    const started = Date.now()
    const results = await lc.shutdown('test')
    expect(Date.now() - started).toBeLessThan(2000)
    expect(results[0]).toMatchObject({ name: 'stuck', ok: false, timedOut: true })
  })
})
