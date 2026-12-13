import { useMemo, useState } from 'react'
import {
  concatBytes,
  createFrameDecoder,
  encodeFrame,
  FramingError,
  randomChunkSizes,
  splitIntoChunks,
  type FramingMode
} from '@shared/serialization/framing'
import { toHex } from '@shared/serialization/encodings'
import { utf8Decode, utf8Encode } from '@shared/serialization/utf8'
import { Badge } from '../../components/ui/Badge'
import { ByteGrid, type Segment } from '../../components/ui/ByteGrid'
import { Card } from '../../components/ui/Card'
import { ErrorLine, Explain, inputClass, Label, Pill } from '../../components/ui/FormParts'

type Cutting = { kind: 'fixed'; size: number } | { kind: 'random'; seed: number }

export function FramingTab() {
  const [lines, setLines] = useState('hello\nhéllo wörld\nbye')
  const [mode, setMode] = useState<FramingMode>('length-prefix')
  const [cutting, setCutting] = useState<Cutting>({ kind: 'fixed', size: 5 })

  const messages = lines.split('\n')

  const result = useMemo(() => {
    try {
      const frames = messages.map((m) => encodeFrame(utf8Encode(m), mode))
      const stream = concatBytes(frames)
      const sizes = cutting.kind === 'fixed' ? [cutting.size] : randomChunkSizes(stream.length, 9, cutting.seed)
      const chunks = splitIntoChunks(stream, sizes)
      const decoder = createFrameDecoder(mode)
      const steps = chunks.map((chunk) => {
        let out: string[] = []
        let error: string | null = null
        try {
          out = decoder.push(chunk).map((f) => utf8Decode(f))
        } catch (err) {
          error = err instanceof FramingError ? err.message : String(err)
        }
        return { chunk, out, pending: decoder.pendingBytes(), error }
      })
      const naive = chunks.map((c) => utf8Decode(c))
      const segments: Segment[] = []
      let off = 0
      frames.forEach((f, i) => {
        segments.push({ start: off, length: f.length, label: `message ${i + 1}`, tone: i % 5 })
        off += f.length
      })
      return { ok: true as const, stream, chunks, steps, naive, segments }
    } catch (err) {
      return { ok: false as const, error: err instanceof Error ? err.message : String(err) }
    }
    // messages derives from lines
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [lines, mode, cutting])

  return (
    <div className="space-y-4">
      <Card
        title="1. Why messages need boundaries"
        subtitle="TCP delivers a stream of bytes with no message boundaries. Two sends can arrive glued together, and one send can arrive in pieces."
        action={<Badge tone="warn">chunks simulated</Badge>}
      >
        <Label htmlFor="framing-input">Messages (one per line)</Label>
        <textarea
          id="framing-input"
          data-testid="framing-input"
          rows={3}
          value={lines}
          onChange={(e) => setLines(e.target.value)}
          className={`${inputClass} resize-y`}
          spellCheck={false}
        />
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <Pill active={mode === 'length-prefix'} onClick={() => setMode('length-prefix')} testId="mode-length">
            length prefix
          </Pill>
          <Pill active={mode === 'newline'} onClick={() => setMode('newline')} testId="mode-newline">
            newline delimiter
          </Pill>
          <span className="mx-1 w-px bg-line" aria-hidden />
          <label className="flex items-center gap-2 text-xs text-fg-muted">
            chunk size
            <input
              type="number"
              min={1}
              max={64}
              data-testid="chunk-size"
              value={cutting.kind === 'fixed' ? cutting.size : ''}
              placeholder="random"
              onChange={(e) => setCutting({ kind: 'fixed', size: Math.max(1, Math.min(64, Number(e.target.value) || 1)) })}
              className="w-16 rounded-md border border-line-strong bg-canvas px-2 py-1 font-mono text-xs text-fg outline-none focus:border-accent"
            />
          </label>
          <Pill
            active={cutting.kind === 'random'}
            onClick={() => setCutting({ kind: 'random', seed: cutting.kind === 'random' ? cutting.seed + 1 : 1 })}
            testId="chunk-random"
          >
            random cuts{cutting.kind === 'random' ? ` (seed ${cutting.seed})` : ''}
          </Pill>
        </div>
        <p className="mt-2 text-[12px] text-fg-muted">
          <b className="text-fg">Honest label:</b> the cutting here is something this page does to the bytes, to show what a real network may do.
          Nothing travels over a network yet. In M3 the same decoder reads real TCP.
        </p>
      </Card>

      {result.ok ? (
        <>
          <Card title="2. The byte stream on the wire">
            <ByteGrid bytes={result.stream} segments={result.segments} ariaLabel="Framed byte stream" testId="frame-grid" />
            <p className="mt-2 text-[12px] text-fg-muted">
              {mode === 'length-prefix'
                ? 'Each message starts with 4 bytes saying how long it is (big-endian). The receiver reads the length, then exactly that many bytes. Any byte value is allowed inside a message.'
                : 'Each message ends with byte 0a (the newline). Simple and readable, but a message may never contain a newline itself.'}
            </p>
          </Card>

          <Card title="3. Arrival, chunk by chunk" subtitle="The same bytes, cut into the pieces the receiver gets.">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-[12.5px]" data-testid="framing-steps">
                <thead>
                  <tr className="border-b border-line text-[10px] uppercase tracking-wide text-fg-subtle">
                    <th className="py-1.5 pr-3 font-medium">#</th>
                    <th className="py-1.5 pr-3 font-medium">Chunk arrives (hex)</th>
                    <th className="py-1.5 pr-3 font-medium">Messages completed</th>
                    <th className="py-1.5 font-medium">Waiting</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-line font-mono">
                  {result.steps.slice(0, 60).map((s, i) => (
                    <tr key={i}>
                      <td className="py-1 pr-3 text-fg-subtle">{i + 1}</td>
                      <td className="py-1 pr-3 text-fg-muted">{toHex(s.chunk)}</td>
                      <td className="py-1 pr-3 text-ok">{s.error ? <span className="text-bad">{s.error}</span> : s.out.length ? s.out.map((o) => `"${o}"`).join(', ') : '-'}</td>
                      <td className="py-1 text-fg-muted">{s.pending} bytes</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {result.steps.length > 60 && <p className="mt-1 text-[11px] text-fg-subtle">... {result.steps.length - 60} more chunks</p>}
            </div>
            <div className="mt-3 rounded-md border border-ok/30 bg-ok/5 px-3 py-2 text-[12.5px]" data-testid="framing-result">
              <span className="text-fg-subtle">Streaming decoder found:</span>{' '}
              <span className="font-mono text-ok">{result.steps.flatMap((s) => s.out).map((o) => JSON.stringify(o)).join('  ')}</span>
            </div>
          </Card>

          <Card title="4. The naive receiver" subtitle={'What a beginner writes: "each chunk I receive is one message".'}>
            <ul className="space-y-1 font-mono text-[12.5px]" data-testid="naive-output">
              {result.naive.slice(0, 30).map((n, i) => (
                <li key={i} className="text-bad">
                  message? {JSON.stringify(n)}
                </li>
              ))}
            </ul>
            <div className="mt-2">
              <Explain>
                With small chunks the naive receiver sees pieces and fragments; with large chunks it sees several messages glued
                together. It only "works" when each chunk happens to equal one message, which is exactly what you see on a fast local
                test, and why this bug survives until production.
              </Explain>
            </div>
          </Card>
        </>
      ) : (
        <ErrorLine testId="framing-error">{result.error}</ErrorLine>
      )}
    </div>
  )
}
