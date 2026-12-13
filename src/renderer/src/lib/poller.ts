/**
 * Calls `fetch` repeatedly, waiting `intervalMs` AFTER each answer arrives (so a slow
 * answer can never pile up requests). Returns a function that stops it.
 *
 * Every call to startPolling owns its own `stopped` flag. That matters in React
 * development mode, which starts an effect, stops it, and starts it again on purpose:
 * a flag shared between runs would let the "stopped" first loop wake up, see the flag
 * switched back on, and keep running next to the second one. Two loops that both read
 * "CPU used since the last call" would then corrupt each other's measurements.
 */
export function startPolling<T>(
  fetch: () => Promise<T>,
  onSample: (value: T) => void,
  onError: (error: unknown) => void,
  intervalMs: number
): () => void {
  let stopped = false
  let timer: ReturnType<typeof setTimeout> | undefined

  const tick = async (): Promise<void> => {
    try {
      const value = await fetch()
      if (!stopped) onSample(value)
    } catch (error) {
      if (!stopped) onError(error)
    }
    if (!stopped) timer = setTimeout(() => void tick(), intervalMs)
  }
  void tick()

  return () => {
    stopped = true
    clearTimeout(timer)
  }
}
