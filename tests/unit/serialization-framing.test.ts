import { describe, expect, it } from 'vitest'
import {
  concatBytes,
  createFrameDecoder,
  encodeFrame,
  FramingError,
  randomChunkSizes,
  seededRandom,
  splitIntoChunks,
  type FramingMode
} from '../../src/shared/serialization/framing'
import { toHex } from '../../src/shared/serialization/encodings'
import { utf8Decode, utf8Encode } from '../../src/shared/serialization/utf8'
import { DEFAULT_LIMITS, jsonDepth, STAGES, validateMessageBytes } from '../../src/shared/serialization/validation'

const texts = ['hello', 'héllo wörld', '', '👋', 'a longer message with several words in it']
const decodeAll = (mode: FramingMode, chunks: Uint8Array[]): string[] => {
  const d = createFrameDecoder(mode)
  return chunks.flatMap((c) => d.push(c)).map((f) => utf8Decode(f, true))
}

describe('framing: encoding', () => {
  it('length prefix = 4-byte big-endian length, then the payload', () => {
    expect(toHex(encodeFrame(utf8Encode('hi'), 'length-prefix'))).toBe('00 00 00 02 68 69')
    expect(toHex(encodeFrame(new Uint8Array(0), 'length-prefix'))).toBe('00 00 00 00')
  })
  it('newline framing appends 0x0A', () => {
    expect(toHex(encodeFrame(utf8Encode('hi'), 'newline'))).toBe('68 69 0a')
  })
  it('newline framing refuses a payload that contains the delimiter', () => {
    expect(() => encodeFrame(utf8Encode('two\nlines'), 'newline')).toThrow(FramingError)
  })
  it('length prefix handles any bytes, including newlines and zeros', () => {
    const payload = Uint8Array.from([0, 10, 13, 255, 10])
    const d = createFrameDecoder('length-prefix')
    expect(Array.from(d.push(encodeFrame(payload, 'length-prefix'))[0]!)).toEqual(Array.from(payload))
  })
  it('refuses to encode an oversized payload', () => {
    expect(() => encodeFrame(new Uint8Array(11), 'length-prefix', 10)).toThrow(/maximum/)
  })
})

describe('framing: streaming decoder', () => {
  for (const mode of ['length-prefix', 'newline'] as const) {
    describe(mode, () => {
      const stream = concatBytes(texts.map((t) => encodeFrame(utf8Encode(t), mode)))

      it('decodes messages glued together in a single chunk', () => {
        expect(decodeAll(mode, [stream])).toEqual(texts)
      })

      it('decodes messages delivered one byte at a time', () => {
        expect(decodeAll(mode, splitIntoChunks(stream, [1]))).toEqual(texts)
      })

      it('gives the same messages for 300 random ways of cutting the stream', () => {
        for (let seed = 1; seed <= 300; seed++) {
          const sizes = randomChunkSizes(stream.length, 1 + (seed % 17), seed)
          expect(decodeAll(mode, splitIntoChunks(stream, sizes))).toEqual(texts)
        }
      })

      it('keeps a partial message buffered until the rest arrives', () => {
        const d = createFrameDecoder(mode)
        const one = encodeFrame(utf8Encode('hello'), mode)
        expect(d.push(one.slice(0, 3))).toEqual([])
        expect(d.pendingBytes()).toBe(3)
        const frames = d.push(one.slice(3))
        expect(frames.map((f) => utf8Decode(f))).toEqual(['hello'])
        expect(d.pendingBytes()).toBe(0)
      })

      it('does not mutate the chunk it was given', () => {
        const chunk = encodeFrame(utf8Encode('abc'), mode)
        const copy = chunk.slice()
        createFrameDecoder(mode).push(chunk)
        expect(Array.from(chunk)).toEqual(Array.from(copy))
      })
    })
  }

  it('length prefix: a header split across chunks is reassembled', () => {
    const d = createFrameDecoder('length-prefix')
    const one = encodeFrame(utf8Encode('hey'), 'length-prefix')
    expect(d.push(one.slice(0, 2))).toEqual([])
    expect(d.push(one.slice(2, 5)).length).toBe(0)
    expect(d.push(one.slice(5)).map((f) => utf8Decode(f))).toEqual(['hey'])
  })

  it('length prefix: refuses a hostile huge length BEFORE waiting for the bytes', () => {
    const d = createFrameDecoder('length-prefix', 1000)
    expect(() => d.push(Uint8Array.from([0xff, 0xff, 0xff, 0xff]))).toThrow(/more than the maximum/)
    expect(d.failed()).toBeInstanceOf(FramingError)
    expect(() => d.push(new Uint8Array(1))).toThrow(FramingError) // a corrupt stream stays refused
  })

  it('newline: refuses to buffer endlessly when no delimiter ever comes', () => {
    const d = createFrameDecoder('newline', 100)
    d.push(new Uint8Array(60))
    expect(() => d.push(new Uint8Array(60))).toThrow(/refusing to buffer/)
  })

  it('splitIntoChunks covers every byte exactly once, in order', () => {
    const bytes = Uint8Array.from({ length: 50 }, (_, i) => i)
    for (const sizes of [[1], [7], [3, 5, 9], [100]]) {
      expect(Array.from(concatBytes(splitIntoChunks(bytes, sizes)))).toEqual(Array.from(bytes))
    }
    expect(splitIntoChunks(bytes, [20]).map((c) => c.length)).toEqual([20, 20, 10])
  })

  it('the seeded random generator is repeatable and in range', () => {
    const a = seededRandom(7)
    const b = seededRandom(7)
    const seq = Array.from({ length: 5 }, () => a())
    expect(seq).toEqual(Array.from({ length: 5 }, () => b()))
    for (const v of seq) {
      expect(v).toBeGreaterThanOrEqual(0)
      expect(v).toBeLessThan(1)
    }
    expect(randomChunkSizes(100, 8, 3)).toEqual(randomChunkSizes(100, 8, 3))
  })

  it('the naive "one chunk = one message" approach really does break', () => {
    const stream = concatBytes(texts.map((t) => encodeFrame(utf8Encode(t), 'newline')))
    const chunks = splitIntoChunks(stream, [4])
    const naive = chunks.map((c) => utf8Decode(c))
    expect(naive).not.toEqual(texts.map((t) => t + '\n'))
    expect(decodeAll('newline', chunks)).toEqual(texts)
  })
})

describe('layered validation', () => {
  const check = (text: string) => validateMessageBytes(utf8Encode(text))

  it('accepts a good message and lists all five passed stages', () => {
    const r = check('{"type":"chat","id":3,"text":"hi"}')
    expect(r.ok).toBe(true)
    expect(r.stages.map((s) => s.stage)).toEqual(STAGES)
    expect(r.value).toEqual({ type: 'chat', id: 3, text: 'hi' })
  })

  it('stops at the first failing stage', () => {
    const tooBig = validateMessageBytes(utf8Encode('x'.repeat(2000)))
    expect(tooBig.stages.map((s) => [s.stage, s.ok])).toEqual([['size', false]])

    const badUtf8 = validateMessageBytes(Uint8Array.from([0x7b, 0xc3, 0x28, 0x7d]))
    expect(badUtf8.stages.map((s) => [s.stage, s.ok])).toEqual([['size', true], ['encoding', false]])

    const badJson = check('{"type":')
    expect(badJson.stages[badJson.stages.length - 1]).toMatchObject({ stage: 'syntax', ok: false })

    const deep = check('['.repeat(20) + ']'.repeat(20))
    expect(deep.stages[deep.stages.length - 1]).toMatchObject({ stage: 'depth', ok: false })
  })

  it('reports every schema problem with its path', () => {
    const r = check('{"type":"explode","id":-1,"extra":true}')
    expect(r.ok).toBe(false)
    expect(r.stages[r.stages.length - 1]).toMatchObject({ stage: 'schema', ok: false })
    const paths = r.issues.map((i) => i.path).sort()
    expect(paths).toContain('type')
    expect(paths).toContain('id')
    expect(r.issues.length).toBeGreaterThanOrEqual(3) // wrong type value, negative id, unknown key
  })

  it('rejects a JSON value that is not an object', () => {
    expect(check('42').ok).toBe(false)
    expect(check('null').ok).toBe(false)
    expect(check('"text"').issues[0]?.path).toBe('(whole message)')
  })

  it('a depth bomb is caught without overflowing the stack', () => {
    const bomb = '['.repeat(50_000) + ']'.repeat(50_000)
    // JSON.parse itself rejects absurd nesting in some engines; either way we must not crash.
    expect(() => validateMessageBytes(utf8Encode(bomb), { maxBytes: 200_000, maxDepth: 8 })).not.toThrow()
    expect(jsonDepth(JSON.parse('[[[[1]]]]'))).toBe(4)
    expect(jsonDepth(5)).toBe(0)
    expect(DEFAULT_LIMITS.maxDepth).toBe(8)
  })
})
