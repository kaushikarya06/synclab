/**
 * What JSON can and cannot carry.
 *
 * JSON is a text format with only six kinds of value: object, array, string, number,
 * true/false and null. JavaScript has more kinds (undefined, Date, Map, BigInt...). When
 * you serialize, anything that is not one of the six is dropped, changed or rejected.
 * The gallery below runs the real JSON.stringify and JSON.parse on real values so you can
 * see exactly what is lost.
 */
import { utf8Encode } from './utf8'

/** Compact printing of a JavaScript value, including values JSON cannot express. */
export function showValue(value: unknown, depth = 0): string {
  if (value === undefined) return 'undefined'
  if (value === null) return 'null'
  if (typeof value === 'string') return JSON.stringify(value)
  if (typeof value === 'number') return Object.is(value, -0) ? '-0' : String(value)
  if (typeof value === 'bigint') return `${value}n`
  if (typeof value === 'boolean') return String(value)
  if (typeof value === 'symbol') return value.toString()
  if (typeof value === 'function') return '[Function]'
  if (depth > 3) return '...'
  if (value instanceof Date) return Number.isNaN(value.getTime()) ? 'Date(invalid)' : `Date(${value.toISOString()})`
  if (value instanceof Map) return `Map(${value.size}) {${[...value].map(([k, v]) => `${showValue(k, depth + 1)} => ${showValue(v, depth + 1)}`).join(', ')}}`
  if (value instanceof Set) return `Set(${value.size}) {${[...value].map((v) => showValue(v, depth + 1)).join(', ')}}`
  if (ArrayBuffer.isView(value)) return `${value.constructor.name}(${Array.from(value as unknown as ArrayLike<number>).join(', ')})`
  if (Array.isArray(value)) return `[${value.map((v) => showValue(v, depth + 1)).join(', ')}]`
  const entries = Reflect.ownKeys(value as object).map((k) => `${String(k)}: ${showValue((value as Record<string | symbol, unknown>)[k], depth + 1)}`)
  return `{ ${entries.join(', ')} }`
}

export type Verdict = 'lossless' | 'changed' | 'error'

export interface GalleryEntry {
  id: string
  title: string
  /** The JavaScript that builds the value, as text. */
  source: string
  /** What stringify produced (null if it threw). */
  json: string | null
  /** The value after stringify then parse (undefined if it threw). */
  roundTrip: string | null
  error: string | null
  verdict: Verdict
  lesson: string
}

interface Spec {
  id: string
  title: string
  source: string
  make: () => unknown
  lesson: string
  /** For cases where the loss happens before JSON is involved, so a round trip looks clean. */
  verdictOverride?: Verdict
}

const circular = (): unknown => {
  const a: Record<string, unknown> = { name: 'a' }
  a['self'] = a
  return a
}

const SPECS: Spec[] = [
  { id: 'plain', title: 'Plain data', source: '{ id: 7, name: "Ada", tags: ["x", "y"], ok: true, note: null }', make: () => ({ id: 7, name: 'Ada', tags: ['x', 'y'], ok: true, note: null }), lesson: 'The six JSON kinds survive exactly.' },
  { id: 'undefined-prop', title: 'undefined property', source: '{ a: 1, b: undefined }', make: () => ({ a: 1, b: undefined }), lesson: 'A property whose value is undefined is silently dropped. The receiver cannot tell it was ever there.' },
  { id: 'undefined-array', title: 'undefined in an array', source: '[1, undefined, 3]', make: () => [1, undefined, 3], lesson: 'Inside arrays positions matter, so undefined becomes null instead of vanishing.' },
  { id: 'nan', title: 'NaN and Infinity', source: '{ x: NaN, y: Infinity }', make: () => ({ x: NaN, y: Infinity }), lesson: 'JSON has no NaN or Infinity. They silently become null.' },
  { id: 'neg-zero', title: 'Negative zero', source: '-0', make: () => -0, lesson: 'The sign of zero is lost.' },
  { id: 'date', title: 'Date', source: 'new Date("2026-01-02T03:04:05Z")', make: () => new Date('2026-01-02T03:04:05Z'), lesson: 'A Date becomes a plain string. After parsing you get a string, not a Date.' },
  { id: 'bigint', title: 'BigInt', source: '{ n: 12345678901234567890n }', make: () => ({ n: 12345678901234567890n }), lesson: 'JSON.stringify refuses BigInt entirely. Send big integers as strings.' },
  {
    id: 'big-number',
    title: 'Integer larger than 2^53',
    source: '9007199254740993   (the number you wrote)',
    make: () => 9007199254740993,
    verdictOverride: 'changed',
    lesson: 'JavaScript numbers are 64-bit floats. The number you wrote, ...993, cannot be held at all: it becomes ...992 the moment JavaScript reads it, before JSON is involved. Send large IDs as strings.'
  },
  { id: 'map', title: 'Map', source: 'new Map([["a", 1]])', make: () => new Map([['a', 1]]), lesson: 'A Map becomes an empty object: its contents are lost without any error.' },
  { id: 'set', title: 'Set', source: 'new Set([1, 2])', make: () => new Set([1, 2]), lesson: 'A Set also becomes an empty object. Convert to an array first.' },
  { id: 'bytes', title: 'Binary data (Uint8Array)', source: 'new Uint8Array([104, 105])', make: () => new Uint8Array([104, 105]), lesson: 'Bytes become an object of numbered keys, large and useless. Use Base64 text for binary data in JSON.' },
  { id: 'function-symbol', title: 'Function and Symbol', source: '{ f() {}, s: Symbol("x"), ok: 1 }', make: () => ({ f() {}, s: Symbol('x'), ok: 1 }), lesson: 'Functions and symbols are dropped. Data crossing a wire must be data, not behaviour.' },
  { id: 'circular', title: 'Circular reference', source: 'a = { name: "a" }; a.self = a', make: circular, lesson: 'An object that contains itself has no finite text form, so stringify throws.' }
]

export function jsonGallery(): GalleryEntry[] {
  return SPECS.map((spec): GalleryEntry => {
    const original = spec.make()
    try {
      const json = JSON.stringify(original)
      if (json === undefined) {
        return { id: spec.id, title: spec.title, source: spec.source, json: null, roundTrip: null, error: null, verdict: 'changed', lesson: spec.lesson }
      }
      const back: unknown = JSON.parse(json)
      const before = showValue(original)
      const after = showValue(back)
      return {
        id: spec.id,
        title: spec.title,
        source: spec.source,
        json,
        roundTrip: after,
        error: null,
        verdict: spec.verdictOverride ?? (before === after ? 'lossless' : 'changed'),
        lesson: spec.lesson
      }
    } catch (err) {
      return {
        id: spec.id,
        title: spec.title,
        source: spec.source,
        json: null,
        roundTrip: null,
        error: err instanceof Error ? `${err.name}: ${err.message.split('\n')[0] ?? ''}` : String(err),
        verdict: 'error',
        lesson: spec.lesson
      }
    }
  })
}

export interface JsonAnalysis {
  ok: boolean
  error: string | null
  /** 0-based character position of the error when the engine reports one. */
  errorPosition: number | null
  compact: string | null
  pretty: string | null
  compactBytes: number
  prettyBytes: number
}

/** Parse the user's text and report sizes of its compact and indented forms. */
export function analyzeJson(text: string): JsonAnalysis {
  try {
    const value: unknown = JSON.parse(text)
    const compact = JSON.stringify(value)
    const pretty = JSON.stringify(value, null, 2)
    return {
      ok: true,
      error: null,
      errorPosition: null,
      compact,
      pretty,
      compactBytes: utf8Encode(compact).length,
      prettyBytes: utf8Encode(pretty).length
    }
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err)
    const m = /position (\d+)/.exec(message)
    return {
      ok: false,
      error: message,
      errorPosition: m ? Number(m[1]) : null,
      compact: null,
      pretty: null,
      compactBytes: 0,
      prettyBytes: 0
    }
  }
}
