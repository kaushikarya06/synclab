/**
 * Read-only facts about this computer's network, for the Networking Playground.
 *
 * Every function takes the Node module it needs as a parameter, so tests can substitute fakes
 * (and so it is obvious what each function is allowed to touch).
 */
import type os from 'node:os'
import type dns from 'node:dns'
import type net from 'node:net'
import { classifyIPv4, classifyIPv6, parseIPv4, parseIPv6 } from '@shared/network/ip'
import type { DnsLookupResult, NetworkInterfaceInfo, PortCheckResult } from '@shared/network/schemas'

export function listInterfaces(osModule: Pick<typeof os, 'networkInterfaces'>): NetworkInterfaceInfo[] {
  const out: NetworkInterfaceInfo[] = []
  const all = osModule.networkInterfaces()
  for (const name of Object.keys(all).sort()) {
    for (const entry of all[name] ?? []) {
      const family = entry.family === 'IPv4' ? 'IPv4' : 'IPv6'
      let classification
      try {
        classification = family === 'IPv4' ? classifyIPv4(parseIPv4(entry.address)) : classifyIPv6(parseIPv6(entry.address))
      } catch {
        classification = { kind: 'unknown', label: 'Unrecognised address', rfc: '', explain: 'This lab could not interpret the address.', routableOnInternet: false }
      }
      out.push({
        name,
        family,
        address: entry.address,
        netmask: entry.netmask,
        cidr: entry.cidr ?? null,
        mac: entry.mac,
        internal: entry.internal,
        kind: classification.kind,
        kindLabel: classification.label,
        explain: classification.explain
      })
    }
  }
  // IPv4 first, then by interface name: easier for a beginner to read.
  return out.sort((a, b) => (a.family === b.family ? a.name.localeCompare(b.name) : a.family === 'IPv4' ? -1 : 1))
}

const HOSTNAME = /^(?=.{1,253}$)([a-zA-Z0-9_]([a-zA-Z0-9_-]{0,61}[a-zA-Z0-9_])?)(\.[a-zA-Z0-9_]([a-zA-Z0-9_-]{0,61}[a-zA-Z0-9_])?)*\.?$/

/** A hostname the lab is willing to hand to the operating system's resolver. */
export function isPlausibleHostname(host: string): boolean {
  return HOSTNAME.test(host)
}

const DNS_EXPLAIN: Record<string, string> = {
  ENOTFOUND: 'The resolver found no address for that name (the name does not exist, or there is no network to ask).',
  EAI_AGAIN: 'The name server could not be reached right now. This is what an offline computer usually reports.',
  ETIMEDOUT: 'The name server did not answer in time.',
  ECONNREFUSED: 'The name server refused the connection.',
  EAI_NODATA: 'The name exists but has no address of the requested kind.'
}

export interface DnsDeps {
  dns: Pick<typeof dns, 'lookup'>
  now: () => number
  timeoutMs?: number
}

/**
 * Ask the operating system to resolve a name, the same way every program on this computer does
 * (getaddrinfo). That includes the local hosts file, so "localhost" works offline.
 */
export async function lookupHost(host: string, deps: DnsDeps): Promise<DnsLookupResult> {
  const started = deps.now()
  const trimmed = host.trim()
  if (!isPlausibleHostname(trimmed)) {
    return { host: trimmed, ok: false, addresses: [], elapsedMs: 0, code: 'EINVAL', message: 'That is not a valid hostname (use letters, digits, dots and hyphens, up to 253 characters).' }
  }
  const timeoutMs = deps.timeoutMs ?? 5000
  let timer: NodeJS.Timeout | undefined
  try {
    const lookup = new Promise<Array<{ address: string; family: number }>>((resolve, reject) => {
      deps.dns.lookup(trimmed, { all: true }, (err, addresses) => (err ? reject(err) : resolve(addresses)))
    })
    const timeout = new Promise<never>((_, reject) => {
      timer = setTimeout(() => reject(Object.assign(new Error('timed out'), { code: 'ETIMEDOUT' })), timeoutMs)
    })
    const addresses = await Promise.race([lookup, timeout])
    return {
      host: trimmed,
      ok: true,
      addresses: addresses.map((a) => ({ address: a.address, family: a.family === 6 ? (6 as const) : (4 as const) })),
      elapsedMs: deps.now() - started,
      code: null,
      message: `${addresses.length} address${addresses.length === 1 ? '' : 'es'} found`
    }
  } catch (err) {
    const code = typeof (err as { code?: unknown }).code === 'string' ? (err as { code: string }).code : 'UNKNOWN'
    return {
      host: trimmed,
      ok: false,
      addresses: [],
      elapsedMs: deps.now() - started,
      code,
      message: DNS_EXPLAIN[code] ?? `Lookup failed (${code}).`
    }
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/**
 * Is a local port free? The only honest test is to try to listen on it (and immediately stop).
 * Only 127.0.0.1 is tried, so nothing is ever exposed to the network.
 */
export function checkPort(port: number, netModule: Pick<typeof net, 'createServer'>): Promise<PortCheckResult> {
  return new Promise((resolve) => {
    const server = netModule.createServer()
    let settled = false
    const done = (result: PortCheckResult): void => {
      if (settled) return
      settled = true
      resolve(result)
    }
    server.once('error', (err: NodeJS.ErrnoException) => {
      const code = err.code ?? null
      if (code === 'EADDRINUSE') done({ port, status: 'in-use', code, message: `Port ${port} is already in use by another program (or another socket of this one).` })
      else if (code === 'EACCES') done({ port, status: 'denied', code, message: `The operating system does not let this program listen on port ${port} (ports below 1024 usually need administrator rights).` })
      else done({ port, status: 'error', code, message: `Could not test port ${port}: ${err.message}` })
    })
    server.listen({ host: '127.0.0.1', port, exclusive: true }, () => {
      server.close(() => done({ port, status: 'free', code: null, message: `Port ${port} is free: this program could listen on it.` }))
    })
  })
}
