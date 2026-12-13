/**
 * Message framing: where does one message end and the next begin?
 *
 * TCP (and a WebSocket's underlying connection) delivers a continuous stream of bytes.
 * It does NOT preserve message boundaries: two messages you send can arrive glued into
 * one chunk, and one message can arrive split across several. The receiver therefore needs
 * a rule for finding the boundaries. Two common rules:
 *
 *   - length prefix: every message starts with 4 bytes saying how long it is.
 *       Works for any bytes (including binary). Needs a maximum size to be safe.
 *   - delimiter: every message ends with a special byte (here a newline, 0x0A).
 *       Simple and human-readable, but the payload may never contain that byte.
 *
 * The decoder is "streaming": you push in whatever chunk arrived, and it returns the
 * complete messages found so far, remembering any partial one for next time.
 */

export type FramingMode = 'length-prefix' | 'newline'

export class FramingError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'FramingError'
  }
}

export const DELIMITER = 0x0a
export const LENGTH_PREFIX_BYTES = 4
export const DEFAULT_MAX_FRAME = 1024 * 1024

export function encodeFrame(payload: Uint8Array, mode: FramingMode, maxFrame = DEFAULT_MAX_FRAME): Uint8Array {
  if (payload.length > maxFrame) throw new FramingError(`payload of ${payload.length} bytes exceeds the maximum frame size of ${maxFrame}`)
  if (mode === 'length-prefix') {
    const out = new Uint8Array(LENGTH_PREFIX_BYTES + payload.length)
    new DataView(out.buffer).setUint32(0, payload.length, false) // big-endian: the network convention
    out.set(payload, LENGTH_PREFIX_BYTES)
    return out
  }
  if (payload.includes(DELIMITER)) {
    throw new FramingError('the payload contains a newline byte (0x0A), which is the delimiter: the receiver could not tell where the message ends')
  }
  const out = new Uint8Array(payload.length + 1)
  out.set(payload, 0)
  out[payload.length] = DELIMITER
  return out
}

export function concatBytes(parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let offset = 0
  for (const p of parts) {
    out.set(p, offset)
    offset += p.length
  }
  return out
}

export interface FrameDecoder {
  /** Feed the next chunk; returns every message completed by it (possibly none, possibly several). */
  push(chunk: Uint8Array): Uint8Array[]
  /** Bytes received but not yet part of a finished message. */
  pendingBytes(): number
  /** After an error the decoder refuses more input: a corrupt stream cannot be trusted. */
  failed(): FramingError | null
}

export function createFrameDecoder(mode: FramingMode, maxFrame = DEFAULT_MAX_FRAME): FrameDecoder {
  let buffer: Uint8Array = new Uint8Array(0)
  let error: FramingError | null = null

  return {
    push(chunk) {
      if (error) throw error
      buffer = buffer.length === 0 ? chunk.slice() : concatBytes([buffer, chunk])
      const frames: Uint8Array[] = []
      if (mode === 'length-prefix') {
        for (;;) {
          if (buffer.length < LENGTH_PREFIX_BYTES) break
          const length = new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength).getUint32(0, false)
          if (length > maxFrame) {
            // Refuse BEFORE waiting for the bytes: otherwise a hostile 4-byte header could make us buffer gigabytes.
            error = new FramingError(`a frame announces ${length} bytes, more than the maximum of ${maxFrame}`)
            throw error
          }
          if (buffer.length < LENGTH_PREFIX_BYTES + length) break
          frames.push(buffer.slice(LENGTH_PREFIX_BYTES, LENGTH_PREFIX_BYTES + length))
          buffer = buffer.slice(LENGTH_PREFIX_BYTES + length)
        }
      } else {
        for (;;) {
          const end = buffer.indexOf(DELIMITER)
          if (end === -1) break
          frames.push(buffer.slice(0, end))
          buffer = buffer.slice(end + 1)
        }
        if (buffer.length > maxFrame) {
          error = new FramingError(`no newline within ${maxFrame} bytes: refusing to buffer more`)
          throw error
        }
      }
      return frames
    },
    pendingBytes: () => buffer.length,
    failed: () => error
  }
}

/** Cut `bytes` into chunks of the given sizes (the last chunk takes whatever remains). */
export function splitIntoChunks(bytes: Uint8Array, sizes: number[]): Uint8Array[] {
  const chunks: Uint8Array[] = []
  let offset = 0
  let i = 0
  while (offset < bytes.length) {
    const size = Math.max(1, Math.floor(sizes[i % sizes.length] ?? bytes.length))
    chunks.push(bytes.slice(offset, offset + size))
    offset += size
    i += 1
  }
  return chunks
}

/** A small deterministic random generator (mulberry32): the same seed always gives the same chunking. */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

/** Random chunk sizes between 1 and `max`, covering `total` bytes. */
export function randomChunkSizes(total: number, max: number, seed: number): number[] {
  const rand = seededRandom(seed)
  const sizes: number[] = []
  let covered = 0
  while (covered < total) {
    const size = 1 + Math.floor(rand() * Math.max(1, max))
    sizes.push(size)
    covered += size
  }
  return sizes
}
