import { describe, expect, it } from 'vitest'
import {
  AddressError,
  classifyIPv4,
  classifyIPv6,
  formatIPv4,
  formatIPv6,
  ipv4Binary,
  ipv4InCidr,
  isLoopbackHost,
  parseAddress,
  parseCidr,
  parseIPv4,
  parseIPv6,
  portRange,
  prefixFromMask,
  WELL_KNOWN_PORTS
} from '../../src/shared/network/ip'

describe('IPv4 parsing', () => {
  it('turns dotted text into a 32-bit number and back', () => {
    expect(parseIPv4('192.168.1.10')).toBe(0xc0a8010a)
    expect(parseIPv4('0.0.0.0')).toBe(0)
    expect(parseIPv4('255.255.255.255')).toBe(0xffffffff)
    for (const ip of ['1.2.3.4', '10.0.0.1', '172.31.255.254', '8.8.8.8']) expect(formatIPv4(parseIPv4(ip))).toBe(ip)
  })
  it('shows the binary form', () => {
    expect(ipv4Binary(parseIPv4('192.168.1.10'))).toBe('11000000.10101000.00000001.00001010')
  })
  it('rejects bad input with an explanation', () => {
    expect(() => parseIPv4('1.2.3')).toThrow(/exactly 4/)
    expect(() => parseIPv4('1.2.3.256')).toThrow(/larger than 255/)
    expect(() => parseIPv4('1.2.3.x')).toThrow(/not a number/)
    expect(() => parseIPv4('01.2.3.4')).toThrow(/leading zero/)
    expect(() => parseIPv4('1.2.3.4.5')).toThrow(AddressError)
    expect(() => parseIPv4('')).toThrow(AddressError)
  })
})

describe('IPv4 classification', () => {
  const kind = (ip: string) => classifyIPv4(parseIPv4(ip)).kind
  it('recognises the reserved ranges, including their edges', () => {
    expect(kind('127.0.0.1')).toBe('loopback')
    expect(kind('127.255.255.255')).toBe('loopback')
    expect(kind('10.1.2.3')).toBe('private')
    expect(kind('172.16.0.1')).toBe('private')
    expect(kind('172.31.255.255')).toBe('private')
    expect(kind('172.32.0.1')).toBe('public') // just outside 172.16.0.0/12
    expect(kind('172.15.255.255')).toBe('public')
    expect(kind('192.168.0.1')).toBe('private')
    expect(kind('169.254.10.10')).toBe('link-local')
    expect(kind('100.64.0.1')).toBe('shared-cgnat')
    expect(kind('100.128.0.1')).toBe('public')
    expect(kind('0.0.0.0')).toBe('unspecified')
    expect(kind('224.0.0.251')).toBe('multicast')
    expect(kind('255.255.255.255')).toBe('broadcast')
    expect(kind('240.0.0.1')).toBe('reserved')
    expect(kind('203.0.113.7')).toBe('documentation')
    expect(kind('8.8.8.8')).toBe('public')
    expect(kind('1.1.1.1')).toBe('public')
  })
  it('says which kinds could be reached from the internet', () => {
    expect(classifyIPv4(parseIPv4('8.8.8.8')).routableOnInternet).toBe(true)
    expect(classifyIPv4(parseIPv4('192.168.1.1')).routableOnInternet).toBe(false)
  })
})

describe('CIDR', () => {
  it('computes the classic /24', () => {
    const c = parseCidr('192.168.1.10/24')
    expect(formatIPv4(c.network)).toBe('192.168.1.0')
    expect(formatIPv4(c.broadcast)).toBe('192.168.1.255')
    expect(formatIPv4(c.mask)).toBe('255.255.255.0')
    expect(formatIPv4(c.wildcard)).toBe('0.0.0.255')
    expect(formatIPv4(c.firstHost)).toBe('192.168.1.1')
    expect(formatIPv4(c.lastHost)).toBe('192.168.1.254')
    expect(c.totalAddresses).toBe(256)
    expect(c.usableHosts).toBe(254)
  })
  it('handles a prefix that does not fall on a byte boundary', () => {
    const c = parseCidr('172.16.5.200/20')
    expect(formatIPv4(c.network)).toBe('172.16.0.0')
    expect(formatIPv4(c.broadcast)).toBe('172.16.15.255')
    expect(c.usableHosts).toBe(4094)
    const d = parseCidr('10.0.0.77/26')
    expect(formatIPv4(d.network)).toBe('10.0.0.64')
    expect(formatIPv4(d.broadcast)).toBe('10.0.0.127')
    expect(d.usableHosts).toBe(62)
  })
  it('handles the extremes /0, /31 and /32', () => {
    const all = parseCidr('1.2.3.4/0')
    expect(formatIPv4(all.network)).toBe('0.0.0.0')
    expect(formatIPv4(all.broadcast)).toBe('255.255.255.255')
    expect(all.totalAddresses).toBe(2 ** 32)
    const p2p = parseCidr('10.0.0.4/31')
    expect([p2p.usableHosts, formatIPv4(p2p.firstHost), formatIPv4(p2p.lastHost)]).toEqual([2, '10.0.0.4', '10.0.0.5'])
    const one = parseCidr('10.0.0.9/32')
    expect([one.usableHosts, formatIPv4(one.firstHost)]).toEqual([1, '10.0.0.9'])
  })
  it('tests membership', () => {
    const c = parseCidr('192.168.1.0/24')
    expect(ipv4InCidr(parseIPv4('192.168.1.200'), c)).toBe(true)
    expect(ipv4InCidr(parseIPv4('192.168.2.1'), c)).toBe(false)
  })
  it('rejects malformed subnets', () => {
    expect(() => parseCidr('192.168.1.0')).toThrow(/address\/prefix/)
    expect(() => parseCidr('192.168.1.0/33')).toThrow(/larger than 32/)
    expect(() => parseCidr('192.168.1.0/x')).toThrow(/whole number/)
    expect(() => parseCidr('192.168.1.0/24/1')).toThrow(AddressError)
  })
  it('converts a netmask to a prefix and refuses impossible masks', () => {
    expect(prefixFromMask(parseIPv4('255.255.255.0'))).toBe(24)
    expect(prefixFromMask(parseIPv4('255.255.240.0'))).toBe(20)
    expect(prefixFromMask(0)).toBe(0)
    expect(prefixFromMask(0xffffffff)).toBe(32)
    expect(() => prefixFromMask(parseIPv4('255.0.255.0'))).toThrow(/ones must all come before/)
  })
})

describe('IPv6', () => {
  it('expands and compresses', () => {
    expect(parseIPv6('::1')).toEqual([0, 0, 0, 0, 0, 0, 0, 1])
    expect(parseIPv6('::')).toEqual([0, 0, 0, 0, 0, 0, 0, 0])
    expect(parseIPv6('2001:db8::ff00:42:8329')).toEqual([0x2001, 0x0db8, 0, 0, 0, 0xff00, 0x42, 0x8329])
    expect(formatIPv6(parseIPv6('2001:0db8:0000:0000:0000:ff00:0042:8329'))).toBe('2001:db8::ff00:42:8329')
    expect(formatIPv6(parseIPv6('FE80::1'))).toBe('fe80::1')
    expect(formatIPv6(parseIPv6('1:0:0:2:0:0:0:3'))).toBe('1:0:0:2::3') // the longest zero run is shortened
    expect(formatIPv6(parseIPv6('1:0:2:3:4:5:6:7'))).toBe('1:0:2:3:4:5:6:7') // a single zero group is left alone
  })
  it('understands an embedded IPv4 part and a zone id', () => {
    expect(parseIPv6('::ffff:192.0.2.128')).toEqual([0, 0, 0, 0, 0, 0xffff, 0xc000, 0x0280])
    expect(parseIPv6('fe80::1%eth0')).toEqual(parseIPv6('fe80::1'))
  })
  it('rejects malformed addresses', () => {
    expect(() => parseIPv6('1::2::3')).toThrow(/only once/)
    expect(() => parseIPv6('12345::1')).toThrow(/1 to 4 hexadecimal/)
    expect(() => parseIPv6('1:2:3:4:5:6:7')).toThrow(/8 groups/)
    expect(() => parseIPv6('1:2:3:4:5:6:7:8:9')).toThrow(AddressError)
    expect(() => parseIPv6('g::1')).toThrow(AddressError)
  })
  it('classifies', () => {
    const k = (s: string) => classifyIPv6(parseIPv6(s)).kind
    expect(k('::')).toBe('unspecified')
    expect(k('::1')).toBe('loopback')
    expect(k('fe80::1')).toBe('link-local')
    expect(k('fd12:3456::1')).toBe('unique-local')
    expect(k('ff02::1')).toBe('multicast')
    expect(k('2001:db8::1')).toBe('documentation')
    expect(k('2606:4700:4700::1111')).toBe('global')
    expect(k('::ffff:10.0.0.1')).toBe('ipv4-mapped')
  })
})

describe('parseAddress and ports', () => {
  it('picks the family by the text', () => {
    expect(parseAddress('10.0.0.1')).toMatchObject({ family: 4, canonical: '10.0.0.1' })
    expect(parseAddress('FE80:0:0:0:0:0:0:1')).toMatchObject({ family: 6, canonical: 'fe80::1' })
  })
  it('names the port ranges', () => {
    expect(portRange(0)).toBe('well-known')
    expect(portRange(1023)).toBe('well-known')
    expect(portRange(1024)).toBe('registered')
    expect(portRange(49151)).toBe('registered')
    expect(portRange(49152)).toBe('dynamic')
    expect(portRange(65535)).toBe('dynamic')
    expect(() => portRange(65536)).toThrow(AddressError)
    expect(() => portRange(-1)).toThrow(AddressError)
    expect(() => portRange(1.5)).toThrow(AddressError)
  })
  it('lists each well-known port once, in order', () => {
    const ports = WELL_KNOWN_PORTS.map((p) => p.port)
    expect(new Set(ports).size).toBe(ports.length)
    expect([...ports].sort((a, b) => a - b)).toEqual(ports)
  })
  it('knows which hosts are loopback (the only ones the Socket Lab will contact)', () => {
    for (const h of ['localhost', 'LOCALHOST', '127.0.0.1', '127.9.9.9', '::1', '[::1]']) expect(isLoopbackHost(h)).toBe(true)
    for (const h of ['example.com', '192.168.1.1', '0.0.0.0', '8.8.8.8', '127.0.0.1.evil.com', '', 'localhost.evil.com']) expect(isLoopbackHost(h)).toBe(false)
  })
})
