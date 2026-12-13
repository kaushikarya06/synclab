/**
 * IP addresses, subnets (CIDR) and ports: the pure arithmetic behind the Networking Playground.
 *
 * Nothing here touches the network. It is plain number and string work, so it can be unit
 * tested exhaustively and used by the renderer directly.
 *
 * An IPv4 address is just a 32-bit number written as four bytes ("octets"): 192.168.1.10 is
 * 0xC0A8010A. A subnet is "the first N bits are the network, the rest identify a host", written
 * 192.168.1.0/24. All the subnet maths below is shifting and masking those 32 bits.
 */

export class AddressError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'AddressError'
  }
}

// ---- IPv4 --------------------------------------------------------------------------------

/** Parse "a.b.c.d" into an unsigned 32-bit number. Strict: exactly four decimal parts, 0-255. */
export function parseIPv4(text: string): number {
  const parts = text.trim().split('.')
  if (parts.length !== 4) throw new AddressError(`an IPv4 address has exactly 4 numbers separated by dots (found ${parts.length})`)
  let value = 0
  for (const part of parts) {
    if (!/^\d+$/.test(part)) throw new AddressError(`"${part}" is not a number from 0 to 255`)
    // "010" is read as octal by some old software and decimal by other: refuse the ambiguity.
    if (part.length > 1 && part.startsWith('0')) throw new AddressError(`"${part}" has a leading zero, which some systems read as octal; write it without`)
    const n = Number(part)
    if (n > 255) throw new AddressError(`${n} is larger than 255, the biggest value one byte can hold`)
    value = value * 256 + n
  }
  return value
}

export function formatIPv4(value: number): string {
  if (!Number.isInteger(value) || value < 0 || value > 0xffffffff) throw new AddressError('not a 32-bit number')
  return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].join('.')
}

/** 32 bits as four groups of 8, e.g. "11000000.10101000.00000001.00001010". */
export function ipv4Binary(value: number): string {
  return [(value >>> 24) & 255, (value >>> 16) & 255, (value >>> 8) & 255, value & 255].map((b) => b.toString(2).padStart(8, '0')).join('.')
}

export type Ipv4Kind =
  | 'unspecified'
  | 'loopback'
  | 'private'
  | 'link-local'
  | 'shared-cgnat'
  | 'documentation'
  | 'multicast'
  | 'reserved'
  | 'broadcast'
  | 'public'

export interface Classification {
  kind: string
  label: string
  /** The standard that defines the range, or an empty string. */
  rfc: string
  /** One sentence a beginner can use. */
  explain: string
  /** Can this address be reached from the public internet? (a hint, not a guarantee) */
  routableOnInternet: boolean
}

interface Range4 {
  cidr: string
  kind: Ipv4Kind
  label: string
  rfc: string
  explain: string
  routable: boolean
}

// Order matters: the first match wins, so narrower ranges come before wider ones.
const RANGES_V4: Range4[] = [
  { cidr: '0.0.0.0/8', kind: 'unspecified', label: '"This network" / unspecified', rfc: 'RFC 1122', explain: '0.0.0.0 means "any address" when a server listens, and "no address yet" elsewhere.', routable: false },
  { cidr: '127.0.0.0/8', kind: 'loopback', label: 'Loopback', rfc: 'RFC 1122', explain: 'Always means "this very computer". Traffic never leaves the machine.', routable: false },
  { cidr: '10.0.0.0/8', kind: 'private', label: 'Private network', rfc: 'RFC 1918', explain: 'Reserved for use inside homes, offices and clouds. Not reachable directly from the internet.', routable: false },
  { cidr: '172.16.0.0/12', kind: 'private', label: 'Private network', rfc: 'RFC 1918', explain: 'Reserved for use inside homes, offices and clouds. Not reachable directly from the internet.', routable: false },
  { cidr: '192.168.0.0/16', kind: 'private', label: 'Private network', rfc: 'RFC 1918', explain: 'The range most home routers hand out. Not reachable directly from the internet.', routable: false },
  { cidr: '169.254.0.0/16', kind: 'link-local', label: 'Link-local', rfc: 'RFC 3927', explain: 'Self-assigned when no DHCP server answered. It only works on the directly connected network.', routable: false },
  { cidr: '100.64.0.0/10', kind: 'shared-cgnat', label: 'Carrier-grade NAT', rfc: 'RFC 6598', explain: 'Used by internet providers that share one public address among many customers.', routable: false },
  { cidr: '192.0.2.0/24', kind: 'documentation', label: 'Documentation (TEST-NET-1)', rfc: 'RFC 5737', explain: 'Reserved for examples in books and docs. Never assigned to a real machine.', routable: false },
  { cidr: '198.51.100.0/24', kind: 'documentation', label: 'Documentation (TEST-NET-2)', rfc: 'RFC 5737', explain: 'Reserved for examples in books and docs. Never assigned to a real machine.', routable: false },
  { cidr: '203.0.113.0/24', kind: 'documentation', label: 'Documentation (TEST-NET-3)', rfc: 'RFC 5737', explain: 'Reserved for examples in books and docs. Never assigned to a real machine.', routable: false },
  { cidr: '224.0.0.0/4', kind: 'multicast', label: 'Multicast', rfc: 'RFC 5771', explain: 'One-to-many delivery: a packet sent here goes to every machine that joined the group.', routable: false },
  { cidr: '255.255.255.255/32', kind: 'broadcast', label: 'Limited broadcast', rfc: 'RFC 919', explain: 'Delivered to every machine on the local network segment.', routable: false },
  { cidr: '240.0.0.0/4', kind: 'reserved', label: 'Reserved', rfc: 'RFC 1112', explain: 'Set aside for future use and never assigned.', routable: false }
]

export function classifyIPv4(value: number): Classification {
  for (const r of RANGES_V4) {
    const c = parseCidr(r.cidr)
    if (value >= c.network && value <= c.broadcast) {
      return { kind: r.kind, label: r.label, rfc: r.rfc, explain: r.explain, routableOnInternet: r.routable }
    }
  }
  return { kind: 'public', label: 'Public (global) address', rfc: '', explain: 'Not in any reserved range, so it can be an ordinary address on the public internet.', routableOnInternet: true }
}

export interface CidrInfo {
  address: number
  prefix: number
  mask: number
  wildcard: number
  network: number
  broadcast: number
  /** First and last address that can be given to a machine. */
  firstHost: number
  lastHost: number
  totalAddresses: number
  usableHosts: number
}

/** Parse "192.168.1.10/24". The address does not have to be the network address itself. */
export function parseCidr(text: string): CidrInfo {
  const [addr, prefixText, ...extra] = text.trim().split('/')
  if (addr === undefined || prefixText === undefined || extra.length > 0) throw new AddressError('write a subnet as address/prefix, for example 192.168.1.0/24')
  if (!/^\d+$/.test(prefixText)) throw new AddressError(`the prefix "${prefixText}" must be a whole number from 0 to 32`)
  const prefix = Number(prefixText)
  if (prefix > 32) throw new AddressError(`the prefix ${prefix} is larger than 32, the number of bits in an IPv4 address`)
  const address = parseIPv4(addr)
  // JavaScript bit operators work on signed 32-bit numbers, so `>>> 0` turns the result back into an unsigned one.
  const mask = prefix === 0 ? 0 : (0xffffffff << (32 - prefix)) >>> 0
  const wildcard = (~mask) >>> 0
  const network = (address & mask) >>> 0
  const broadcast = (network | wildcard) >>> 0
  const totalAddresses = 2 ** (32 - prefix)
  let firstHost = network + 1
  let lastHost = broadcast - 1
  let usableHosts = Math.max(0, totalAddresses - 2)
  if (prefix === 31) {
    // RFC 3021: a point-to-point link uses both addresses; there is no network or broadcast address.
    firstHost = network
    lastHost = broadcast
    usableHosts = 2
  } else if (prefix === 32) {
    firstHost = network
    lastHost = network
    usableHosts = 1
  }
  return { address, prefix, mask, wildcard, network, broadcast, firstHost, lastHost, totalAddresses, usableHosts }
}

export function ipv4InCidr(ip: number, cidr: CidrInfo): boolean {
  return ((ip & cidr.mask) >>> 0) === cidr.network
}

/** Netmask "255.255.255.0" -> prefix 24. Throws if the mask is not a run of ones then zeros. */
export function prefixFromMask(mask: number): number {
  let ones = 0
  let seenZero = false
  for (let bit = 31; bit >= 0; bit--) {
    const set = ((mask >>> bit) & 1) === 1
    if (set && seenZero) throw new AddressError('that is not a valid netmask: the ones must all come before the zeros')
    if (set) ones++
    else seenZero = true
  }
  return ones
}

// ---- IPv6 --------------------------------------------------------------------------------

/** Parse an IPv6 address into 8 sixteen-bit groups. Understands "::" and a trailing IPv4 part. */
export function parseIPv6(text: string): number[] {
  let s = text.trim()
  const zone = s.indexOf('%')
  if (zone >= 0) s = s.slice(0, zone) // "fe80::1%eth0": the zone says which interface; it is not part of the address
  if (s === '') throw new AddressError('empty address')
  if (s.includes(':::')) throw new AddressError('":::" is not valid')
  const doubleColon = s.split('::')
  if (doubleColon.length > 2) throw new AddressError('"::" may appear only once')

  const toGroups = (part: string): number[] => {
    if (part === '') return []
    const pieces = part.split(':')
    const groups: number[] = []
    pieces.forEach((piece, i) => {
      if (piece.includes('.')) {
        if (i !== pieces.length - 1) throw new AddressError('an embedded IPv4 part must be last')
        const v4 = parseIPv4(piece)
        groups.push(v4 >>> 16, v4 & 0xffff)
        return
      }
      if (!/^[0-9a-fA-F]{1,4}$/.test(piece)) throw new AddressError(`"${piece}" is not a group of 1 to 4 hexadecimal digits`)
      groups.push(parseInt(piece, 16))
    })
    return groups
  }

  const head = toGroups(doubleColon[0]!)
  if (doubleColon.length === 1) {
    if (head.length !== 8) throw new AddressError(`an IPv6 address has 8 groups (found ${head.length}); "::" can stand for a run of zero groups`)
    return head
  }
  const tail = toGroups(doubleColon[1]!)
  const missing = 8 - head.length - tail.length
  if (missing < 1) throw new AddressError('too many groups for "::" to stand for at least one zero group')
  return [...head, ...new Array<number>(missing).fill(0), ...tail]
}

/** The canonical short form (RFC 5952): lower case, no leading zeros, longest zero run as "::". */
export function formatIPv6(groups: number[]): string {
  if (groups.length !== 8) throw new AddressError('need 8 groups')
  let bestStart = -1
  let bestLen = 0
  for (let i = 0; i < 8; ) {
    if (groups[i] !== 0) {
      i++
      continue
    }
    let j = i
    while (j < 8 && groups[j] === 0) j++
    if (j - i > bestLen) {
      bestStart = i
      bestLen = j - i
    }
    i = j
  }
  const hex = groups.map((g) => g.toString(16))
  if (bestLen < 2) return hex.join(':') // a single zero group is not shortened
  const left = hex.slice(0, bestStart).join(':')
  const right = hex.slice(bestStart + bestLen).join(':')
  return `${left}::${right}`
}

export function formatIPv6Full(groups: number[]): string {
  return groups.map((g) => g.toString(16).padStart(4, '0')).join(':')
}

export function classifyIPv6(groups: number[]): Classification {
  const g = groups
  const allZeroBut = (lastValue: number): boolean => g.slice(0, 7).every((x) => x === 0) && g[7] === lastValue
  if (allZeroBut(0)) return { kind: 'unspecified', label: 'Unspecified (::)', rfc: 'RFC 4291', explain: 'Means "any address" when a server listens.', routableOnInternet: false }
  if (allZeroBut(1)) return { kind: 'loopback', label: 'Loopback (::1)', rfc: 'RFC 4291', explain: 'The IPv6 way of saying "this very computer".', routableOnInternet: false }
  if (g.slice(0, 5).every((x) => x === 0) && g[5] === 0xffff) {
    return { kind: 'ipv4-mapped', label: 'IPv4-mapped', rfc: 'RFC 4291', explain: `An IPv4 address (${formatIPv4(((g[6]! << 16) | g[7]!) >>> 0)}) written inside an IPv6 address.`, routableOnInternet: false }
  }
  if ((g[0]! & 0xffc0) === 0xfe80) return { kind: 'link-local', label: 'Link-local (fe80::/10)', rfc: 'RFC 4291', explain: 'Every IPv6 interface has one. It only works on the directly connected network.', routableOnInternet: false }
  if ((g[0]! & 0xfe00) === 0xfc00) return { kind: 'unique-local', label: 'Unique local (fc00::/7)', rfc: 'RFC 4193', explain: 'The IPv6 counterpart of private addresses: for use inside one organisation.', routableOnInternet: false }
  if ((g[0]! & 0xff00) === 0xff00) return { kind: 'multicast', label: 'Multicast (ff00::/8)', rfc: 'RFC 4291', explain: 'One-to-many delivery to every machine that joined the group.', routableOnInternet: false }
  if (g[0] === 0x2001 && g[1] === 0x0db8) return { kind: 'documentation', label: 'Documentation (2001:db8::/32)', rfc: 'RFC 3849', explain: 'Reserved for examples in books and docs.', routableOnInternet: false }
  if ((g[0]! & 0xe000) === 0x2000) return { kind: 'global', label: 'Global unicast (2000::/3)', rfc: 'RFC 4291', explain: 'An ordinary public IPv6 address.', routableOnInternet: true }
  return { kind: 'other', label: 'Other / reserved', rfc: '', explain: 'Not in a range this lab recognises.', routableOnInternet: false }
}

export interface ParsedAddress {
  family: 4 | 6
  /** The address in its standard short form. */
  canonical: string
  classification: Classification
  /** Extra forms to show a learner: binary for IPv4, fully expanded for IPv6. */
  expanded: string
}

/** Parse either family. */
export function parseAddress(text: string): ParsedAddress {
  const t = text.trim()
  if (t.includes(':')) {
    const groups = parseIPv6(t)
    return { family: 6, canonical: formatIPv6(groups), classification: classifyIPv6(groups), expanded: formatIPv6Full(groups) }
  }
  const value = parseIPv4(t)
  return { family: 4, canonical: formatIPv4(value), classification: classifyIPv4(value), expanded: ipv4Binary(value) }
}

// ---- Ports -------------------------------------------------------------------------------

export type PortRange = 'well-known' | 'registered' | 'dynamic'

export function portRange(port: number): PortRange {
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw new AddressError('a port is a whole number from 0 to 65535')
  if (port <= 1023) return 'well-known'
  if (port <= 49151) return 'registered'
  return 'dynamic'
}

export const PORT_RANGE_TEXT: Record<PortRange, { label: string; explain: string }> = {
  'well-known': { label: 'Well-known (0-1023)', explain: 'Assigned to standard services. Most systems let only administrators listen here.' },
  registered: { label: 'Registered (1024-49151)', explain: 'Free for ordinary programs; some are registered to particular software.' },
  dynamic: { label: 'Dynamic / ephemeral (49152-65535)', explain: 'Handed out temporarily by the operating system to the client side of a connection. (Linux uses 32768-60999 by default.)' }
}

export interface WellKnownPort {
  port: number
  protocol: 'tcp' | 'udp' | 'tcp/udp'
  service: string
  note: string
}

export const WELL_KNOWN_PORTS: WellKnownPort[] = [
  { port: 20, protocol: 'tcp', service: 'FTP data', note: 'File transfer (old, unencrypted)' },
  { port: 21, protocol: 'tcp', service: 'FTP', note: 'File transfer control' },
  { port: 22, protocol: 'tcp', service: 'SSH', note: 'Encrypted remote shell and file copy' },
  { port: 25, protocol: 'tcp', service: 'SMTP', note: 'Sending email between servers' },
  { port: 53, protocol: 'tcp/udp', service: 'DNS', note: 'Turning names into addresses' },
  { port: 67, protocol: 'udp', service: 'DHCP server', note: 'Handing out IP addresses' },
  { port: 80, protocol: 'tcp', service: 'HTTP', note: 'Web pages, not encrypted' },
  { port: 110, protocol: 'tcp', service: 'POP3', note: 'Downloading email' },
  { port: 123, protocol: 'udp', service: 'NTP', note: 'Clock synchronisation' },
  { port: 143, protocol: 'tcp', service: 'IMAP', note: 'Reading email on a server' },
  { port: 443, protocol: 'tcp', service: 'HTTPS', note: 'Web pages, encrypted with TLS' },
  { port: 587, protocol: 'tcp', service: 'SMTP submission', note: 'Sending email from a mail client' },
  { port: 3306, protocol: 'tcp', service: 'MySQL', note: 'Database' },
  { port: 5432, protocol: 'tcp', service: 'PostgreSQL', note: 'Database' },
  { port: 6379, protocol: 'tcp', service: 'Redis', note: 'In-memory database' },
  { port: 8080, protocol: 'tcp', service: 'HTTP (alternate)', note: 'Common for development web servers' }
]

// ---- Which hosts may the Socket Lab talk to? -----------------------------------------------

/** True for "localhost", "::1" and any 127.x.x.x address: the computer talking to itself. */
export function isLoopbackHost(host: string): boolean {
  const h = host.trim().toLowerCase()
  if (h === 'localhost' || h === '::1' || h === '[::1]') return true
  try {
    return classifyIPv4(parseIPv4(h)).kind === 'loopback'
  } catch {
    return false
  }
}
