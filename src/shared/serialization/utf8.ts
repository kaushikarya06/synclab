/**
 * Text <-> bytes with UTF-8.
 *
 * Computers store bytes, not letters. An "encoding" is the agreed rule for turning
 * letters into bytes. UTF-8 is the encoding almost everything uses today: it writes
 * each character with 1 to 4 bytes, and plain English letters take exactly 1.
 */

const encoder = new TextEncoder()

export function utf8Encode(text: string): Uint8Array {
  return encoder.encode(text)
}

export class Utf8DecodeError extends Error {
  constructor() {
    super('These bytes are not valid UTF-8 (a character is cut off or its bytes are wrong).')
    this.name = 'Utf8DecodeError'
  }
}

/**
 * Bytes -> text. In strict mode (`fatal`) invalid bytes throw; otherwise each bad
 * sequence silently becomes the replacement character U+FFFD ("�"), which hides damage.
 */
export function utf8Decode(bytes: Uint8Array, fatal = false): string {
  try {
    return new TextDecoder('utf-8', { fatal }).decode(bytes)
  } catch {
    throw new Utf8DecodeError()
  }
}

export interface CodePointInfo {
  char: string
  /** Unicode number, for example "U+00E9". */
  codePoint: string
  bytes: Uint8Array
  /** UTF-16 units JavaScript uses for it (2 for an emoji). */
  utf16Units: number
}

/** One row per user-visible code point: the character, its Unicode number and its UTF-8 bytes. */
export function describeUtf8(text: string): CodePointInfo[] {
  return Array.from(text).map((char) => {
    const cp = char.codePointAt(0) ?? 0
    return {
      char,
      codePoint: `U+${cp.toString(16).toUpperCase().padStart(4, '0')}`,
      bytes: utf8Encode(char),
      utf16Units: char.length
    }
  })
}

export interface TextSizes {
  /** Code points: what people usually mean by "characters". */
  characters: number
  /** What JavaScript's string.length reports (UTF-16 units). */
  utf16Units: number
  /** How many bytes the text takes on the wire. */
  utf8Bytes: number
}

export function textSizes(text: string): TextSizes {
  return { characters: Array.from(text).length, utf16Units: text.length, utf8Bytes: utf8Encode(text).length }
}
