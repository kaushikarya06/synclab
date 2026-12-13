interface SparklineProps {
  /** Real samples, oldest first. */
  values: number[]
  /** How to print the min/max labels. */
  format: (n: number) => string
  label: string
  /** Fix the vertical range (for example 0..100); otherwise it fits the data. */
  fixedMax?: number
  stroke?: string
}

/** A tiny line chart of measured samples. It never draws anything until it has data. */
export function Sparkline({ values, format, label, fixedMax, stroke = 'var(--color-accent)' }: SparklineProps) {
  const W = 220
  const H = 44
  if (values.length < 2) {
    return (
      <div className="flex h-11 items-center text-[11px] text-fg-subtle" role="img" aria-label={`${label}: waiting for samples`}>
        collecting samples...
      </div>
    )
  }
  const min = fixedMax === undefined ? Math.min(...values) : 0
  const max = fixedMax ?? Math.max(...values)
  const span = max - min || 1
  const points = values
    .map((v, i) => {
      const x = (i / (values.length - 1)) * W
      const y = H - 2 - ((Math.min(Math.max(v, min), max) - min) / span) * (H - 4)
      return `${x.toFixed(1)},${y.toFixed(1)}`
    })
    .join(' ')
  const latest = values[values.length - 1] ?? 0
  return (
    <div>
      <svg viewBox={`0 0 ${W} ${H}`} className="h-11 w-full" role="img" aria-label={`${label}: latest ${format(latest)}`} preserveAspectRatio="none">
        <polyline points={points} fill="none" stroke={stroke} strokeWidth="1.5" vectorEffect="non-scaling-stroke" />
      </svg>
      <div className="mt-1 flex justify-between font-mono text-[10px] text-fg-subtle">
        <span>min {format(min)}</span>
        <span>max {format(max)}</span>
      </div>
    </div>
  )
}
