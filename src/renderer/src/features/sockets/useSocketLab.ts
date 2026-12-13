import { useEffect, useRef, useState } from 'react'
import type { SocketEvent, SocketState } from '@shared/network/schemas'

const MAX_EVENTS = 600

/** Live Socket Lab state: an initial snapshot, then pushed updates. */
export function useSocketLab(): { state: SocketState | null; events: SocketEvent[]; error: string | null; clear: () => void } {
  const [state, setState] = useState<SocketState | null>(null)
  const [events, setEvents] = useState<SocketEvent[]>([])
  const [error, setError] = useState<string | null>(null)
  const lastSeq = useRef(0)

  useEffect(() => {
    let cancelled = false
    const merge = (incoming: SocketEvent[]): void => {
      const fresh = incoming.filter((e) => e.seq > lastSeq.current)
      if (fresh.length === 0) return
      lastSeq.current = fresh[fresh.length - 1]!.seq
      setEvents((prev) => [...prev, ...fresh].slice(-MAX_EVENTS))
    }
    // Subscribe first, then fetch the snapshot: events are de-duplicated by their sequence number.
    const off = window.synclab.onSocketUpdate((u) => {
      if (cancelled) return
      setState(u.state)
      merge(u.events)
    })
    window.synclab
      .getSocketState()
      .then((snap) => {
        if (cancelled) return
        setState(snap.state)
        merge(snap.events)
      })
      .catch((e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)))
    return () => {
      cancelled = true
      off()
    }
  }, [])

  return { state, events, error, clear: () => setEvents([]) }
}
