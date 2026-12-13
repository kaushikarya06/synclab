import { useCallback, useEffect, useMemo, useState } from 'react'
import type { DnsLookupResult, NetworkInterfaceInfo, PortCheckResult } from '@shared/network/schemas'
import {
  formatIPv4,
  ipv4Binary,
  parseAddress,
  parseCidr,
  portRange,
  PORT_RANGE_TEXT,
  WELL_KNOWN_PORTS,
  AddressError
} from '@shared/network/ip'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { ErrorLine, Explain, inputClass, Label, Stat } from '../../components/ui/FormParts'
import { useAppStore } from '../../stores/app-store'

const KIND_TONE: Record<string, 'ok' | 'warn' | 'accent' | 'neutral'> = {
  loopback: 'neutral',
  private: 'accent',
  'link-local': 'warn',
  public: 'ok',
  global: 'ok',
  'unique-local': 'accent'
}

// ---- 1. this computer's interfaces (real) ---------------------------------------------------

function InterfacesCard() {
  const [list, setList] = useState<NetworkInterfaceInfo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [selected, setSelected] = useState<number>(0)

  const load = useCallback(() => {
    window.synclab
      .listNetworkInterfaces()
      .then((l) => {
        setList(l)
        setError(null)
      })
      .catch((e: unknown) => setError(e instanceof Error ? e.message : String(e)))
  }, [])
  useEffect(load, [load])

  const sel = list?.[selected]
  return (
    <Card
      title="1. Your computer's network interfaces"
      subtitle="Real data, read from the operating system just now. Each interface is one way this computer is connected."
      action={
        <div className="flex items-center gap-2">
          <Badge tone="ok">real</Badge>
          <button type="button" onClick={load} className="rounded-md border border-line-strong px-2.5 py-1 text-xs text-fg-muted hover:bg-raised hover:text-fg" data-testid="iface-refresh">
            Refresh
          </button>
        </div>
      }
    >
      {error && <ErrorLine>{error}</ErrorLine>}
      {list && (
        <>
          <div className="overflow-x-auto">
            <table className="w-full text-left text-[12.5px]" data-testid="iface-table">
              <thead>
                <tr className="border-b border-line text-[10px] uppercase tracking-wide text-fg-subtle">
                  <th className="py-1.5 pr-3 font-medium">Interface</th>
                  <th className="py-1.5 pr-3 font-medium">Family</th>
                  <th className="py-1.5 pr-3 font-medium">Address (with subnet)</th>
                  <th className="py-1.5 font-medium">Kind</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line font-mono">
                {list.map((i, n) => (
                  <tr
                    key={`${i.name}-${i.address}`}
                    onClick={() => setSelected(n)}
                    className={`cursor-pointer hover:bg-raised ${n === selected ? 'bg-raised' : ''}`}
                    data-testid={`iface-${i.kind}`}
                  >
                    <td className="py-1.5 pr-3 text-fg">{i.name}</td>
                    <td className="py-1.5 pr-3 text-fg-muted">{i.family}</td>
                    <td className="py-1.5 pr-3 text-fg">{i.cidr ?? i.address}</td>
                    <td className="py-1.5">
                      <Badge tone={KIND_TONE[i.kind] ?? 'neutral'}>{i.kindLabel}</Badge>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {sel && (
            <div className="mt-3 rounded-md border border-line bg-canvas p-3 text-[12.5px]" data-testid="iface-detail">
              <div className="font-mono text-fg">{sel.name}: {sel.address}</div>
              <div className="mt-1 text-fg-muted">{sel.explain}</div>
              <div className="mt-1 font-mono text-[11px] text-fg-subtle">
                netmask {sel.netmask} · hardware address {sel.mac}
                {sel.internal ? ' · internal (loopback)' : ''}
              </div>
            </div>
          )}
          <div className="mt-2">
            <Explain>
              The row marked Loopback (127.0.0.1) always exists and always means "this very computer": it is the address the Socket Lab
              uses. Private addresses such as 192.168.x.x are only valid inside your home or campus network; your router translates them
              (NAT) to one public address when you reach the internet.
            </Explain>
          </div>
        </>
      )}
    </Card>
  )
}

// ---- 2. address and subnet calculator (pure arithmetic) -------------------------------------

function BitStrip({ prefix }: { prefix: number }) {
  return (
    <div className="flex flex-wrap gap-x-2 gap-y-1 font-mono text-[11px]" data-testid="bit-strip" aria-label={`${prefix} network bits, ${32 - prefix} host bits`}>
      {[0, 1, 2, 3].map((octet) => (
        <span key={octet} className="flex">
          {Array.from({ length: 8 }, (_, b) => {
            const i = octet * 8 + b
            return (
              <span key={i} className={`inline-block w-3.5 text-center ${i < prefix ? 'bg-accent/20 text-accent' : 'bg-fg/5 text-fg-subtle'}`} title={i < prefix ? 'network bit' : 'host bit'}>
                ·
              </span>
            )
          })}
        </span>
      ))}
    </div>
  )
}

function CalculatorCard() {
  const [text, setText] = useState('192.168.1.10/24')

  const result = useMemo(() => {
    try {
      if (text.includes('/')) return { kind: 'cidr' as const, cidr: parseCidr(text) }
      return { kind: 'addr' as const, addr: parseAddress(text) }
    } catch (err) {
      return { kind: 'error' as const, message: err instanceof AddressError ? err.message : String(err) }
    }
  }, [text])

  return (
    <Card title="2. Addresses and subnets" subtitle="An IPv4 address is one 32-bit number. A subnet says how many of those bits name the network and how many name the host.">
      <Label htmlFor="calc-input">IP address or subnet (try 10.0.0.77/26, 8.8.8.8, fe80::1, 2001:db8::1)</Label>
      <input id="calc-input" data-testid="calc-input" value={text} onChange={(e) => setText(e.target.value)} className={inputClass} spellCheck={false} />
      <div className="mt-3 space-y-3">
        {result.kind === 'error' && <ErrorLine testId="calc-error">{result.message}</ErrorLine>}
        {result.kind === 'cidr' && (
          <div data-testid="cidr-result" className="space-y-3">
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat label="Network" value={formatIPv4(result.cidr.network)} testId="cidr-network" />
              <Stat label="Broadcast" value={formatIPv4(result.cidr.broadcast)} testId="cidr-broadcast" />
              <Stat label="Netmask" value={formatIPv4(result.cidr.mask)} testId="cidr-mask" />
              <Stat label="Usable hosts" value={result.cidr.usableHosts.toLocaleString()} testId="cidr-hosts" />
            </div>
            <div>
              <div className="mb-1 text-[11px] text-fg-subtle">
                {result.cidr.prefix} network bits (blue) and {32 - result.cidr.prefix} host bits (grey)
              </div>
              <BitStrip prefix={result.cidr.prefix} />
              <div className="mt-1 font-mono text-[11px] text-fg-muted">{ipv4Binary(result.cidr.address)}</div>
            </div>
            <p className="font-mono text-[12.5px] text-fg-muted">
              first host {formatIPv4(result.cidr.firstHost)} · last host {formatIPv4(result.cidr.lastHost)} · {result.cidr.totalAddresses.toLocaleString()} addresses in total
            </p>
            <Explain>
              The network address (all host bits 0) names the subnet itself, and the broadcast address (all host bits 1) means "everyone
              here", so a /24 has 256 addresses but 254 usable hosts.
            </Explain>
          </div>
        )}
        {result.kind === 'addr' && (
          <div data-testid="addr-result" className="space-y-2">
            <div className="flex flex-wrap items-center gap-2">
              <Badge tone={KIND_TONE[result.addr.classification.kind] ?? 'neutral'}>{result.addr.classification.label}</Badge>
              <span className="font-mono text-[12.5px] text-fg" data-testid="addr-canonical">{result.addr.canonical}</span>
              {result.addr.classification.rfc && <span className="text-[11px] text-fg-subtle">{result.addr.classification.rfc}</span>}
            </div>
            <p className="font-mono text-[12px] text-fg-muted">{result.addr.family === 4 ? 'binary: ' : 'expanded: '}{result.addr.expanded}</p>
            <Explain>{result.addr.classification.explain}</Explain>
          </div>
        )}
      </div>
    </Card>
  )
}

// ---- 3. DNS (real lookup through the operating system) --------------------------------------

function DnsCard() {
  const [host, setHost] = useState('localhost')
  const [busy, setBusy] = useState(false)
  const [result, setResult] = useState<DnsLookupResult | null>(null)

  const run = async (): Promise<void> => {
    setBusy(true)
    try {
      setResult(await window.synclab.dnsLookup(host))
    } catch (err) {
      setResult({ host, ok: false, addresses: [], elapsedMs: 0, code: 'ERROR', message: err instanceof Error ? err.message : String(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card
      title="3. Names become addresses (DNS)"
      subtitle="Computers connect to numbers, people type names. Resolving a name is a real question asked of your operating system's resolver."
      action={<Badge tone="ok">real</Badge>}
    >
      <Label htmlFor="dns-input">Host name</Label>
      <div className="flex gap-2">
        <input
          id="dns-input"
          data-testid="dns-input"
          value={host}
          onChange={(e) => setHost(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter' && !busy) void run()
          }}
          className={inputClass}
          spellCheck={false}
        />
        <button
          type="button"
          disabled={busy}
          onClick={() => void run()}
          data-testid="dns-run"
          className="shrink-0 rounded-md border border-accent/50 bg-accent/10 px-3 py-1.5 text-xs text-accent hover:bg-accent/20 disabled:opacity-50"
        >
          {busy ? 'Resolving...' : 'Resolve'}
        </button>
      </div>
      {result && (
        <div className="mt-3 space-y-2" data-testid="dns-result" data-ok={result.ok}>
          {result.ok ? (
            <ul className="space-y-1 font-mono text-[12.5px]">
              {result.addresses.map((a) => (
                <li key={a.address} className="flex items-center gap-2">
                  <Badge tone="neutral">IPv{a.family}</Badge>
                  <span className="text-fg">{a.address}</span>
                </li>
              ))}
            </ul>
          ) : (
            <ErrorLine testId="dns-error">
              {result.code}: {result.message}
            </ErrorLine>
          )}
          <p className="text-[11px] text-fg-subtle">answered in {result.elapsedMs} ms</p>
        </div>
      )}
      <div className="mt-3">
        <Explain>
          "localhost" works with no internet because your computer's own hosts file answers it. Try a real name such as example.com
          while online, then again with Wi-Fi off: the failure you see (EAI_AGAIN or ENOTFOUND) is what every program on your computer
          would get. This is the same lookup programs use (the operating system's resolver), which also consults caches and the hosts
          file, so it is not a raw question to a DNS server.
        </Explain>
      </div>
    </Card>
  )
}

// ---- 4. ports -------------------------------------------------------------------------------

function PortsCard() {
  const [text, setText] = useState('8080')
  const [check, setCheck] = useState<PortCheckResult | null>(null)
  const [busy, setBusy] = useState(false)
  const setRoute = useAppStore((s) => s.setRoute)

  const parsed = useMemo(() => {
    if (!/^\d+$/.test(text.trim())) return { error: 'type a whole number from 0 to 65535' as string | null, port: null as number | null }
    const n = Number(text)
    try {
      portRange(n)
      return { error: null, port: n }
    } catch (err) {
      return { error: err instanceof AddressError ? err.message : String(err), port: null }
    }
  }, [text])

  const known = parsed.port !== null ? WELL_KNOWN_PORTS.find((p) => p.port === parsed.port) : undefined
  const range = parsed.port !== null ? PORT_RANGE_TEXT[portRange(parsed.port)] : null

  const run = async (): Promise<void> => {
    if (parsed.port === null || parsed.port < 1) return
    setBusy(true)
    try {
      setCheck(await window.synclab.checkPort(parsed.port))
    } catch (err) {
      setCheck({ port: parsed.port, status: 'error', code: null, message: err instanceof Error ? err.message : String(err) })
    } finally {
      setBusy(false)
    }
  }

  return (
    <Card title="4. Ports: which program gets the data?" subtitle="An IP address finds the computer; a port number (0-65535) finds the program on it.">
      <Label htmlFor="port-input">Port number</Label>
      <div className="flex gap-2">
        <input id="port-input" data-testid="port-input" value={text} onChange={(e) => { setText(e.target.value); setCheck(null) }} className={`${inputClass} max-w-[10rem]`} spellCheck={false} />
        <button
          type="button"
          disabled={busy || parsed.port === null || parsed.port < 1}
          onClick={() => void run()}
          data-testid="port-check"
          className="rounded-md border border-accent/50 bg-accent/10 px-3 py-1.5 text-xs text-accent hover:bg-accent/20 disabled:opacity-50"
        >
          Is it free on this computer?
        </button>
        <Badge tone="ok">real test</Badge>
      </div>
      <div className="mt-3 space-y-2">
        {parsed.error && <ErrorLine>{parsed.error}</ErrorLine>}
        {range && (
          <p className="text-[12.5px] text-fg-muted" data-testid="port-range">
            <b className="text-fg">{range.label}.</b> {range.explain}
            {known && <> <b className="text-fg">{known.service}</b>: {known.note} ({known.protocol}).</>}
          </p>
        )}
        {check && (
          <p
            data-testid="port-result"
            data-status={check.status}
            className={`rounded-md border px-3 py-2 text-[12.5px] ${check.status === 'free' ? 'border-ok/30 bg-ok/5 text-ok' : 'border-warn/40 bg-warn/10 text-warn'}`}
          >
            {check.message}
          </p>
        )}
      </div>
      <details className="mt-3 text-[12.5px]">
        <summary className="cursor-pointer text-fg-muted hover:text-fg">Common well-known ports</summary>
        <table className="mt-2 w-full text-left">
          <tbody className="divide-y divide-line font-mono">
            {WELL_KNOWN_PORTS.map((p) => (
              <tr key={p.port} className="cursor-pointer hover:bg-raised" onClick={() => { setText(String(p.port)); setCheck(null) }}>
                <td className="py-1 pr-3 text-fg">{p.port}</td>
                <td className="py-1 pr-3 text-fg-muted">{p.protocol}</td>
                <td className="py-1 pr-3 text-fg">{p.service}</td>
                <td className="py-1 font-sans text-fg-muted">{p.note}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
      <div className="mt-3 flex items-center justify-between gap-3">
        <Explain>
          A connection is identified by four numbers: your address and port, their address and port. Your side's port is a temporary
          "ephemeral" one chosen by the operating system. You will see it in the Socket Lab.
        </Explain>
        <button type="button" onClick={() => setRoute('sockets')} className="shrink-0 rounded-md border border-line-strong px-3 py-1.5 text-xs text-fg-muted hover:bg-raised hover:text-fg" data-testid="goto-sockets">
          Open the Socket Lab
        </button>
      </div>
    </Card>
  )
}

// ---- 5. TCP versus UDP (explanation, not a live demo) ---------------------------------------

function TcpUdpCard() {
  const rows: Array<[string, string, string]> = [
    ['Connection', 'Set up first (a handshake), then torn down', 'None: just send a datagram'],
    ['Delivery', 'Every byte arrives, once, in order, or you get an error', 'May be lost, duplicated or reordered'],
    ['Boundaries', 'None: a stream of bytes (so you need framing)', 'Each datagram arrives whole, or not at all'],
    ['Used by', 'Web (HTTP), email, SSH, databases, WebSocket', 'DNS lookups, video calls, games, QUIC'],
    ['In SyncLab', 'The Socket Lab (M3) and WebSocket (M4)', 'Not demonstrated: described here only']
  ]
  return (
    <Card title="5. TCP and UDP" subtitle="Two ways to send data over IP. This table is an explanation, not a live demonstration.">
      <table className="w-full text-left text-[12.5px]">
        <thead>
          <tr className="border-b border-line text-[10px] uppercase tracking-wide text-fg-subtle">
            <th className="py-1.5 pr-3 font-medium" />
            <th className="py-1.5 pr-3 font-medium">TCP</th>
            <th className="py-1.5 font-medium">UDP</th>
          </tr>
        </thead>
        <tbody className="divide-y divide-line">
          {rows.map(([k, a, b]) => (
            <tr key={k}>
              <td className="py-1.5 pr-3 text-fg-subtle">{k}</td>
              <td className="py-1.5 pr-3 text-fg">{a}</td>
              <td className="py-1.5 text-fg-muted">{b}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </Card>
  )
}

export function NetworkingPlayground() {
  const openTopic = useAppStore((s) => s.openTopic)
  return (
    <div className="mx-auto max-w-4xl px-8 py-8" data-testid="networking-playground">
      <header className="mb-5 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-medium tracking-tight">Networking Playground</h1>
          <p className="mt-1 max-w-2xl text-sm text-fg-muted">
            Addresses, subnets, names and ports. Cards marked <b className="text-fg">real</b> ask your operating system; the others are
            arithmetic you can check by hand. Nothing here sends data to the internet except a name lookup you start yourself.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openTopic('tcp-sockets')}
          className="shrink-0 rounded-md border border-line-strong px-3 py-1.5 text-xs text-fg-muted transition-colors hover:bg-raised hover:text-fg"
          data-testid="open-network-topic"
        >
          Read the lesson
        </button>
      </header>
      <div className="space-y-4">
        <InterfacesCard />
        <CalculatorCard />
        <DnsCard />
        <PortsCard />
        <TcpUdpCard />
      </div>
    </div>
  )
}
