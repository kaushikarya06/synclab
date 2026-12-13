import type { ReactNode } from 'react'

type Tone = 'neutral' | 'ok' | 'bad' | 'warn' | 'accent'

const TONES: Record<Tone, string> = {
  neutral: 'border-line-strong text-fg-muted',
  ok: 'border-ok/40 text-ok',
  bad: 'border-bad/40 text-bad',
  warn: 'border-warn/40 text-warn',
  accent: 'border-accent/40 text-accent'
}

export function Badge({ tone = 'neutral', children }: { tone?: Tone; children: ReactNode }) {
  return (
    <span
      className={`inline-flex items-center rounded border px-1.5 py-px font-mono text-[10px] uppercase tracking-wide ${TONES[tone]}`}
    >
      {children}
    </span>
  )
}
