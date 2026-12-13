import { useEffect, useState } from 'react'
import { topics } from '@content/learn'
import type { CommandSnippet, Os, Topic } from '@content/types'
import { Badge } from '../../components/ui/Badge'
import { Card } from '../../components/ui/Card'
import { CodeBlock } from '../../components/ui/CodeBlock'
import { ExternalLink } from '../../components/ui/ExternalLink'
import { useAppStore } from '../../stores/app-store'
import { Quiz } from './Quiz'

const OS_LABEL: Record<Os, string> = { macos: 'macOS', windows: 'Windows PowerShell', both: 'macOS and Windows' }

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <Card title={`${n}. ${title}`} className="scroll-mt-4">
      <div className="space-y-3 text-[13.5px] leading-relaxed text-fg-muted">{children}</div>
    </Card>
  )
}

const bullets = (items: string[]) => (
  <ul className="list-disc space-y-1.5 pl-5">
    {items.map((i) => (
      <li key={i}>{i}</li>
    ))}
  </ul>
)

function Commands({ commands }: { commands: CommandSnippet[] }) {
  return (
    <div className="space-y-3">
      {commands.map((c) => (
        <div key={c.command}>
          <p className="mb-1.5">
            <Badge tone="accent">{OS_LABEL[c.os]}</Badge> <span className="ml-1">{c.note}</span>
          </p>
          <CodeBlock code={c.command} label={c.os === 'windows' ? 'powershell' : c.os === 'macos' ? 'zsh' : 'any terminal'} />
        </div>
      ))}
    </div>
  )
}

function TopicView({ topic }: { topic: Topic }) {
  const completed = useAppStore((s) => s.completedTopics[topic.id] ?? false)
  const setCompleted = useAppStore((s) => s.setTopicCompleted)

  return (
    <article className="fade-in space-y-4" data-testid="topic">
      <header className="flex items-start justify-between gap-4">
        <div>
          <div className="mb-1 flex items-center gap-2">
            <Badge>{topic.milestone}</Badge>
          </div>
          <h1 className="text-xl font-medium tracking-tight">{topic.title}</h1>
          <p className="mt-1 max-w-2xl text-sm text-fg-muted">{topic.summary}</p>
        </div>
        <button
          type="button"
          onClick={() => setCompleted(topic.id, !completed)}
          aria-pressed={completed}
          className={`shrink-0 rounded-md border px-3 py-1.5 text-xs ${
            completed ? 'border-ok/50 text-ok' : 'border-line-strong text-fg-muted hover:text-fg'
          }`}
        >
          {completed ? 'Completed' : 'Mark as done'}
        </button>
      </header>

      <Section n={1} title="Beginner-friendly explanation">
        {topic.explanation.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </Section>
      <Section n={2} title="Why it exists">
        {topic.why.map((p) => (
          <p key={p}>{p}</p>
        ))}
      </Section>
      <Section n={3} title="Real-world examples">
        {bullets(topic.examples)}
      </Section>
      <Section n={4} title={`Architecture diagram: ${topic.diagram.title}`}>
        <pre className="overflow-x-auto rounded-md border border-line bg-canvas p-3 font-mono text-xs leading-snug text-fg">
          {topic.diagram.art}
        </pre>
        <p>{topic.diagram.caption}</p>
      </Section>
      <Section n={5} title="Step-by-step experiment">
        <ol className="list-decimal space-y-1.5 pl-5">
          {topic.experiment.map((s) => (
            <li key={s}>{s}</li>
          ))}
        </ol>
      </Section>
      <Section n={6} title="Terminal commands">
        <Commands commands={topic.commands} />
      </Section>
      <Section n={7} title="Expected output">
        <CodeBlock code={topic.expectedOutput} label="output" />
      </Section>
      <Section n={8} title="The output explained">
        {bullets(topic.outputExplained)}
      </Section>
      <Section n={9} title="Common beginner mistakes">
        {bullets(topic.mistakes)}
      </Section>
      <Section n={10} title="Challenge">
        <p>{topic.challenge}</p>
      </Section>
      <Section n={11} title="Knowledge test">
        <Quiz questions={topic.quiz} />
      </Section>
      <Section n={12} title="Official documentation">
        <ul className="space-y-1.5">
          {topic.docs.map((d) => (
            <li key={d.url}>
              <ExternalLink href={d.url}>{d.title}</ExternalLink>
            </li>
          ))}
        </ul>
      </Section>
    </article>
  )
}

export function LearnPage() {
  const requested = useAppStore((s) => s.learnTopicId)
  const [selected, setSelected] = useState(requested ?? topics[0]?.id)
  useEffect(() => {
    if (requested) setSelected(requested)
  }, [requested])
  const completed = useAppStore((s) => s.completedTopics)
  const topic = topics.find((t) => t.id === selected) ?? topics[0]

  return (
    <div className="mx-auto flex max-w-6xl gap-6 p-6">
      <aside className="w-56 shrink-0">
        <h2 className="mb-2 text-[10px] font-medium uppercase tracking-wider text-fg-subtle">Topics</h2>
        <ul className="space-y-px">
          {topics.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => setSelected(t.id)}
                className={`flex w-full items-center justify-between gap-2 rounded-md px-2 py-1.5 text-left text-[13px] ${
                  t.id === topic?.id ? 'bg-raised text-fg' : 'text-fg-muted hover:text-fg'
                }`}
              >
                <span className="truncate">{t.title}</span>
                {completed[t.id] && <span className="text-ok">✓</span>}
              </button>
            </li>
          ))}
        </ul>
        <p className="mt-4 text-[11.5px] leading-snug text-fg-subtle">
          More topics arrive with each milestone. Progress is kept for this session; saving it to disk comes with the
          database in milestone 5.
        </p>
      </aside>
      <div className="min-w-0 flex-1">{topic && <TopicView topic={topic} />}</div>
    </div>
  )
}
