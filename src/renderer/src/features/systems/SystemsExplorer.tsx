import type { SystemSnapshot } from '@shared/ipc-contract'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { Sparkline } from '../../components/ui/Sparkline'
import { formatBytes, formatMs, formatUptime } from '../../lib/format'
import { useAppStore } from '../../stores/app-store'
import { ServiceCard } from './ServiceCard'
import { useSnapshots } from './useSnapshots'

/** What Electron's process type names mean, in plain words. */
const TYPE_ROLE: Record<string, string> = {
  Browser: 'main process',
  Tab: 'renderer (the page you see)',
  GPU: 'graphics',
  Utility: 'helper process'
}

const sum = (xs: number[]): number => xs.reduce((a, b) => a + b, 0)
const totalMemory = (s: SystemSnapshot): number => sum(s.processes.map((p) => p.workingSetBytes))
const totalCpu = (s: SystemSnapshot): number => sum(s.processes.map((p) => p.cpuPercent))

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

function Metric({ title, value, children }: { title: string; value: string; children: React.ReactNode }) {
  return (
    <div className="rounded-lg border border-line bg-panel p-3">
      <div className="text-[11px] uppercase tracking-wide text-fg-subtle">{title}</div>
      <div className="mb-1 mt-0.5 font-mono text-base tabular-nums text-fg">{value}</div>
      {children}
    </div>
  )
}

export function SystemsExplorer() {
  const { latest, history, error } = useSnapshots()
  const services = useAppStore((s) => s.services)
  const openTopic = useAppStore((s) => s.openTopic)

  return (
    <div className="fade-in mx-auto max-w-6xl space-y-4 p-6">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-medium tracking-tight">Systems Explorer</h1>
          <p className="mt-1 max-w-2xl text-sm text-fg-muted">
            A live look at the processes that make up SyncLab, and at the supervisor that keeps one of them alive. Every number is
            read from the operating system or Electron once a second. Nothing here is simulated.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openTopic('process-supervision')}
          className="shrink-0 rounded-md border border-line-strong px-3 py-1.5 text-xs text-fg-muted transition-colors hover:bg-raised hover:text-fg"
        >
          Open the lesson
        </button>
      </div>

      {error && (
        <div role="alert" className="rounded-md border border-bad/40 bg-bad/10 px-3 py-2 text-sm text-bad">
          Could not read a system snapshot: {error}
        </div>
      )}

      <Card
        title="Supervised processes"
        subtitle="Started and watched by the main process. Try the real-fault buttons and watch what the supervisor does."
        action={<Badge tone="ok">real</Badge>}
      >
        <div className="space-y-3" data-testid="services">
          {services.length === 0 ? (
            <p className="text-sm text-fg-muted">Loading...</p>
          ) : (
            services.map((s) => <ServiceCard key={s.name} service={s} />)
          )}
        </div>
      </Card>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Metric title="SyncLab memory" value={latest ? formatBytes(totalMemory(latest)) : '...'}>
          <Sparkline label="SyncLab total memory" values={history.map(totalMemory)} format={formatBytes} />
        </Metric>
        <Metric title="SyncLab CPU" value={latest ? `${totalCpu(latest).toFixed(1)} %` : '...'}>
          <Sparkline label="SyncLab total CPU" values={history.map(totalCpu)} format={(n) => `${n.toFixed(1)} %`} />
        </Metric>
        <Metric title="Main loop lateness (p99)" value={latest ? formatMs(latest.eventLoop.p99Ms) : '...'}>
          <Sparkline label="Main process event loop lateness" values={history.map((h) => h.eventLoop.p99Ms)} format={formatMs} stroke="var(--color-warn)" />
        </Metric>
        <Metric title="Free system memory" value={latest ? formatBytes(latest.os.freeMemBytes) : '...'}>
          <Sparkline label="Free system memory" values={history.map((h) => h.os.freeMemBytes)} format={formatBytes} stroke="var(--color-ok)" />
        </Metric>
      </div>

      <Card
        title="Processes of this app"
        subtitle="From Electron's own process list. Task Manager or Activity Monitor shows the same PIDs."
        action={<Badge tone="ok">live</Badge>}
      >
        {latest ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12.5px]" data-testid="process-table">
              <thead>
                <tr className="border-b border-line text-[10px] uppercase tracking-wide text-fg-subtle">
                  <th className="py-1.5 pr-4 font-medium">PID</th>
                  <th className="py-1.5 pr-4 font-medium">Kind</th>
                  <th className="py-1.5 pr-4 font-medium">Name</th>
                  <th className="py-1.5 pr-4 text-right font-medium">CPU</th>
                  <th className="py-1.5 pr-4 text-right font-medium">Memory</th>
                  <th className="py-1.5 font-medium">Role</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line font-mono">
                {latest.processes.map((p) => (
                  <tr key={p.pid} data-pid={p.pid} data-supervised={p.supervisedAs ?? ''}>
                    <td className="py-1.5 pr-4 tabular-nums text-fg">{p.pid}</td>
                    <td className="py-1.5 pr-4 text-fg-muted">{p.type}</td>
                    <td className="max-w-56 truncate py-1.5 pr-4 text-fg-muted" title={p.name}>
                      {p.name}
                    </td>
                    <td className="py-1.5 pr-4 text-right tabular-nums text-fg">{p.cpuPercent.toFixed(1)} %</td>
                    <td className="py-1.5 pr-4 text-right tabular-nums text-fg">{formatBytes(p.workingSetBytes)}</td>
                    <td className="py-1.5 font-sans text-fg-muted">
                      {p.supervisedAs ? <Badge tone="accent">supervised: {p.supervisedAs}</Badge> : (TYPE_ROLE[p.type] ?? p.type)}
                    </td>
                  </tr>
                ))}
              </tbody>
              <tfoot>
                <tr className="border-t border-line-strong font-mono">
                  <td className="py-1.5 pr-4 font-sans text-fg-muted" colSpan={3}>
                    Total ({latest.processes.length} processes)
                  </td>
                  <td className="py-1.5 pr-4 text-right tabular-nums text-fg">{totalCpu(latest).toFixed(1)} %</td>
                  <td className="py-1.5 pr-4 text-right tabular-nums text-fg">{formatBytes(totalMemory(latest))}</td>
                  <td />
                </tr>
              </tfoot>
            </table>
          </div>
        ) : (
          <p className="text-sm text-fg-muted">Loading...</p>
        )}
      </Card>

      <div className="grid gap-4 lg:grid-cols-2">
        <Card title="This computer" subtitle="From the operating system">
          {latest ? (
            <dl className="divide-y divide-line" data-testid="os-info">
              <Row k="System" v={`${latest.os.platform} ${latest.os.arch} (${latest.os.release})`} />
              <Row k="Processor" v={`${latest.os.cpuModel}`} />
              <Row k="Logical CPUs" v={String(latest.os.cpuCount)} />
              <Row k="Memory (free / total)" v={`${formatBytes(latest.os.freeMemBytes)} / ${formatBytes(latest.os.totalMemBytes)}`} />
              <Row k="Computer uptime" v={formatUptime(latest.os.uptimeSec * 1000)} />
              <Row k="Load average (1, 5, 15 min)" v={latest.os.loadAvg ? latest.os.loadAvg.join(', ') : 'not available on Windows'} />
            </dl>
          ) : (
            <p className="text-sm text-fg-muted">Loading...</p>
          )}
        </Card>
        <Card title="The main process" subtitle="The program at the centre of SyncLab">
          {latest ? (
            <dl className="divide-y divide-line">
              <Row k="PID" v={String(latest.main.pid)} />
              <Row k="Uptime" v={formatUptime(latest.main.uptimeSec * 1000)} />
              <Row k="Memory in use (resident)" v={formatBytes(latest.main.rssBytes)} />
              <Row k="JavaScript heap (used / reserved)" v={`${formatBytes(latest.main.heapUsedBytes)} / ${formatBytes(latest.main.heapTotalBytes)}`} />
              <Row k="Timer floor (smallest lateness seen)" v={formatMs(latest.eventLoop.minMs)} />
              <Row k="Event-loop lateness, average" v={formatMs(latest.eventLoop.meanMs)} />
              <Row k="Event-loop lateness, p99 (1 in 100 is worse)" v={formatMs(latest.eventLoop.p99Ms)} />
              <Row k="Event-loop lateness, worst" v={formatMs(latest.eventLoop.maxMs)} />
              <Row k="Samples in the window" v={String(latest.eventLoop.samples)} />
            </dl>
          ) : (
            <p className="text-sm text-fg-muted">Loading...</p>
          )}
          <p className="mt-3 text-xs leading-relaxed text-fg-subtle">
            Lateness is how long after its scheduled time a 20 ms timer actually fires. Computer clocks tick in coarse steps
            (about 15.6 ms on Windows by default), so an idle process can show a steady lateness of several milliseconds.
            That constant is the <i>timer floor</i> above; only the part of the average, p99 and worst values that rises
            <i>above</i> the floor means the process was busy.
          </p>
        </Card>
      </div>

      <Card title="Experiments">
        <ol className="list-decimal space-y-2 pl-5 text-[13px] leading-relaxed text-fg-muted">
          <li>
            Click <b className="text-fg">Crash it</b>. Watch the state change to <i>backoff</i>, the countdown, then a new PID. Click it
            again quickly: the delay doubles each time, and after five crashes in a row the supervisor gives up.
          </li>
          <li>
            Click <b className="text-fg">Hang it</b>. The process stays alive but cannot answer. After three missed health checks the supervisor
            kills and restarts it. A crash you can see; a hang you can only detect by asking.
          </li>
          <li>
            Open Task Manager (Windows) or Activity Monitor (macOS), find the PID in the table above, end that process there, and watch
            the supervisor notice.
          </li>
        </ol>
      </Card>
    </div>
  )
}
