import { useEffect, useState } from 'react'
import { topics } from '@content/learn'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { LogView } from '../../components/LogView'
import { formatUptime } from '../../lib/format'
import { useAppStore } from '../../stores/app-store'
import { SecurityCheck } from './SecurityCheck'

function Stat({ label, value, hint, tone }: { label: string; value: string; hint?: string; tone?: 'ok' }) {
  return (
    <div className="rounded-lg border border-line bg-panel px-4 py-3">
      <div className="text-[11px] uppercase tracking-wide text-fg-subtle">{label}</div>
      <div className={`mt-1 text-lg font-medium tabular-nums ${tone === 'ok' ? 'text-ok' : 'text-fg'}`}>{value}</div>
      {hint && <div className="mt-0.5 text-[11px] text-fg-subtle">{hint}</div>}
    </div>
  )
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-1.5 text-[12.5px]">
      <dt className="text-fg-muted">{k}</dt>
      <dd className="min-w-0 truncate text-right font-mono text-fg" title={v}>
        {v}
      </dd>
    </div>
  )
}

export function Dashboard() {
  const info = useAppStore((s) => s.info)
  const infoError = useAppStore((s) => s.infoError)
  const logs = useAppStore((s) => s.logs)
  const completed = useAppStore((s) => s.completedTopics)
  const services = useAppStore((s) => s.services)
  const [now, setNow] = useState(() => Date.now())

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000)
    return () => clearInterval(id)
  }, [])

  const done = topics.filter((t) => completed[t.id]).length

  return (
    <div className="fade-in mx-auto max-w-6xl space-y-4 p-6">
      <div>
        <h1 className="text-xl font-medium tracking-tight">Dashboard</h1>
        <p className="mt-1 text-sm text-fg-muted">
          Everything on this page is measured, not made up. Labs that have not been built yet say so instead of showing
          placeholder numbers.
        </p>
      </div>

      {infoError && (
        <div role="alert" className="rounded-md border border-bad/40 bg-bad/10 px-3 py-2 text-sm text-bad">
          Could not read application info: {infoError}
        </div>
      )}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        <Stat label="Application" value={info ? formatUptime(now - info.startedAt) : '...'} hint="uptime" tone="ok" />
        <Stat
          label="Servers"
          value={`${services.filter((s) => s.state === 'running').length} / ${services.length} running`}
          hint="supervised child processes"
          tone={services.length > 0 && services.every((s) => s.state === 'running') ? 'ok' : undefined}
        />
        <Stat label="Clients" value="none yet" hint="connect from milestone 3" />
        <Stat label="Messages" value="not measured" hint="counted from milestone 4" />
        <Stat label="Learning" value={`${done} / ${topics.length}`} hint="topics done this session" />
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="Runtime" subtitle="Read from the running main process" action={<Badge tone="ok">live</Badge>}>
          {info ? (
            <dl className="divide-y divide-line" data-testid="runtime-info">
              <Row k="App version" v={info.version} />
              <Row k="Electron" v={info.electron} />
              <Row k="Chromium" v={info.chrome} />
              <Row k="Node.js (inside Electron)" v={info.node} />
              <Row k="Operating system" v={`${info.platform} ${info.arch} (${info.osRelease})`} />
              <Row k="Main process PID" v={String(info.pid)} />
              <Row k="Mode" v={info.isDev ? 'development' : info.isPackaged ? 'packaged' : 'built, unpackaged'} />
              <Row
                k="Window settings (configured)"
                v={`isolation ${info.webPreferences.contextIsolation ? 'on' : 'OFF'} · sandbox ${
                  info.webPreferences.sandbox ? 'on' : 'OFF'
                } · node ${info.webPreferences.nodeIntegration ? 'ON' : 'off'}`}
              />
              <Row k="Log file" v={info.logFile} />
            </dl>
          ) : (
            <p className="text-sm text-fg-muted">Loading...</p>
          )}
        </Card>
        <SecurityCheck />
      </div>

      <Card title="Event log" subtitle="Live feed from the main process (also written to the log file)">
        <LogView logs={logs} />
      </Card>
    </div>
  )
}
