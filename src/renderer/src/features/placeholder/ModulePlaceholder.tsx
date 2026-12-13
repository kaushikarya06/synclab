import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import type { ModuleDef } from '../../lib/modules'

/** Honest placeholder for a lab that a later milestone builds. */
export function ModulePlaceholder({ module }: { module: ModuleDef }) {
  const Icon = module.icon
  return (
    <div className="fade-in mx-auto max-w-3xl p-6">
      <div className="mb-4 flex items-center gap-3">
        <span className="flex size-10 items-center justify-center rounded-lg border border-line bg-panel text-accent">
          <Icon size={20} aria-hidden />
        </span>
        <div>
          <h1 className="text-xl font-medium tracking-tight">{module.label}</h1>
          <div className="mt-1 flex items-center gap-2">
            <Badge tone="warn">not built yet</Badge>
            <span className="text-xs text-fg-muted">arrives in milestone {module.milestone}</span>
          </div>
        </div>
      </div>
      <Card title="What this lab will be">
        <p className="text-sm leading-relaxed text-fg-muted">{module.blurb}</p>
      </Card>
      <Card title="What you will learn" className="mt-4">
        <ul className="list-disc space-y-1.5 pl-5 text-sm text-fg-muted">
          {module.learns.map((item) => (
            <li key={item}>{item}</li>
          ))}
        </ul>
      </Card>
    </div>
  )
}
