import dns from 'node:dns'
import net from 'node:net'
import { describe, expect, it } from 'vitest'
import { checkPort, isPlausibleHostname, listInterfaces, lookupHost } from '../../src/main/net-info'

describe('interfaces', () => {
  const fake = {
    networkInterfaces: () => ({
      eth0: [
        { address: 'fe80::1', netmask: 'ffff:ffff:ffff:ffff::', family: 'IPv6', mac: 'aa:bb:cc:dd:ee:ff', internal: false, cidr: 'fe80::1/64', scopeid: 2 },
        { address: '192.168.1.20', netmask: '255.255.255.0', family: 'IPv4', mac: 'aa:bb:cc:dd:ee:ff', internal: false, cidr: '192.168.1.20/24' }
      ],
      lo: [{ address: '127.0.0.1', netmask: '255.0.0.0', family: 'IPv4', mac: '00:00:00:00:00:00', internal: true, cidr: '127.0.0.1/8' }]
    })
  } as unknown as typeof import('node:os')

  it('lists every address with its kind, IPv4 first', () => {
    const list = listInterfaces(fake)
    expect(list.map((i) => `${i.name} ${i.address}`)).toEqual(['eth0 192.168.1.20', 'lo 127.0.0.1', 'eth0 fe80::1'])
    expect(list.map((i) => i.kind)).toEqual(['private', 'loopback', 'link-local'])
    expect(list[1]!.internal).toBe(true)
    expect(list[0]!.cidr).toBe('192.168.1.20/24')
  })
  it('works on this machine (real call)', () => {
    const list = listInterfaces(import.meta.url ? (require('node:os') as typeof import('node:os')) : fake)
    expect(list.some((i) => i.kind === 'loopback')).toBe(true)
  })
})

describe('hostnames', () => {
  it('accepts normal names and refuses everything else', () => {
    for (const h of ['localhost', 'example.com', 'a-b.c-d.example.org', 'my_host.local', 'xn--bcher-kva.example', 'host.']) expect(isPlausibleHostname(h), h).toBe(true)
    for (const h of ['', 'a b', '-bad.com', 'bad-.com', 'a..b', 'x'.repeat(64) + '.com', 'a'.repeat(254), 'http://x.com', 'x.com/path', 'x.com:80', "x'; drop"]) expect(isPlausibleHostname(h), h).toBe(false)
  })
})

describe('DNS lookup', () => {
  const clock = () => Date.now()
  it('resolves localhost through the real resolver (no internet needed)', async () => {
    const r = await lookupHost('localhost', { dns, now: clock })
    expect(r.ok).toBe(true)
    expect(r.addresses.some((a) => a.address === '127.0.0.1' || a.address === '::1')).toBe(true)
  })
  it('explains a failure in plain words', async () => {
    const failing = { lookup: (_h: string, _o: unknown, cb: (e: Error | null, a?: unknown) => void) => cb(Object.assign(new Error('x'), { code: 'ENOTFOUND' })) } as unknown as typeof dns
    const r = await lookupHost('nonexistent.example', { dns: failing, now: clock })
    expect(r).toMatchObject({ ok: false, code: 'ENOTFOUND' })
    expect(r.message).toMatch(/no address/)
  })
  it('gives up after the timeout', async () => {
    const hanging = { lookup: () => undefined } as unknown as typeof dns
    const r = await lookupHost('slow.example', { dns: hanging, now: clock, timeoutMs: 50 })
    expect(r).toMatchObject({ ok: false, code: 'ETIMEDOUT' })
  })
  it('never passes an invalid name to the resolver', async () => {
    let called = false
    const spy = { lookup: () => { called = true } } as unknown as typeof dns
    const r = await lookupHost('bad name; rm -rf', { dns: spy, now: clock })
    expect(r.ok).toBe(false)
    expect(called).toBe(false)
  })
})

describe('port check', () => {
  it('reports in-use for a port that is really taken, then free once it is released', async () => {
    const holder = net.createServer().listen({ host: '127.0.0.1', port: 0 })
    await new Promise((r) => holder.once('listening', r))
    const port = (holder.address() as net.AddressInfo).port
    expect(await checkPort(port, net)).toMatchObject({ status: 'in-use', code: 'EADDRINUSE' })
    await new Promise((r) => holder.close(r))
    expect(await checkPort(port, net)).toMatchObject({ status: 'free', code: null })
  })
})
