/**
 * Never trust bytes that came from somewhere else.
 *
 * Anything that arrives from a network, a file or another program may be damaged or
 * hostile. Good receivers check in layers, cheapest and most basic first, and stop at the
 * first failure with a clear reason:
 *
 *   1. size       too large?          (a huge message can exhaust memory)
 *   2. encoding   valid UTF-8?        (otherwise the "text" is not text)
 *   3. syntax     valid JSON?
 *   4. depth      nested too deeply?  (deeply nested data can overflow the stack of naive code)
 *   5. schema     right fields and types? (checked with zod)
 */
import { z } from 'zod'
import { utf8Decode, Utf8DecodeError } from './utf8'

export const labMessageSchema = z
  .object({
    type: z.enum(['chat', 'ping', 'cursor']),
    id: z.number().int().min(0),
    text: z.string().max(200).optional()
  })
  .strict()

export type LabMessage = z.infer<typeof labMessageSchema>

export type Stage = 'size' | 'encoding' | 'syntax' | 'depth' | 'schema'
export const STAGES: Stage[] = ['size', 'encoding', 'syntax', 'depth', 'schema']

export interface StageResult {
  stage: Stage
  ok: boolean
  /** What was checked (when ok) or what went wrong (when not). */
  detail: string
}

export interface ValidationOutcome {
  ok: boolean
  /** The stages that ran, in order. The last one has ok=false when validation failed. */
  stages: StageResult[]
  value: LabMessage | null
  /** Schema problems, with the path to the bad field. */
  issues: Array<{ path: string; message: string }>
}

export interface ValidationLimits {
  maxBytes: number
  maxDepth: number
}

export const DEFAULT_LIMITS: ValidationLimits = { maxBytes: 1024, maxDepth: 8 }

export function jsonDepth(value: unknown): number {
  let max = 0
  const stack: Array<[unknown, number]> = [[value, 1]] // iterative: a deep value must not overflow OUR stack
  while (stack.length > 0) {
    const [v, d] = stack.pop()!
    if (typeof v === 'object' && v !== null) {
      max = Math.max(max, d)
      for (const child of Array.isArray(v) ? v : Object.values(v)) stack.push([child, d + 1])
    }
  }
  return max
}

export function validateMessageBytes(bytes: Uint8Array, limits: ValidationLimits = DEFAULT_LIMITS): ValidationOutcome {
  const stages: StageResult[] = []
  const fail = (stage: Stage, detail: string, issues: ValidationOutcome['issues'] = []): ValidationOutcome => {
    stages.push({ stage, ok: false, detail })
    return { ok: false, stages, value: null, issues }
  }

  if (bytes.length > limits.maxBytes) return fail('size', `${bytes.length} bytes is more than the limit of ${limits.maxBytes}`)
  stages.push({ stage: 'size', ok: true, detail: `${bytes.length} bytes (limit ${limits.maxBytes})` })

  let text: string
  try {
    text = utf8Decode(bytes, true)
  } catch (err) {
    return fail('encoding', err instanceof Utf8DecodeError ? err.message : 'not valid UTF-8')
  }
  stages.push({ stage: 'encoding', ok: true, detail: 'valid UTF-8' })

  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch (err) {
    return fail('syntax', err instanceof Error ? err.message : 'not valid JSON')
  }
  stages.push({ stage: 'syntax', ok: true, detail: 'valid JSON' })

  const depth = jsonDepth(parsed)
  if (depth > limits.maxDepth) return fail('depth', `nesting depth ${depth} is more than the limit of ${limits.maxDepth}`)
  stages.push({ stage: 'depth', ok: true, detail: `nesting depth ${depth} (limit ${limits.maxDepth})` })

  const result = labMessageSchema.safeParse(parsed)
  if (!result.success) {
    const issues = result.error.issues.map((i) => ({ path: i.path.length > 0 ? i.path.join('.') : '(whole message)', message: i.message }))
    return fail('schema', `${issues.length} problem${issues.length === 1 ? '' : 's'} with the fields`, issues)
  }
  stages.push({ stage: 'schema', ok: true, detail: 'matches the message schema' })
  return { ok: true, stages, value: result.data, issues: [] }
}
