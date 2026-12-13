import { describe, expect, it } from 'vitest'
import { analyzeJson, jsonGallery, showValue } from '../../src/shared/serialization/json-lab'
import { BinaryFormatError, decodeBinary, encodeBinary, equivalentJson, HEADER_BYTES, type BinaryMessage } from '../../src/shared/serialization/binary'
import { toHex } from '../../src/shared/serialization/encodings'
import { utf8Encode } from '../../src/shared/serialization/utf8'

describe('JSON gallery (real stringify and parse)', () => {
  const byId = Object.fromEntries(jsonGallery().map((e) => [e.id, e]))

  it('plain data is lossless', () => {
    expect(byId['plain']).toMatchObject({ verdict: 'lossless' })
  })
  it('undefined properties vanish, undefined array items become null', () => {
    expect(byId['undefined-prop']).toMatchObject({ json: '{"a":1}', verdict: 'changed' })
    expect(byId['undefined-array']).toMatchObject({ json: '[1,null,3]', verdict: 'changed' })
  })
  it('NaN, Infinity and -0 are lost', () => {
    expect(byId['nan']!.json).toBe('{"x":null,"y":null}')
    expect(byId['neg-zero']).toMatchObject({ json: '0', verdict: 'changed' })
  })
  it('a Date comes back as a string', () => {
    expect(byId['date']).toMatchObject({ json: '"2026-01-02T03:04:05.000Z"', verdict: 'changed' })
    expect(byId['date']!.roundTrip).toBe('"2026-01-02T03:04:05.000Z"')
  })
  it('BigInt and circular references throw', () => {
    expect(byId['bigint']).toMatchObject({ verdict: 'error', json: null })
    expect(byId['bigint']!.error).toMatch(/BigInt/)
    expect(byId['circular']).toMatchObject({ verdict: 'error' })
    expect(byId['circular']!.error).toMatch(/TypeError/)
  })
  it('large integers lose precision', () => {
    expect(byId['big-number']).toMatchObject({ json: '9007199254740992', verdict: 'changed' })
  })
  it('Map and Set silently become empty objects', () => {
    expect(byId['map']).toMatchObject({ json: '{}', verdict: 'changed' })
    expect(byId['set']).toMatchObject({ json: '{}', verdict: 'changed' })
  })
  it('bytes become an object of numbered keys', () => {
    expect(byId['bytes']!.json).toBe('{"0":104,"1":105}')
  })
  it('functions and symbols are dropped', () => {
    expect(byId['function-symbol']).toMatchObject({ json: '{"ok":1}', verdict: 'changed' })
  })
  it('every entry has a lesson and a source', () => {
    for (const e of jsonGallery()) {
      expect(e.lesson.length).toBeGreaterThan(10)
      expect(e.source.length).toBeGreaterThan(0)
    }
  })
  it('showValue prints values JSON cannot express', () => {
    expect(showValue(undefined)).toBe('undefined')
    expect(showValue(-0)).toBe('-0')
    expect(showValue(12n)).toBe('12n')
    expect(showValue(new Map([['a', 1]]))).toBe('Map(1) {"a" => 1}')
    expect(showValue({ a: [1, undefined] })).toBe('{ a: [1, undefined] }')
  })
})

describe('analyzeJson', () => {
  it('reports compact and pretty sizes in BYTES, not characters', () => {
    const r = analyzeJson('{ "a": "é" }')
    expect(r.ok).toBe(true)
    expect(r.compact).toBe('{"a":"é"}')
    expect(r.compactBytes).toBe(utf8Encode('{"a":"é"}').length) // é is 2 bytes
    expect(r.prettyBytes).toBeGreaterThan(r.compactBytes)
  })
  it('reports a syntax error, with a position when the engine gives one', () => {
    const r = analyzeJson('{"a": 1,}')
    expect(r.ok).toBe(false)
    expect(r.error).toBeTruthy()
    expect(r.compact).toBeNull()
  })
})

describe('binary message format', () => {
  const msg: BinaryMessage = { kind: 'chat', id: 0x01020304, ackRequested: true, urgent: false, text: 'héllo' }

  it('lays out the bytes exactly as documented (big-endian)', () => {
    const { bytes, fields } = encodeBinary(msg, 'big')
    expect(toHex(bytes)).toBe('01 02 01 02 03 04 01 00 06 68 c3 a9 6c 6c 6f')
    expect(fields.map((f) => [f.name, f.offset, f.length])).toEqual([
      ['version', 0, 1],
      ['kind', 1, 1],
      ['id', 2, 4],
      ['flags', 6, 1],
      ['text length', 7, 2],
      ['text', 9, 6]
    ])
  })

  it('little-endian reverses the multi-byte numbers only', () => {
    const { bytes } = encodeBinary(msg, 'little')
    expect(toHex(bytes)).toBe('01 02 04 03 02 01 01 06 00 68 c3 a9 6c 6c 6f')
  })

  it('the text length counts bytes, not characters', () => {
    const { bytes } = encodeBinary(msg)
    expect(bytes[8]).toBe(6) // "héllo" is 5 characters but 6 bytes
  })

  it('round-trips in both byte orders, with all flag combinations', () => {
    for (const endian of ['big', 'little'] as const) {
      for (const kind of ['hello', 'chat', 'ping'] as const) {
        for (const ackRequested of [false, true]) {
          for (const urgent of [false, true]) {
            for (const id of [0, 1, 255, 256, 65535, 4294967295]) {
              for (const text of ['', 'x', 'héllo 👋']) {
                const m: BinaryMessage = { kind, id, ackRequested, urgent, text }
                expect(decodeBinary(encodeBinary(m, endian).bytes, endian)).toEqual(m)
              }
            }
          }
        }
      }
    }
  })

  it('reading with the wrong byte order gives a different (wrong) number, not an error', () => {
    const { bytes } = encodeBinary({ ...msg, text: '' }, 'big')
    expect(decodeBinary(bytes, 'little')).toMatchObject({ id: 0x04030201 })
  })

  it('is much smaller than the same message as JSON', () => {
    const { bytes } = encodeBinary(msg)
    expect(bytes.length).toBeLessThan(utf8Encode(equivalentJson(msg)).length / 2)
  })

  it('rejects out-of-range ids and over-long text when encoding', () => {
    expect(() => encodeBinary({ ...msg, id: -1 })).toThrow(BinaryFormatError)
    expect(() => encodeBinary({ ...msg, id: 2 ** 32 })).toThrow(/4294967295/)
    expect(() => encodeBinary({ ...msg, id: 1.5 })).toThrow(BinaryFormatError)
    expect(() => encodeBinary({ ...msg, text: 'x'.repeat(70000) })).toThrow(/65535/)
  })

  it('names the exact problem when decoding damaged bytes', () => {
    const good = encodeBinary(msg).bytes
    expect(() => decodeBinary(good.slice(0, 4))).toThrow(/Too short/)
    expect(() => decodeBinary(good.slice(0, good.length - 1))).toThrow(/truncated/)
    expect(() => decodeBinary(Uint8Array.from([...good, 0x41]))).toThrow(/extra bytes/)
    const badVersion = good.slice()
    badVersion[0] = 9
    expect(() => decodeBinary(badVersion)).toThrow(/Unknown version 9/)
    const badKind = good.slice()
    badKind[1] = 77
    expect(() => decodeBinary(badKind)).toThrow(/Unknown message kind 77/)
    const badFlags = good.slice()
    badFlags[6] = 0x80
    expect(() => decodeBinary(badFlags)).toThrow(/flag bits/)
    const badText = good.slice()
    badText[HEADER_BYTES] = 0xff
    expect(() => decodeBinary(badText)).toThrow(/not valid UTF-8/)
  })

  it('decodes bytes that are a view into a bigger buffer (offset-safe)', () => {
    const { bytes } = encodeBinary(msg)
    const padded = new Uint8Array(bytes.length + 10)
    padded.set(bytes, 5)
    expect(decodeBinary(padded.subarray(5, 5 + bytes.length))).toEqual(msg)
  })
})
