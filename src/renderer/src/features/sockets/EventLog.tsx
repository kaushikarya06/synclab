import { useEffect, useRef } from 'react'
import type { SocketEvent } from '@shared/network/schemas'
import { Badge } from '../../components/ui/Badge'

const TONE: Record<SocketEvent['kind'], 'ok' | 'bad' | 'warn' | 'accent' | 'neutral'> = {
  listening: 'ok',
  stopped: 'neutral',
  accept: 'ok',
  connecting: 'neutral',
  connect: 'ok',
  refused: 'bad',
  write: 'accent',
  data: 'accent',
  frame: 'ok',
  'fin-sent': 'warn',
  'fin-received': 'warn',
  'reset-sent': 'bad',
  close: 'neutral',
  error: 'bad',
  info: 'neutral'
}

function clock(ts: number): string {
  const d = new Date(ts)
  const p = (n: number, w = 2): string => String(n).padStart(w, '0')
  return `${p(d.getHours())}:${p(d.getMinutes())}:${p(d.getSeconds())}.${p(d.getMilliseconds(), 3)}`
}

export function EventLog({ events, onClear }: { events: SocketEvent[]; onClear: () => void }) {
  const box = useRef<HTMLDivElement>(null)
  useEffect(() => {
    const el = box.current
    if (el) el.scrollTop = el.scrollHeight
  }, [events.length])

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <span className="text-[11px] text-fg-subtle">{events.length} events, oldest first. Times are real, to the millisecond.</span>
        <button type="button" onClick={onClear} className="rounded-md border border-line-strong px-2 py-0.5 text-[11px] text-fg-muted hover:bg-raised hover:text-fg" data-testid="log-clear">
          Clear view
        </button>
      </div>
      <div ref={box} className="max-h-96 overflow-auto rounded-md border border-line bg-canvas" data-testid="socket-log" role="log" aria-live="off">
        {events.length === 0 ? (
          <p className="p-3 text-[12.5px] text-fg-subtle">Nothing yet. Start the server and connect a client.</p>
        ) : (
          <table className="w-full text-left text-[12px]">
            <tbody className="divide-y divide-line font-mono">
              {events.map((e) => (
                <tr key={e.seq} data-kind={e.kind} data-conn={e.conn ?? ''} data-side={e.side}>
                  <td className="whitespace-nowrap px-2 py-1 align-top text-fg-subtle">{clock(e.ts)}</td>
                  <td className="whitespace-nowrap px-2 py-1 align-top text-fg-muted">{e.side === 'system' ? 'system' : `${e.side}${e.conn !== null ? ` #${e.conn}` : ''}`}</td>
                  <td className="px-2 py-1 align-top">
                    <Badge tone={TONE[e.kind]}>{e.kind}</Badge>
                  </td>
                  <td className="px-2 py-1 align-top font-sans text-fg">
                    {e.detail}
                    {e.hex && <div className="mt-0.5 font-mono text-[11px] text-fg-subtle">{e.hex}</div>}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
    </div>
  )
}
