import type { ReactNode } from 'react'

export function Stat({ label, value, hint, testId }: { label: string; value: string; hint?: string; testId?: string }) {
  return (
    <div className="rounded-md border border-line bg-canvas px-3 py-2">
      <div className="text-[10px] uppercase tracking-wide text-fg-subtle">{label}</div>
      <div className="mt-0.5 font-mono text-lg tabular-nums text-fg" data-testid={testId}>
        {value}
      </div>
      {hint && <div className="mt-0.5 text-[11px] text-fg-subtle">{hint}</div>}
    </div>
  )
}

export function Label({ children, htmlFor }: { children: ReactNode; htmlFor?: string }) {
  return (
    <label htmlFor={htmlFor} className="mb-1 block text-[11px] font-medium uppercase tracking-wide text-fg-subtle">
      {children}
    </label>
  )
}

export const inputClass =
  'w-full rounded-md border border-line-strong bg-canvas px-2.5 py-1.5 font-mono text-[13px] text-fg outline-none transition-colors placeholder:text-fg-subtle focus:border-accent'

export function Pill({ active, onClick, children, testId }: { active: boolean; onClick: () => void; children: ReactNode; testId?: string }) {
  return (
    <button
      type="button"
      onClick={onClick}
      data-testid={testId}
      aria-pressed={active}
      className={`rounded-md border px-2.5 py-1 text-xs transition-colors ${
        active ? 'border-accent/50 bg-accent/10 text-accent' : 'border-line-strong text-fg-muted hover:bg-raised hover:text-fg'
      }`}
    >
      {children}
    </button>
  )
}

export function Explain({ children }: { children: ReactNode }) {
  return <p className="text-[12.5px] leading-relaxed text-fg-muted">{children}</p>
}

export function ErrorLine({ children, testId }: { children: ReactNode; testId?: string }) {
  return (
    <p role="alert" data-testid={testId} className="rounded-md border border-bad/40 bg-bad/10 px-3 py-2 text-[12.5px] text-bad">
      {children}
    </p>
  )
}
