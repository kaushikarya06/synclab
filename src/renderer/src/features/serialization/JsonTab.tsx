import { useMemo, useState } from 'react'
import { analyzeJson, jsonGallery, type Verdict } from '@shared/serialization/json-lab'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { ErrorLine, Explain, inputClass, Label, Stat } from '../../components/ui/FormParts'

const VERDICT: Record<Verdict, { tone: 'ok' | 'warn' | 'bad'; text: string }> = {
  lossless: { tone: 'ok', text: 'survives' },
  changed: { tone: 'warn', text: 'changed' },
  error: { tone: 'bad', text: 'throws' }
}

export function JsonTab() {
  const gallery = useMemo(() => jsonGallery(), [])
  const [selected, setSelected] = useState('undefined-prop')
  const [text, setText] = useState('{\n  "type": "chat",\n  "id": 7,\n  "text": "héllo"\n}')

  const entry = gallery.find((g) => g.id === selected) ?? gallery[0]!
  const analysis = useMemo(() => analyzeJson(text), [text])

  return (
    <div className="space-y-4">
      <Card title="1. Your JSON, measured" subtitle="Edit it. Sizes are in bytes, because bytes are what travel.">
        <Label htmlFor="json-input">JSON text</Label>
        <textarea
          id="json-input"
          data-testid="json-input"
          rows={6}
          value={text}
          onChange={(e) => setText(e.target.value)}
          className={`${inputClass} resize-y`}
          spellCheck={false}
        />
        <div className="mt-3 space-y-3">
          {analysis.ok ? (
            <>
              <div className="grid grid-cols-2 gap-3">
                <Stat label="Compact" value={`${analysis.compactBytes} bytes`} testId="json-compact-bytes" />
                <Stat label="Indented" value={`${analysis.prettyBytes} bytes`} hint="whitespace is not free" />
              </div>
              <p className="break-all rounded-md border border-line bg-canvas px-3 py-2 font-mono text-[12.5px] text-fg" data-testid="json-compact">
                {analysis.compact}
              </p>
            </>
          ) : (
            <ErrorLine testId="json-error">
              Not valid JSON: {analysis.error}
              {analysis.errorPosition !== null && ` (near character ${analysis.errorPosition})`}
            </ErrorLine>
          )}
        </div>
      </Card>

      <Card
        title="2. What JSON cannot carry"
        subtitle="Each row runs the real JSON.stringify and JSON.parse in this app. Nothing here is simulated."
      >
        <div className="overflow-x-auto">
          <table className="w-full text-left text-[12.5px]" data-testid="json-gallery">
            <thead>
              <tr className="border-b border-line text-[10px] uppercase tracking-wide text-fg-subtle">
                <th className="py-1.5 pr-3 font-medium">Value</th>
                <th className="py-1.5 pr-3 font-medium">JSON text produced</th>
                <th className="py-1.5 font-medium">Result</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {gallery.map((g) => (
                <tr
                  key={g.id}
                  onClick={() => setSelected(g.id)}
                  className={`cursor-pointer transition-colors hover:bg-raised ${g.id === selected ? 'bg-raised' : ''}`}
                  data-testid={`gallery-${g.id}`}
                >
                  <td className="py-1.5 pr-3 text-fg">
                    <button type="button" onClick={() => setSelected(g.id)} className="text-left" aria-pressed={g.id === selected}>
                      {g.title}
                    </button>
                  </td>
                  <td className="py-1.5 pr-3 font-mono text-fg-muted">{g.json ?? '(nothing: it threw)'}</td>
                  <td className="py-1.5">
                    <Badge tone={VERDICT[g.verdict].tone}>{VERDICT[g.verdict].text}</Badge>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="mt-3 rounded-md border border-line bg-canvas p-3" data-testid="gallery-detail">
          <div className="font-mono text-[12px] text-fg-subtle">{entry.source}</div>
          {entry.error && <div className="mt-1 font-mono text-[12px] text-bad">{entry.error}</div>}
          <p className="mt-2 text-[12.5px] leading-relaxed text-fg-muted">{entry.lesson}</p>
        </div>
        <div className="mt-3">
          <Explain>
            The dangerous rows are the quiet ones. A Map becoming {'{}'} raises no error: the data is simply gone. This is why
            Part 6 validates what arrives, and why Yjs (M6) uses its own binary format instead of JSON.
          </Explain>
        </div>
      </Card>
    </div>
  )
}
