import { describe, expect, it } from 'vitest'
import { base64Groups, base64Overhead, EncodingError, fromBase64, fromHex, toBase64, toHex } from '../../src/shared/serialization/encodings'
import { describeUtf8, textSizes, utf8Decode, utf8Encode, Utf8DecodeError } from '../../src/shared/serialization/utf8'
import { seededRandom } from '../../src/shared/serialization/framing'

describe('UTF-8', () => {
  it('encodes ASCII as one byte per character', () => {
    expect(toHex(utf8Encode('hello'))).toBe('68 65 6c 6c 6f')
  })

  it('encodes accents, CJK and emoji with 2, 3 and 4 bytes', () => {
    expect(toHex(utf8Encode('é'))).toBe('c3 a9')
    expect(toHex(utf8Encode('世'))).toBe('e4 b8 96')
    expect(toHex(utf8Encode('👋'))).toBe('f0 9f 91 8b')
  })

  it('reports three different sizes for the same text', () => {
    expect(textSizes('héllo 👋')).toEqual({ characters: 7, utf16Units: 8, utf8Bytes: 11 })
  })

  it('describes each code point with its Unicode number', () => {
    const rows = describeUtf8('a👋')
    expect(rows.map((r) => [r.char, r.codePoint, toHex(r.bytes), r.utf16Units])).toEqual([
      ['a', 'U+0061', '61', 1],
      ['👋', 'U+1F44B', 'f0 9f 91 8b', 2]
    ])
  })

  it('round-trips arbitrary text', () => {
    for (const t of ['', 'plain', 'héllo wörld', '日本語のテキスト', 'mixed 👋🏽 text', 'line\nbreak\ttab']) {
      expect(utf8Decode(utf8Encode(t), true)).toBe(t)
    }
  })

  it('a cut-off character is damage: lenient mode hides it, strict mode reports it', () => {
    const bytes = utf8Encode('é') // c3 a9
    const cut = bytes.slice(0, 1)
    expect(utf8Decode(cut, false)).toBe('�')
    expect(() => utf8Decode(cut, true)).toThrow(Utf8DecodeError)
  })

  it('rejects invalid byte sequences in strict mode', () => {
    expect(() => utf8Decode(Uint8Array.from([0xc3, 0x28]), true)).toThrow(Utf8DecodeError)
    expect(() => utf8Decode(Uint8Array.from([0xff]), true)).toThrow(Utf8DecodeError)
  })

  it('a lone surrogate cannot be encoded: it becomes the replacement character', () => {
    expect(toHex(utf8Encode('\ud800'))).toBe('ef bf bd')
  })
})

describe('hex', () => {
  it('formats and parses', () => {
    expect(toHex(Uint8Array.from([0, 15, 255]))).toBe('00 0f ff')
    expect(toHex(Uint8Array.from([1, 2]), '')).toBe('0102')
    expect(Array.from(fromHex('00 0F ff'))).toEqual([0, 15, 255])
    expect(Array.from(fromHex('0x01,0x02'))).toEqual([1, 2])
    expect(fromHex('')).toHaveLength(0)
  })
  it('rejects odd length and non-hex characters with a clear error', () => {
    expect(() => fromHex('abc')).toThrow(EncodingError)
    expect(() => fromHex('zz')).toThrow(/0-9 and a-f/)
  })
})

describe('Base64', () => {
  const known: Array<[string, string]> = [
    ['', ''],
    ['f', 'Zg=='],
    ['fo', 'Zm8='],
    ['foo', 'Zm9v'],
    ['foob', 'Zm9vYg=='],
    ['fooba', 'Zm9vYmE='],
    ['foobar', 'Zm9vYmFy'] // the test vectors from RFC 4648
  ]
  it('matches the RFC 4648 test vectors in both directions', () => {
    for (const [plain, encoded] of known) {
      expect(toBase64(utf8Encode(plain))).toBe(encoded)
      expect(utf8Decode(fromBase64(encoded))).toBe(plain)
    }
  })

  it('agrees with Node\'s own Buffer for random bytes of every length', () => {
    const rand = seededRandom(42)
    for (let len = 0; len < 80; len++) {
      const bytes = Uint8Array.from({ length: len }, () => Math.floor(rand() * 256))
      const reference = Buffer.from(bytes).toString('base64')
      expect(toBase64(bytes)).toBe(reference)
      expect(Array.from(fromBase64(reference))).toEqual(Array.from(bytes))
      expect(toBase64(bytes, { url: true })).toBe(Buffer.from(bytes).toString('base64url'))
      expect(Array.from(fromBase64(Buffer.from(bytes).toString('base64url')))).toEqual(Array.from(bytes))
    }
  })

  it('the URL alphabet swaps + and / for - and _, and drops padding by default', () => {
    const bytes = Uint8Array.from([0xfb, 0xff, 0xfe])
    expect(toBase64(bytes)).toBe('+//+')
    expect(toBase64(bytes, { url: true })).toBe('-__-')
    expect(toBase64(Uint8Array.from([1]), { url: true })).toBe('AQ')
    expect(toBase64(Uint8Array.from([1]), { url: true, padding: true })).toBe('AQ==')
  })

  it('ignores whitespace and accepts unpadded input', () => {
    expect(utf8Decode(fromBase64('Zm9v\nYmFy'))).toBe('foobar')
    expect(utf8Decode(fromBase64('Zm9vYg'))).toBe('foob')
  })

  it('rejects bad characters, bad padding and impossible lengths', () => {
    expect(() => fromBase64('Zm9v!')).toThrow(/not a Base64 character \(position 5\)/)
    expect(() => fromBase64('Zm9vY===')).toThrow(/at most two/)
    expect(() => fromBase64('Zm9vYg=')).toThrow(/multiple of 4/)
    expect(() => fromBase64('Zm9vY')).toThrow(/4n\+1/)
  })

  it('explains the bit regrouping of the first group', () => {
    const [g] = base64Groups(utf8Encode('Man'))
    expect(g!.bits).toBe('01001101 01100001 01101110')
    expect(g!.sextets.map((s) => s.char).join('')).toBe('TWFu')
    expect(g!.sextets.map((s) => s.value)).toEqual([19, 22, 5, 46])
  })

  it('reports the one-third overhead', () => {
    expect(base64Overhead(3)).toEqual({ chars: 4, ratio: 4 / 3 })
    expect(base64Overhead(4).chars).toBe(8)
    expect(base64Overhead(0)).toEqual({ chars: 0, ratio: 1 })
  })
})
