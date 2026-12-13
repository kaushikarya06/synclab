import { useMemo, useState } from 'react'
import { fromHex, EncodingError, toHex } from '@shared/serialization/encodings'
import { utf8Encode } from '@shared/serialization/utf8'
import { DEFAULT_LIMITS, STAGES, validateMessageBytes } from '@shared/serialization/validation'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { ErrorLine, Explain, inputClass, Label, Pill } from '../../components/ui/FormParts'

const PRESETS: Array<{ name: string; text?: string; hex?: string }> = [
  { name: 'Valid', text: '{"type":"chat","id":1,"text":"hello"}' },
  { name: 'Truncated JSON', text: '{"type":"chat","id":' },
  { name: 'Wrong types', text: '{"type":"explode","id":-5,"text":42}' },
  { name: 'Unknown field', text: '{"type":"ping","id":2,"admin":true}' },
  { name: 'Too deep', text: '['.repeat(12) + ']'.repeat(12) },
  { name: 'Too big', text: JSON.stringify({ type: 'chat', id: 1, text: 'x'.repeat(1100) }) },
  { name: 'Broken UTF-8', hex: '7b 22 74 22 3a 22 c3 28 22 7d' }
]

export function ValidationTab() {
  const [text, setText] = useState(PRESETS[0]!.text!)
  const [asHex, setAsHex] = useState(false)

  const parsed = useMemo(() => {
    try {
      return { bytes: asHex ? fromHex(text) : utf8Encode(text), error: null as string | null }
    } catch (err) {
      return { bytes: null, error: err instanceof EncodingError ? err.message : String(err) }
    }
  }, [text, asHex])

  const outcome = useMemo(() => (parsed.bytes ? validateMessageBytes(parsed.bytes) : null), [parsed])
  const failedIndex = outcome ? outcome.stages.findIndex((s) => !s.ok) : -1

  return (
    <div className="space-y-4">
      <Card
        title="1. Never trust bytes from the network"
        subtitle={`Five checks, cheapest first. Limits here: ${DEFAULT_LIMITS.maxBytes} bytes, nesting depth ${DEFAULT_LIMITS.maxDepth}.`}
      >
        <div className="mb-2 flex flex-wrap gap-2">
          {PRESETS.map((p) => (
            <Pill
              key={p.name}
              active={false}
              onClick={() => {
                setAsHex(p.hex !== undefined)
                setText(p.hex ?? p.text ?? '')
              }}
              testId={`preset-${p.name.toLowerCase().replace(/\s+/g, '-')}`}
            >
              {p.name}
            </Pill>
          ))}
        </div>
        <div className="mb-1 flex items-center justify-between">
          <Label htmlFor="val-input">Incoming message ({asHex ? 'hex bytes' : 'text'})</Label>
          <Pill
            active={asHex}
            onClick={() => {
              if (parsed.bytes) setText(asHex ? new TextDecoder().decode(parsed.bytes) : toHex(parsed.bytes))
              setAsHex(!asHex)
            }}
            testId="val-hex-toggle"
          >
            edit as hex
          </Pill>
        </div>
        <textarea
          id="val-input"
          data-testid="val-input"
          rows={3}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className={`${inputClass} resize-y`}
          spellCheck={false}
        />
        {parsed.error && (
          <div className="mt-2">
            <ErrorLine>{parsed.error}</ErrorLine>
          </div>
        )}
      </Card>

      {outcome && (
        <Card
          title="2. The pipeline"
          action={
            <span data-testid="val-verdict">
              <Badge tone={outcome.ok ? 'ok' : 'bad'}>{outcome.ok ? 'accepted' : 'rejected'}</Badge>
            </span>
          }
        >
          <ol className="space-y-2" data-testid="val-stages">
            {STAGES.map((stage, i) => {
              const r = outcome.stages[i]
              const state = !r ? 'skipped' : r.ok ? 'passed' : 'failed'
              return (
                <li
                  key={stage}
                  data-testid={`stage-${stage}`}
                  data-state={state}
                  className={`flex items-start gap-3 rounded-md border px-3 py-2 ${
                    state === 'passed' ? 'border-ok/30 bg-ok/5' : state === 'failed' ? 'border-bad/40 bg-bad/10' : 'border-line bg-canvas opacity-60'
                  }`}
                >
                  <span className="mt-0.5 w-14 shrink-0 font-mono text-[11px] uppercase tracking-wide text-fg-subtle">{state}</span>
                  <div className="min-w-0">
                    <div className="text-[13px] font-medium capitalize text-fg">
                      {i + 1}. {stage}
                    </div>
                    <div className="text-[12px] text-fg-muted">{r ? r.detail : failedIndex >= 0 ? 'Not reached: an earlier check already rejected it.' : ''}</div>
                  </div>
                </li>
              )
            })}
          </ol>

          {outcome.issues.length > 0 && (
            <ul className="mt-3 space-y-1 font-mono text-[12.5px]" data-testid="val-issues">
              {outcome.issues.map((is, i) => (
                <li key={i} className="text-bad">
                  {is.path}: {is.message}
                </li>
              ))}
            </ul>
          )}
          {outcome.ok && (
            <pre className="mt-3 rounded-md border border-line bg-canvas px-3 py-2 font-mono text-[12.5px] text-fg" data-testid="val-value">
              {JSON.stringify(outcome.value, null, 2)}
            </pre>
          )}
          <div className="mt-3">
            <Explain>
              The order matters. Size is checked before anything is parsed, so an attacker cannot make you spend memory on a giant
              message. Depth is checked before the schema, so a deeply nested bomb never reaches deeper code. The schema check
              (the zod library) comes last and names every bad field, and rejects unknown fields instead of ignoring them.
            </Explain>
          </div>
        </Card>
      )}
    </div>
  )
}
