/**
 * A small binary message format, written with a DataView.
 *
 * JSON spends bytes on names and punctuation: {"kind":"chat","id":7,...}. A binary format
 * agrees on a fixed layout in advance, so field names are not sent at all, and the same
 * message becomes much smaller. The price: both sides must know the layout exactly, the
 * bytes are unreadable without a tool, and you must decide the byte order (endianness).
 *
 * Layout (all offsets in bytes):
 *   0      version        1 byte, always 1
 *   1      kind           1 byte  (1 = hello, 2 = chat, 3 = ping)
 *   2..5   id             4 bytes, unsigned integer
 *   6      flags          1 byte  (bit 0 = ack requested, bit 1 = urgent)
 *   7..8   text length    2 bytes, unsigned integer (number of UTF-8 BYTES that follow)
 *   9..    text           that many bytes of UTF-8
 */
import { utf8Decode, utf8Encode, Utf8DecodeError } from './utf8'

export const KINDS = { hello: 1, chat: 2, ping: 3 } as const
export type Kind = keyof typeof KINDS
export type Endian = 'big' | 'little'

export const VERSION = 1
export const HEADER_BYTES = 9
export const MAX_TEXT_BYTES = 0xffff

export interface BinaryMessage {
  kind: Kind
  id: number
  ackRequested: boolean
  urgent: boolean
  text: string
}

export interface FieldInfo {
  name: string
  offset: number
  length: number
  /** What the bytes mean, in words. */
  meaning: string
}

export class BinaryFormatError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'BinaryFormatError'
  }
}

export function encodeBinary(msg: BinaryMessage, endian: Endian = 'big'): { bytes: Uint8Array; fields: FieldInfo[] } {
  if (!Number.isInteger(msg.id) || msg.id < 0 || msg.id > 0xffffffff) {
    throw new BinaryFormatError('id must be a whole number from 0 to 4294967295 (it is stored in 4 bytes).')
  }
  const text = utf8Encode(msg.text)
  if (text.length > MAX_TEXT_BYTES) {
    throw new BinaryFormatError(`text is ${text.length} bytes; the 2-byte length field can describe at most ${MAX_TEXT_BYTES}.`)
  }
  const little = endian === 'little'
  const bytes = new Uint8Array(HEADER_BYTES + text.length)
  const view = new DataView(bytes.buffer)
  view.setUint8(0, VERSION)
  view.setUint8(1, KINDS[msg.kind])
  view.setUint32(2, msg.id, little)
  view.setUint8(6, (msg.ackRequested ? 1 : 0) | (msg.urgent ? 2 : 0))
  view.setUint16(7, text.length, little)
  bytes.set(text, HEADER_BYTES)
  const fields: FieldInfo[] = [
    { name: 'version', offset: 0, length: 1, meaning: `format version ${VERSION}` },
    { name: 'kind', offset: 1, length: 1, meaning: `${msg.kind} (${KINDS[msg.kind]})` },
    { name: 'id', offset: 2, length: 4, meaning: `${msg.id} as a 4-byte ${endian}-endian integer` },
    { name: 'flags', offset: 6, length: 1, meaning: `ack requested: ${msg.ackRequested ? 'yes' : 'no'}, urgent: ${msg.urgent ? 'yes' : 'no'}` },
    { name: 'text length', offset: 7, length: 2, meaning: `${text.length} byte${text.length === 1 ? '' : 's'} of text follow` }
  ]
  if (text.length > 0) fields.push({ name: 'text', offset: HEADER_BYTES, length: text.length, meaning: `"${msg.text}" in UTF-8` })
  return { bytes, fields }
}

export function decodeBinary(bytes: Uint8Array, endian: Endian = 'big'): BinaryMessage {
  if (bytes.length < HEADER_BYTES) {
    throw new BinaryFormatError(`Too short: ${bytes.length} byte${bytes.length === 1 ? '' : 's'} received, a header alone needs ${HEADER_BYTES}.`)
  }
  const little = endian === 'little'
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const version = view.getUint8(0)
  if (version !== VERSION) throw new BinaryFormatError(`Unknown version ${version}; this reader only understands version ${VERSION}.`)
  const kindNumber = view.getUint8(1)
  const kind = (Object.keys(KINDS) as Kind[]).find((k) => KINDS[k] === kindNumber)
  if (!kind) throw new BinaryFormatError(`Unknown message kind ${kindNumber}.`)
  const flags = view.getUint8(6)
  if ((flags & ~3) !== 0) throw new BinaryFormatError(`Unknown flag bits set (flags byte is ${flags}).`)
  const textLength = view.getUint16(7, little)
  const available = bytes.length - HEADER_BYTES
  if (textLength !== available) {
    throw new BinaryFormatError(
      textLength > available
        ? `The header promises ${textLength} bytes of text but only ${available} arrived (truncated message).`
        : `The header says ${textLength} bytes of text but ${available} arrived (extra bytes after the message).`
    )
  }
  let text: string
  try {
    text = utf8Decode(bytes.subarray(HEADER_BYTES), true)
  } catch (err) {
    if (err instanceof Utf8DecodeError) throw new BinaryFormatError('The text bytes are not valid UTF-8.')
    throw err
  }
  return { kind, id: view.getUint32(2, little), ackRequested: (flags & 1) !== 0, urgent: (flags & 2) !== 0, text }
}

/** The same message as JSON text, for a size comparison. */
export function equivalentJson(msg: BinaryMessage): string {
  return JSON.stringify({ kind: msg.kind, id: msg.id, ackRequested: msg.ackRequested, urgent: msg.urgent, text: msg.text })
}
