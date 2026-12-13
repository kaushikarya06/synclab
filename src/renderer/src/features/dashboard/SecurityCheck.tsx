import { Check, X } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { PROBES, type ProbeResult } from '../../lib/probes'

export function SecurityCheck() {
  const [results, setResults] = useState<Record<string, ProbeResult>>({})

  useEffect(() => {
    let cancelled = false
    void (async () => {
      for (const probe of PROBES) {
        const result = await probe.run()
        if (cancelled) return
        setResults((prev) => ({ ...prev, [probe.id]: result }))
      }
    })()
    return () => {
      cancelled = true
    }
  }, [])

  const done = Object.keys(results).length
  const passed = Object.values(results).filter((r) => r.pass).length
  const allDone = done === PROBES.length

  return (
    <Card
      title="Security check"
      subtitle="Real experiments the page runs on itself"
      action={
        allDone ? (
          <Badge tone={passed === PROBES.length ? 'ok' : 'bad'}>
            {passed}/{PROBES.length} as expected
          </Badge>
        ) : (
          <Badge>running</Badge>
        )
      }
    >
      <ul className="divide-y divide-line" data-testid="security-probes">
        {PROBES.map((probe) => {
          const r = results[probe.id]
          return (
            <li
              key={probe.id}
              className="py-2 first:pt-0 last:pb-0"
              data-probe={probe.id}
              data-pass={r ? String(r.pass) : 'pending'}
            >
              <div className="flex items-start gap-2">
                <span className="mt-0.5 shrink-0" aria-hidden>
                  {r ? (
                    r.pass ? (
                      <Check size={14} className="text-ok" />
                    ) : (
                      <X size={14} className="text-bad" />
                    )
                  ) : (
                    <span className="block size-3 rounded-full border border-line-strong" />
                  )}
                </span>
                <div className="min-w-0 flex-1">
                  <code className="font-mono text-xs text-fg">{probe.label}</code>
                  <div className="mt-0.5 font-mono text-[11px] text-fg-muted">
                    expected <span className="text-fg">{probe.expected}</span>
                    {r && (
                      <>
                        {' '}
                        got <span className={r.pass ? 'text-ok' : 'text-bad'}>{r.actual}</span>
                      </>
                    )}
                  </div>
                  <p className="mt-0.5 text-[11.5px] leading-snug text-fg-subtle">{probe.explain}</p>
                </div>
              </div>
            </li>
          )
        })}
      </ul>
    </Card>
  )
}
