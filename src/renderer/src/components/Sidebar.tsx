import { MODULES, type ModuleDef } from '../lib/modules'
import { useAppStore } from '../stores/app-store'

const GROUPS: ModuleDef['group'][] = ['Overview', 'Labs', 'Tools']

export function Sidebar() {
  const route = useAppStore((s) => s.route)
  const setRoute = useAppStore((s) => s.setRoute)
  const version = useAppStore((s) => s.info?.version)

  return (
    <nav aria-label="Modules" className="flex w-60 shrink-0 flex-col border-r border-line bg-panel">
      <div className="flex-1 overflow-y-auto px-2 py-3">
        {GROUPS.map((group) => (
          <div key={group} className="mb-4">
            <h3 className="px-2 pb-1 text-[10px] font-medium uppercase tracking-wider text-fg-subtle">{group}</h3>
            <ul className="space-y-px">
              {MODULES.filter((m) => m.group === group).map((m) => {
                const active = route === m.id
                const Icon = m.icon
                return (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => setRoute(m.id)}
                      aria-current={active ? 'page' : undefined}
                      className={`relative flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left text-[13px] transition-colors ${
                        active ? 'bg-raised text-fg' : 'text-fg-muted hover:bg-raised/60 hover:text-fg'
                      }`}
                    >
                      {active && <span className="absolute inset-y-1 left-0 w-0.5 rounded bg-accent" aria-hidden />}
                      <Icon size={15} aria-hidden className={active ? 'text-accent' : ''} />
                      <span className="flex-1 truncate">{m.label}</span>
                      {m.milestone && (
                        <span className="font-mono text-[10px] text-fg-subtle" title="Arrives in this milestone">
                          {m.milestone}
                        </span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ul>
          </div>
        ))}
      </div>
      <div className="border-t border-line px-4 py-2.5 font-mono text-[11px] text-fg-subtle">
        {version ? `v${version}` : '...'} · works offline
      </div>
    </nav>
  )
}
