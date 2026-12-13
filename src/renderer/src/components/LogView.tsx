import { useEffect, useMemo, useRef, useState } from 'react'
import type { LogEntry, LogLevel } from '@shared/ipc-contract'
import { formatClock } from '../lib/format'

const LEVEL_COLOR: Record<LogLevel, string> = {
  debug: 'text-fg-subtle',
  info: 'text-accent',
  warn: 'text-warn',
  error: 'text-bad'
}

const FILTERS: Array<{ id: 'all' | 'warn'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'warn', label: 'Warnings and errors' }
]

/** A terminal-style live feed of real log entries from the main process. */
export function LogView({ logs }: { logs: LogEntry[] }) {
  const [filter, setFilter] = useState<'all' | 'warn'>('all')
  const boxRef = useRef<HTMLDivElement>(null)
  const stickRef = useRef(true)

  const visible = useMemo(
    () => (filter === 'all' ? logs : logs.filter((l) => l.level === 'warn' || l.level === 'error')),
    [logs, filter]
  )

  useEffect(() => {
    const box = boxRef.current
    if (box && stickRef.current) box.scrollTop = box.scrollHeight
  }, [visible])

  return (
    <div>
      <div className="mb-2 flex items-center gap-1" role="group" aria-label="Log filter">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setFilter(f.id)}
            aria-pressed={filter === f.id}
            className={`rounded px-2 py-0.5 text-[11px] ${
              filter === f.id ? 'bg-raised text-fg' : 'text-fg-muted hover:text-fg'
            }`}
          >
            {f.label}
          </button>
        ))}
        <span className="ml-auto font-mono text-[11px] text-fg-subtle">{visible.length} entries</span>
      </div>
      <div
        ref={boxRef}
        onScroll={(e) => {
          const el = e.currentTarget
          stickRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24
        }}
        role="log"
        aria-live="off"
        className="h-56 overflow-y-auto rounded-md border border-line bg-canvas p-2 font-mono text-[11.5px] leading-5"
      >
        {visible.length === 0 && <p className="text-fg-subtle">No entries yet.</p>}
        {visible.map((l, i) => (
          <div key={`${l.ts}-${i}`} className="flex gap-2 whitespace-pre-wrap break-all">
            <span className="shrink-0 text-fg-subtle">{formatClock(l.ts)}</span>
            <span className={`w-10 shrink-0 uppercase ${LEVEL_COLOR[l.level]}`}>{l.level}</span>
            <span className="shrink-0 text-fg-muted">[{l.scope}]</span>
            <span className="text-fg">
              {l.msg}
              {l.fields && <span className="text-fg-subtle"> {JSON.stringify(l.fields)}</span>}
            </span>
          </div>
        ))}
      </div>
    </div>
  )
}
