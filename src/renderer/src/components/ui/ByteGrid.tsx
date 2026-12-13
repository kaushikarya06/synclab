import { toHex } from '@shared/serialization/encodings'

export interface Segment {
  start: number
  length: number
  label: string
  /** 0-4: picks one of five colours. */
  tone: number
}

const TONES = [
  'bg-accent/15 text-accent',
  'bg-ok/15 text-ok',
  'bg-warn/15 text-warn',
  'bg-sim/20 text-sim',
  'bg-fg/15 text-fg'
]

interface ByteGridProps {
  bytes: Uint8Array
  segments?: Segment[]
  /** Show at most this many bytes; the rest is summarised. */
  maxBytes?: number
  ariaLabel: string
  testId?: string
}

/** Shows bytes in hexadecimal, 16 per row, with an offset column and optional coloured fields. */
export function ByteGrid({ bytes, segments = [], maxBytes = 192, ariaLabel, testId }: ByteGridProps) {
  const shown = Math.min(bytes.length, maxBytes)
  const segmentAt = (i: number): Segment | undefined => segments.find((s) => i >= s.start && i < s.start + s.length)
  const rows: number[] = []
  for (let i = 0; i < shown; i += 16) rows.push(i)

  if (bytes.length === 0) return <p className="font-mono text-xs text-fg-subtle">(no bytes)</p>

  return (
    <div>
      <div
        className="overflow-x-auto rounded-md border border-line bg-canvas p-2 font-mono text-[12px] leading-6"
        role="img"
        aria-label={`${ariaLabel}: ${bytes.length} bytes`}
        data-testid={testId}
        data-hex={toHex(bytes)}
      >
        {rows.map((offset) => (
          <div key={offset} className="flex items-center gap-1 whitespace-nowrap">
            <span className="w-9 shrink-0 select-none text-fg-subtle">{offset.toString(16).padStart(4, '0')}</span>
            {Array.from(bytes.slice(offset, Math.min(offset + 16, shown))).map((b, j) => {
              const i = offset + j
              const seg = segmentAt(i)
              return (
                <span
                  key={i}
                  title={seg ? `${seg.label} (byte ${i})` : `byte ${i}`}
                  className={`inline-block w-6 rounded-sm text-center ${seg ? TONES[seg.tone % TONES.length] : 'text-fg-muted'}`}
                >
                  {b.toString(16).padStart(2, '0')}
                </span>
              )
            })}
          </div>
        ))}
        {bytes.length > shown && <div className="pl-10 text-fg-subtle">... and {bytes.length - shown} more bytes</div>}
      </div>
      {segments.length > 0 && (
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px] text-fg-muted">
          {segments.map((s, i) => (
            <li key={`${s.label}-${i}`} className="flex items-center gap-1.5">
              <span className={`inline-block size-2.5 rounded-sm ${TONES[s.tone % TONES.length]!.split(' ')[0]}`} aria-hidden />
              {s.label}
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
