import { useEffect, useState } from 'react'
import type { ServiceAction, ServiceHealth, ServiceState, ServiceStatus } from '@shared/ipc-contract'
import { Badge } from '../../components/ui/Badge'
import { formatBytes, formatClock, formatMs, formatUptime } from '../../lib/format'

const STATE_TONE: Record<ServiceState, 'ok' | 'warn' | 'bad' | 'neutral' | 'accent'> = {
  running: 'ok',
  starting: 'accent',
  stopping: 'warn',
  backoff: 'warn',
  failed: 'bad',
  stopped: 'neutral'
}

const HEALTH_TONE: Record<ServiceHealth, 'ok' | 'bad' | 'neutral'> = {
  healthy: 'ok',
  unresponsive: 'bad',
  unknown: 'neutral'
}

function Fact({ k, v, title }: { k: string; v: string; title?: string }) {
  return (
    <div className="min-w-0">
      <dt className="text-[10px] uppercase tracking-wide text-fg-subtle">{k}</dt>
      <dd className="mt-0.5 truncate font-mono text-[12.5px] text-fg" title={title ?? v}>
        {v}
      </dd>
    </div>
  )
}

function Btn({
  children,
  onClick,
  disabled,
  tone = 'plain',
  title
}: {
  children: React.ReactNode
  onClick: () => void
  disabled?: boolean
  tone?: 'plain' | 'fault'
  title?: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      title={title}
      className={`rounded-md border px-2.5 py-1 text-xs transition-colors disabled:cursor-not-allowed disabled:opacity-40 ${
        tone === 'fault'
          ? 'border-warn/40 text-warn hover:bg-warn/10'
          : 'border-line-strong text-fg-muted hover:bg-raised hover:text-fg'
      }`}
    >
      {children}
    </button>
  )
}

export function ServiceCard({ service }: { service: ServiceStatus }) {
  const [now, setNow] = useState(() => Date.now())
  const [feedback, setFeedback] = useState<{ ok: boolean; text: string } | null>(null)
  const [pending, setPending] = useState(false)

  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [])

  const run = async (action: ServiceAction): Promise<void> => {
    setPending(true)
    try {
      const result = await window.synclab.serviceAction(service.name, action)
      setFeedback({ ok: result.ok, text: `${action}: ${result.message}` })
    } catch (err) {
      setFeedback({ ok: false, text: `${action}: ${err instanceof Error ? err.message : String(err)}` })
    } finally {
      setPending(false)
    }
  }

  const running = service.state === 'running'
  const retryIn = service.nextRetryAt !== null ? Math.max(0, service.nextRetryAt - now) : null
  const ping = service.lastPing

  return (
    <article className="rounded-md border border-line bg-canvas p-4" data-testid={`service-${service.name}`} data-state={service.state}>
      <header className="flex flex-wrap items-center gap-2">
        <h3 className="font-mono text-[13px] text-fg">{service.name}</h3>
        <span data-testid="service-state">
          <Badge tone={STATE_TONE[service.state]}>{service.state}</Badge>
        </span>
        {running && <Badge tone={HEALTH_TONE[service.health]}>health: {service.health}</Badge>}
        {retryIn !== null && service.state === 'backoff' && (
          <span className="text-[11px] text-warn" data-testid="service-retry">
            restarting in {(retryIn / 1000).toFixed(1)} s
          </span>
        )}
        {service.state === 'failed' && (
          <span className="text-[11px] text-bad">gave up after {service.consecutiveCrashes} crashes in a row</span>
        )}
      </header>
      <p className="mt-1.5 text-xs leading-relaxed text-fg-muted">{service.description}</p>

      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        <Fact k="PID" v={service.pid !== null ? String(service.pid) : '-'} />
        <Fact k="Uptime" v={service.startedAt !== null ? formatUptime(now - service.startedAt) : '-'} />
        <Fact
          k="Crashes"
          v={`${service.crashes} total`}
          title={`${service.consecutiveCrashes} in a row (it gives up after ${service.maxRestarts} restarts in a row)`}
        />
        <Fact
          k="Last answer to ping"
          v={ping ? (ping.ok && ping.rttMs !== null ? formatMs(ping.rttMs) : 'no answer') : '-'}
          title={ping ? `at ${formatClock(new Date(ping.at).toISOString())}` : undefined}
        />
        <Fact k="Child memory" v={ping?.rssBytes != null ? formatBytes(ping.rssBytes) : '-'} />
        <Fact k="Child's own uptime" v={ping?.childUptimeMs != null ? formatUptime(ping.childUptimeMs) : '-'} />
        <div className="col-span-2 min-w-0">
          <dt className="text-[10px] uppercase tracking-wide text-fg-subtle">Last exit</dt>
          <dd className="mt-0.5 truncate font-mono text-[12.5px] text-fg" data-testid="service-last-exit" title={service.lastExit?.reason}>
            {service.lastExit
              ? `${service.lastExit.expected ? 'expected' : 'UNEXPECTED'}: ${service.lastExit.reason}`
              : 'has not exited yet'}
          </dd>
        </div>
      </dl>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <Btn onClick={() => void run('start')} disabled={pending || service.state === 'running' || service.state === 'starting' || service.state === 'stopping'}>
          Start
        </Btn>
        <Btn onClick={() => void run('stop')} disabled={pending || service.state === 'stopped' || service.state === 'stopping'}>
          Stop
        </Btn>
        <Btn onClick={() => void run('restart')} disabled={pending || service.state === 'stopping'}>
          Restart
        </Btn>
        <Btn onClick={() => void run('ping')} disabled={pending || !running} title="Send a message and time the answer">
          Ping
        </Btn>
        <span className="mx-1 h-4 w-px bg-line" aria-hidden />
        <span className="text-[10px] uppercase tracking-wide text-fg-subtle">real faults</span>
        <Btn tone="fault" onClick={() => void run('crash')} disabled={pending || !running} title="Makes the child process exit with an error code. A real crash.">
          Crash it
        </Btn>
        <Btn tone="fault" onClick={() => void run('hang')} disabled={pending || !running} title="Blocks the child's event loop for 15 seconds so it cannot answer pings.">
          Hang it (15 s)
        </Btn>
      </div>
      <p role="status" className={`mt-2 min-h-4 text-[11.5px] ${feedback ? (feedback.ok ? 'text-fg-muted' : 'text-bad') : ''}`}>
        {feedback?.text ?? ''}
      </p>
    </article>
  )
}
