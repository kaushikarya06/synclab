import { useEffect, useState } from 'react'
import type { SystemSnapshot } from '@shared/ipc-contract'
import { startPolling } from '../../lib/poller'

const HISTORY = 60

export interface SnapshotState {
  latest: SystemSnapshot | null
  history: SystemSnapshot[]
  error: string | null
}

/** Polls the main process for a fresh, measured snapshot once a second while the page is open. */
export function useSnapshots(intervalMs = 1000): SnapshotState {
  const [state, setState] = useState<SnapshotState>({ latest: null, history: [], error: null })

  useEffect(
    () =>
      startPolling(
        () => window.synclab.getSystemSnapshot(),
        (snap) => setState((s) => ({ latest: snap, history: [...s.history, snap].slice(-HISTORY), error: null })),
        (err) => setState((s) => ({ ...s, error: err instanceof Error ? err.message : String(err) })),
        intervalMs
      ),
    [intervalMs]
  )

  return state
}
