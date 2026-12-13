import { useEffect, useMemo, useState } from 'react'
import type { FramingChoice, SocketAction, SocketConn } from '@shared/network/schemas'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { ErrorLine, Explain, inputClass, Label, Pill } from '../../components/ui/FormParts'
import { formatBytes } from '../../lib/format'
import { useAppStore } from '../../stores/app-store'
import { EventLog } from './EventLog'
import { useSocketLab } from './useSocketLab'

const FRAMINGS: Array<[FramingChoice, string, string]> = [
  ['newline', 'newline', 'each message ends with a newline byte'],
  ['length-prefix', 'length prefix', 'each message starts with 4 bytes giving its length'],
  ['raw', 'raw (no framing)', 'bytes only: no message boundaries at all']
]

const STATE_TONE: Record<SocketConn['state'], 'ok' | 'warn' | 'neutral' | 'accent'> = {
  connecting: 'accent',
  open: 'ok',
  'half-closed-local': 'warn',
  'half-closed-remote': 'warn',
  closed: 'neutral'
}

function FramingSelect({ id, value, onChange, testId }: { id: string; value: FramingChoice; onChange: (v: FramingChoice) => void; testId: string }) {
  return (
    <select id={id} data-testid={testId} value={value} onChange={(e) => onChange(e.target.value as FramingChoice)} className={inputClass}>
      {FRAMINGS.map(([v, label, hint]) => (
        <option key={v} value={v}>
          {label}: {hint}
        </option>
      ))}
    </select>
  )
}

export function SocketLab() {
  const { state, events, error, clear } = useSocketLab()
  const openTopic = useAppStore((s) => s.openTopic)

  const [serverPort, setServerPort] = useState('0')
  const [serverFraming, setServerFraming] = useState<FramingChoice>('newline')
  const [host, setHost] = useState('127.0.0.1')
  const [port, setPort] = useState('')
  const [clientFraming, setClientFraming] = useState<FramingChoice>('newline')
  const [noDelay, setNoDelay] = useState(true)
  const [target, setTarget] = useState<number | null>(null)
  const [messages, setMessages] = useState('hello\nsecond message\nthird, with é')
  const [delivery, setDelivery] = useState<'separate' | 'joined' | 'dribble'>('separate')
  const [pieceSize, setPieceSize] = useState(3)
  const [hex, setHex] = useState('ff ff ff ff')
  const [feedback, setFeedback] = useState<{ ok: boolean; message: string } | null>(null)

  const listening = state?.server.state === 'listening'
  const livePort = state?.server.port ?? null

  // Convenience: aim the client at the server once it is listening, and match its framing.
  useEffect(() => {
    if (livePort !== null) {
      setPort(String(livePort))
      if (state) setClientFraming(state.server.framing)
    }
  }, [livePort, state?.server.framing]) // eslint-disable-line react-hooks/exhaustive-deps

  const clients = useMemo(() => (state?.connections ?? []).filter((c) => c.side === 'client'), [state])
  const openClients = clients.filter((c) => c.state === 'open' || c.state === 'half-closed-remote')
  const effectiveTarget = target !== null && openClients.some((c) => c.id === target) ? target : (openClients[openClients.length - 1]?.id ?? null)
  const targetConn = clients.find((c) => c.id === effectiveTarget)

  const act = async (action: SocketAction): Promise<void> => {
    try {
      const r = await window.synclab.socketAction(action)
      setFeedback(r)
      if (action.action === 'client-connect' && r.ok) {
        const id = Number(/#(\d+)/.exec(r.message)?.[1])
        if (Number.isFinite(id)) setTarget(id)
      }
    } catch (err) {
      setFeedback({ ok: false, message: err instanceof Error ? err.message : String(err) })
    }
  }

  const mismatch = listening && state && clientFraming !== state.server.framing

  return (
    <div className="mx-auto max-w-5xl px-8 py-8" data-testid="socket-lab">
      <header className="mb-5 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-medium tracking-tight">Socket Lab</h1>
          <p className="mt-1 max-w-2xl text-sm text-fg-muted">
            A real TCP server and real TCP clients, all inside this app and all on <b className="text-fg">127.0.0.1</b>: they can only talk to
            this computer. The operating system does the handshake, the port numbers, the closing and the cutting of bytes into chunks.
            This page only shows you what it observes.
          </p>
        </div>
        <button type="button" onClick={() => openTopic('tcp-sockets')} className="shrink-0 rounded-md border border-line-strong px-3 py-1.5 text-xs text-fg-muted transition-colors hover:bg-raised hover:text-fg" data-testid="open-socket-topic">
          Read the lesson
        </button>
      </header>

      {error && <ErrorLine>{error}</ErrorLine>}

      <div className="space-y-4">
        <div className="grid gap-4 lg:grid-cols-2">
          <Card title="1. Server" subtitle="Listens for connections and echoes every message back." action={<Badge tone="ok">real · loopback only</Badge>}>
            <div className="space-y-3">
              <div>
                <Label htmlFor="srv-framing">How the server finds message boundaries</Label>
                <FramingSelect id="srv-framing" value={serverFraming} onChange={setServerFraming} testId="srv-framing" />
              </div>
              <div className="flex items-end gap-2">
                <div className="w-36">
                  <Label htmlFor="srv-port">Port (0 = let the OS choose)</Label>
                  <input id="srv-port" data-testid="srv-port" value={serverPort} onChange={(e) => setServerPort(e.target.value)} className={inputClass} spellCheck={false} />
                </div>
                {!listening ? (
                  <button
                    type="button"
                    data-testid="srv-start"
                    onClick={() => void act({ action: 'server-start', port: Number(serverPort) || 0, framing: serverFraming })}
                    className="rounded-md border border-accent/50 bg-accent/10 px-3 py-1.5 text-xs text-accent hover:bg-accent/20"
                  >
                    Start server
                  </button>
                ) : (
                  <button type="button" data-testid="srv-stop" onClick={() => void act({ action: 'server-stop' })} className="rounded-md border border-bad/40 px-3 py-1.5 text-xs text-bad hover:bg-bad/10">
                    Stop server
                  </button>
                )}
              </div>
              <p className="rounded-md border border-line bg-canvas px-3 py-2 font-mono text-[12.5px]" data-testid="srv-status" data-state={state?.server.state ?? 'unknown'}>
                {listening ? (
                  <>
                    <span className="text-ok">listening</span> on {state?.server.address}:{livePort} ({state?.server.framing})
                  </>
                ) : (
                  <span className="text-fg-muted">stopped</span>
                )}
              </p>
            </div>
          </Card>

          <Card title="2. Client" subtitle="Opens a connection to a port on this computer." action={<Badge tone="ok">real · loopback only</Badge>}>
            <div className="space-y-3">
              <div className="grid grid-cols-3 gap-2">
                <div className="col-span-2">
                  <Label htmlFor="cli-host">Host</Label>
                  <input id="cli-host" data-testid="cli-host" value={host} onChange={(e) => setHost(e.target.value)} className={inputClass} spellCheck={false} />
                </div>
                <div>
                  <Label htmlFor="cli-port">Port</Label>
                  <input id="cli-port" data-testid="cli-port" value={port} onChange={(e) => setPort(e.target.value)} className={inputClass} spellCheck={false} />
                </div>
              </div>
              <div>
                <Label htmlFor="cli-framing">How this client frames its messages</Label>
                <FramingSelect id="cli-framing" value={clientFraming} onChange={setClientFraming} testId="cli-framing" />
              </div>
              {mismatch && (
                <p className="rounded-md border border-warn/40 bg-warn/10 px-3 py-2 text-[12px] text-warn" data-testid="mismatch-warning">
                  The client and server disagree about framing. That is an experiment: send a message and watch the server cope.
                </p>
              )}
              <label className="flex items-center gap-2 text-[12.5px] text-fg-muted">
                <input type="checkbox" checked={noDelay} onChange={(e) => setNoDelay(e.target.checked)} data-testid="cli-nodelay" />
                TCP_NODELAY (send small writes at once instead of waiting to batch them: Nagle's algorithm off)
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  data-testid="cli-connect"
                  onClick={() => void act({ action: 'client-connect', host, port: Number(port) || 0, framing: clientFraming, noDelay })}
                  className="rounded-md border border-accent/50 bg-accent/10 px-3 py-1.5 text-xs text-accent hover:bg-accent/20"
                >
                  Connect
                </button>
              </div>
            </div>
          </Card>
        </div>

        {feedback && (
          <p
            role="status"
            data-testid="lab-feedback"
            data-ok={feedback.ok}
            className={`rounded-md border px-3 py-2 text-[12.5px] ${feedback.ok ? 'border-ok/30 bg-ok/5 text-ok' : 'border-bad/40 bg-bad/10 text-bad'}`}
          >
            {feedback.message}
          </p>
        )}

        <Card title="3. Connections" subtitle="Every connection has two ends, so one client connection shows up as two rows: the client's and the server's.">
          {(state?.connections.length ?? 0) === 0 ? (
            <p className="text-[12.5px] text-fg-subtle">No connections yet.</p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12.5px]" data-testid="conn-table">
                <thead>
                  <tr className="border-b border-line text-[10px] uppercase tracking-wide text-fg-subtle">
                    <th className="py-1.5 pr-3 font-medium">#</th>
                    <th className="py-1.5 pr-3 font-medium">End</th>
                    <th className="py-1.5 pr-3 font-medium">State</th>
                    <th className="py-1.5 pr-3 font-medium">Local &rarr; remote</th>
                    <th className="py-1.5 pr-3 font-medium">In / out</th>
                    <th className="py-1.5 pr-3 font-medium">Chunks</th>
                    <th className="py-1.5 pr-3 font-medium">Messages in / out</th>
                    <th className="py-1.5 font-medium" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-line font-mono">
                  {state?.connections.map((c) => {
                    const live = c.state !== 'closed'
                    return (
                      <tr key={c.id} data-testid={`conn-${c.id}`} data-state={c.state} data-side={c.side}>
                        <td className="py-1.5 pr-3 text-fg-muted">{c.id}</td>
                        <td className="py-1.5 pr-3 text-fg">{c.side}</td>
                        <td className="py-1.5 pr-3">
                          <Badge tone={STATE_TONE[c.state]}>{c.state}</Badge>
                        </td>
                        <td className="py-1.5 pr-3 text-fg-muted">
                          {c.localPort ?? '?'} &rarr; {c.remotePort ?? '?'}
                        </td>
                        <td className="py-1.5 pr-3 text-fg-muted">
                          {formatBytes(c.bytesIn)} / {formatBytes(c.bytesOut)}
                        </td>
                        <td className="py-1.5 pr-3 text-fg-muted">{c.chunksIn}</td>
                        <td className="py-1.5 pr-3 text-fg-muted">
                          {c.messagesIn} / {c.messagesOut}
                        </td>
                        <td className="whitespace-nowrap py-1.5 text-right font-sans">
                          {live ? (
                            <span className="inline-flex gap-1">
                              <button
                                type="button"
                                data-testid={`close-${c.id}`}
                                onClick={() => void act(c.side === 'client' ? { action: 'client-close', id: c.id, mode: 'graceful' } : { action: 'server-kick', id: c.id, mode: 'graceful' })}
                                className="rounded border border-line-strong px-2 py-0.5 text-[11px] text-fg-muted hover:bg-raised hover:text-fg"
                                title="Send FIN: a polite close"
                              >
                                Close (FIN)
                              </button>
                              <button
                                type="button"
                                data-testid={`reset-${c.id}`}
                                onClick={() => void act(c.side === 'client' ? { action: 'client-close', id: c.id, mode: 'reset' } : { action: 'server-kick', id: c.id, mode: 'reset' })}
                                className="rounded border border-bad/40 px-2 py-0.5 text-[11px] text-bad hover:bg-bad/10"
                                title="Send RST: an abrupt abort"
                              >
                                Abort (RST)
                              </button>
                            </span>
                          ) : (
                            <span className="text-[11px] text-fg-subtle" title={c.closeReason ?? ''}>
                              {c.closeReason}
                            </span>
                          )}
                        </td>
                      </tr>
                    )
                  })}
                </tbody>
              </table>
            </div>
          )}
          <div className="mt-2">
            <Explain>
              The client's "local" port is an ephemeral one the operating system picked for this connection. The server's row shows the same
              pair reversed. "Chunks" counts how many separate pieces the bytes arrived in, which is not the same as the number of messages.
            </Explain>
          </div>
        </Card>

        <Card title="4. Send" subtitle="You choose how the SENDER writes. How the bytes arrive is up to the operating system: look at the Chunks column and the log.">
          {openClients.length === 0 ? (
            <p className="text-[12.5px] text-fg-subtle">Connect a client first.</p>
          ) : (
            <div className="space-y-3">
              <div className="flex flex-wrap items-end gap-3">
                <div>
                  <Label htmlFor="send-target">From client</Label>
                  <select id="send-target" data-testid="send-target" value={effectiveTarget ?? ''} onChange={(e) => setTarget(Number(e.target.value))} className={inputClass}>
                    {openClients.map((c) => (
                      <option key={c.id} value={c.id}>
                        #{c.id} (port {c.localPort}, {c.framing})
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div>
                <Label htmlFor="send-messages">Messages (one per line)</Label>
                <textarea id="send-messages" data-testid="send-messages" rows={3} value={messages} onChange={(e) => setMessages(e.target.value)} className={`${inputClass} resize-y`} spellCheck={false} />
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <Pill active={delivery === 'separate'} onClick={() => setDelivery('separate')} testId="delivery-separate">
                  one write per message
                </Pill>
                <Pill active={delivery === 'joined'} onClick={() => setDelivery('joined')} testId="delivery-joined">
                  all in one write
                </Pill>
                <Pill active={delivery === 'dribble'} onClick={() => setDelivery('dribble')} testId="delivery-dribble">
                  small pieces, 20 ms apart
                </Pill>
                {delivery === 'dribble' && (
                  <label className="flex items-center gap-1.5 text-xs text-fg-muted">
                    piece size
                    <input
                      type="number"
                      min={1}
                      max={64}
                      value={pieceSize}
                      data-testid="piece-size"
                      onChange={(e) => setPieceSize(Math.max(1, Math.min(64, Number(e.target.value) || 1)))}
                      className="w-16 rounded-md border border-line-strong bg-canvas px-2 py-1 font-mono text-xs text-fg outline-none focus:border-accent"
                    />
                    bytes
                  </label>
                )}
                <button
                  type="button"
                  data-testid="send-go"
                  disabled={effectiveTarget === null}
                  onClick={() =>
                    effectiveTarget !== null &&
                    void act({ action: 'client-send', id: effectiveTarget, messages: messages.split('\n'), delivery, pieceSize })
                  }
                  className="ml-auto rounded-md border border-accent/50 bg-accent/10 px-3 py-1.5 text-xs text-accent hover:bg-accent/20 disabled:opacity-50"
                >
                  Send
                </button>
              </div>

              <details className="rounded-md border border-line bg-canvas p-3">
                <summary className="cursor-pointer text-[12.5px] text-fg-muted hover:text-fg">Hostile experiment: send raw bytes with no framing</summary>
                <div className="mt-2 space-y-2">
                  <Label htmlFor="send-hex">Bytes in hexadecimal</Label>
                  <div className="flex gap-2">
                    <input id="send-hex" data-testid="send-hex" value={hex} onChange={(e) => setHex(e.target.value)} className={inputClass} spellCheck={false} />
                    <button
                      type="button"
                      data-testid="send-hex-go"
                      disabled={effectiveTarget === null}
                      onClick={() => effectiveTarget !== null && void act({ action: 'client-send-hex', id: effectiveTarget, hex })}
                      className="shrink-0 rounded-md border border-warn/40 px-3 py-1.5 text-xs text-warn hover:bg-warn/10 disabled:opacity-50"
                    >
                      Send bytes
                    </button>
                  </div>
                  <Explain>
                    With a length-prefix server, <span className="font-mono">ff ff ff ff</span> announces a 4-billion-byte message. A safe server
                    refuses it immediately instead of waiting for (or allocating) that much.
                  </Explain>
                </div>
              </details>
              {targetConn && <p className="text-[11px] text-fg-subtle">Client #{targetConn.id} frames messages as: {targetConn.framing}.</p>}
            </div>
          )}
        </Card>

        <Card title="5. What happened, in order" subtitle="Real events from the operating system's sockets, with real timestamps and the first bytes of every chunk.">
          <EventLog events={events} onClear={clear} />
        </Card>
      </div>
    </div>
  )
}
