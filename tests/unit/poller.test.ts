import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { startPolling } from '../../src/renderer/src/lib/poller'

beforeEach(() => vi.useFakeTimers())
afterEach(() => vi.useRealTimers())

describe('startPolling', () => {
  it('waits for each answer, then the interval, before asking again', async () => {
    const fetch = vi.fn(async () => 1)
    const stop = startPolling(fetch, () => undefined, () => undefined, 1000)
    await vi.advanceTimersByTimeAsync(0)
    expect(fetch).toHaveBeenCalledTimes(1)
    await vi.advanceTimersByTimeAsync(3000)
    expect(fetch).toHaveBeenCalledTimes(4)
    stop()
  })

  it('never overlaps requests: a slow answer delays the next one', async () => {
    let inFlight = 0
    let maxInFlight = 0
    const fetch = async (): Promise<number> => {
      inFlight += 1
      maxInFlight = Math.max(maxInFlight, inFlight)
      await new Promise((r) => setTimeout(r, 3000))
      inFlight -= 1
      return 1
    }
    const stop = startPolling(fetch, () => undefined, () => undefined, 100)
    await vi.advanceTimersByTimeAsync(20_000)
    expect(maxInFlight).toBe(1)
    stop()
  })

  it('React development mode (start, stop, start again) still gives exactly ONE loop', async () => {
    let calls = 0
    let release: (() => void) | undefined
    const slowFirst = (): Promise<number> => {
      calls += 1
      // The first request is still in flight when the effect is stopped and restarted.
      return calls === 1 ? new Promise<number>((r) => (release = () => r(1))) : Promise.resolve(calls)
    }
    const samples: number[] = []
    const stopFirst = startPolling(slowFirst, (v) => samples.push(v), () => undefined, 1000)
    stopFirst()
    const stopSecond = startPolling(slowFirst, (v) => samples.push(v), () => undefined, 1000)
    release?.() // the stopped loop's answer arrives late: it must be ignored and must not reschedule
    await vi.advanceTimersByTimeAsync(5000)
    expect(calls).toBe(1 + 1 + 5) // 1 abandoned + the second loop's first call + one per second
    expect(samples).not.toContain(1)
    stopSecond()
  })

  it('stop() prevents any further calls and drops a late answer', async () => {
    const fetch = vi.fn(async () => 1)
    const seen: number[] = []
    const stop = startPolling(fetch, (v) => seen.push(v), () => undefined, 1000)
    await vi.advanceTimersByTimeAsync(0)
    stop()
    await vi.advanceTimersByTimeAsync(10_000)
    expect(fetch).toHaveBeenCalledTimes(1)
  })

  it('reports errors and keeps polling', async () => {
    let n = 0
    const errors: unknown[] = []
    const stop = startPolling(
      async () => {
        n += 1
        if (n === 1) throw new Error('boom')
        return n
      },
      () => undefined,
      (e) => errors.push(e),
      1000
    )
    await vi.advanceTimersByTimeAsync(2500)
    expect(errors).toHaveLength(1)
    expect(n).toBe(3)
    stop()
  })
})
