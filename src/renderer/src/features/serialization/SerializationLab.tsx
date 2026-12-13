import { useState } from 'react'
import { Base64Tab } from './Base64Tab'
import { BinaryTab } from './BinaryTab'
import { FramingTab } from './FramingTab'
import { JsonTab } from './JsonTab'
import { TextTab } from './TextTab'
import { ValidationTab } from './ValidationTab'
import { useAppStore } from '../../stores/app-store'

const TABS = [
  { id: 'text', label: 'Text & UTF-8', view: TextTab },
  { id: 'base64', label: 'Base64 & hex', view: Base64Tab },
  { id: 'json', label: 'JSON', view: JsonTab },
  { id: 'binary', label: 'Binary format', view: BinaryTab },
  { id: 'framing', label: 'Framing', view: FramingTab },
  { id: 'validation', label: 'Validation', view: ValidationTab }
] as const

export function SerializationLab() {
  const [tab, setTab] = useState<(typeof TABS)[number]['id']>('text')
  const openTopic = useAppStore((s) => s.openTopic)
  const Active = TABS.find((t) => t.id === tab)!.view

  return (
    <div className="mx-auto max-w-4xl px-8 py-8" data-testid="serialization-lab">
      <header className="mb-5 flex items-start justify-between gap-4">
        <div>
          <h1 className="text-xl font-medium tracking-tight">Serialization Lab</h1>
          <p className="mt-1 max-w-2xl text-sm text-fg-muted">
            A network carries bytes, nothing else. Everything on this page is real code running in your app: nothing is mocked, except
            the chunk cutting in the Framing tab, which is labelled.
          </p>
        </div>
        <button
          type="button"
          onClick={() => openTopic('serialization-framing')}
          className="shrink-0 rounded-md border border-line-strong px-3 py-1.5 text-xs text-fg-muted transition-colors hover:bg-raised hover:text-fg"
          data-testid="open-serialization-topic"
        >
          Read the lesson
        </button>
      </header>

      <div role="tablist" aria-label="Serialization lab sections" className="mb-5 flex flex-wrap gap-1 border-b border-line">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            id={`tab-${t.id}`}
            aria-selected={tab === t.id}
            aria-controls="serialization-panel"
            data-testid={`tab-${t.id}`}
            onClick={() => setTab(t.id)}
            className={`-mb-px border-b-2 px-3 py-2 text-[13px] transition-colors ${
              tab === t.id ? 'border-accent text-fg' : 'border-transparent text-fg-muted hover:text-fg'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      <div role="tabpanel" id="serialization-panel" aria-labelledby={`tab-${tab}`}>
        <Active />
      </div>
    </div>
  )
}
