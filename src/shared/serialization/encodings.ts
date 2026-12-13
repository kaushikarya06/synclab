/**
 * Showing bytes as text: hexadecimal and Base64.
 *
 * Bytes are not always printable (a byte can be any number from 0 to 255). Hex and
 * Base64 are two ways to write arbitrary bytes using only safe, printable characters.
 * They are written by hand here (no Buffer, no btoa) so they work in the sandboxed
 * page, in the main process and in tests identically.
 */

const HEX = '0123456789abcdef'

export function toHex(bytes: Uint8Array, separator = ' '): string {
  const out: string[] = []
  for (const b of bytes) out.push(HEX[b >> 4]! + HEX[b & 15]!)
  return out.join(separator)
}

export class EncodingError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'EncodingError'
  }
}

/** Parses "68 c3 a9", "68c3a9" or "0x68,0xc3". Throws EncodingError on anything else. */
export function fromHex(text: string): Uint8Array {
  const cleaned = text.replace(/0x/gi, '').replace(/[\s,]+/g, '')
  if (cleaned.length % 2 !== 0) throw new EncodingError('Hex needs an even number of digits (two per byte).')
  if (!/^[0-9a-fA-F]*$/.test(cleaned)) throw new EncodingError('Hex may only contain 0-9 and a-f.')
  const out = new Uint8Array(cleaned.length / 2)
  for (let i = 0; i < out.length; i++) out[i] = parseInt(cleaned.slice(i * 2, i * 2 + 2), 16)
  return out
}

const STD = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
const URL = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_'

export interface Base64Options {
  /** URL-safe alphabet: "-" and "_" instead of "+" and "/". */
  url?: boolean
  /** Add "=" padding so the length is a multiple of 4 (default: true for standard, false for URL). */
  padding?: boolean
}

/** Every 3 bytes (24 bits) become 4 characters of 6 bits each. */
export function toBase64(bytes: Uint8Array, options: Base64Options = {}): string {
  const alphabet = options.url ? URL : STD
  const padding = options.padding ?? !options.url
  let out = ''
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i]!
    const b1 = bytes[i + 1]
    const b2 = bytes[i + 2]
    const n = (b0 << 16) | ((b1 ?? 0) << 8) | (b2 ?? 0)
    out += alphabet[(n >> 18) & 63]! + alphabet[(n >> 12) & 63]!
    out += b1 === undefined ? '' : alphabet[(n >> 6) & 63]!
    out += b2 === undefined ? '' : alphabet[n & 63]!
  }
  if (padding) while (out.length % 4 !== 0) out += '='
  return out
}

/**
 * Strict Base64 decoder: accepts either alphabet, ignores whitespace, requires correct
 * padding if any is present, and rejects stray characters and impossible lengths.
 */
export function fromBase64(text: string): Uint8Array {
  const compact = text.replace(/\s+/g, '')
  const padMatch = /=*$/.exec(compact)
  const padCount = padMatch ? padMatch[0].length : 0
  if (padCount > 2) throw new EncodingError('Base64 has at most two "=" padding characters.')
  const body = compact.slice(0, compact.length - padCount)
  for (let i = 0; i < body.length; i++) {
    const ch = body[i]!
    if (!/[A-Za-z0-9+/_-]/.test(ch)) {
      throw new EncodingError(`"${ch}" is not a Base64 character (position ${i + 1}).`)
    }
  }
  if (padCount > 0 && compact.length % 4 !== 0) throw new EncodingError('Padded Base64 must have a length that is a multiple of 4.')
  if (body.length % 4 === 1) throw new EncodingError('A Base64 text cannot have a length of 4n+1: one character carries only 6 bits, less than a byte.')
  const out: number[] = []
  let bits = 0
  let acc = 0
  for (const ch of body) {
    const idx = STD.indexOf(ch === '-' ? '+' : ch === '_' ? '/' : ch)
    acc = (acc << 6) | idx
    bits += 6
    if (bits >= 8) {
      bits -= 8
      out.push((acc >> bits) & 255)
      acc &= (1 << bits) - 1
    }
  }
  return Uint8Array.from(out)
}

export interface Base64Group {
  /** The 1-3 input bytes. */
  bytes: number[]
  /** All input bits written out, e.g. "01101000 01100101 01101100". */
  bits: string
  /** The 6-bit pieces and the character each one maps to. */
  sextets: Array<{ bits: string; value: number; char: string }>
}

/** Explains the first `count` groups of 3 bytes: how bits regroup into 6-bit characters. */
export function base64Groups(bytes: Uint8Array, count = 2): Base64Group[] {
  const groups: Base64Group[] = []
  for (let i = 0; i < bytes.length && groups.length < count; i += 3) {
    const chunk = Array.from(bytes.slice(i, i + 3))
    const bitString = chunk.map((b) => b.toString(2).padStart(8, '0')).join('')
    const padded = bitString.padEnd(Math.ceil(bitString.length / 6) * 6, '0')
    const sextets: Base64Group['sextets'] = []
    for (let j = 0; j < padded.length; j += 6) {
      const bits = padded.slice(j, j + 6)
      const value = parseInt(bits, 2)
      sextets.push({ bits, value, char: STD[value]! })
    }
    groups.push({ bytes: chunk, bits: chunk.map((b) => b.toString(2).padStart(8, '0')).join(' '), sextets })
  }
  return groups
}

/** Base64 writes 3 bytes as 4 characters: always about one third larger. */
export function base64Overhead(byteLength: number): { chars: number; ratio: number } {
  const chars = Math.ceil(byteLength / 3) * 4
  return { chars, ratio: byteLength === 0 ? 1 : chars / byteLength }
}
