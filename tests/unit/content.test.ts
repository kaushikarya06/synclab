import { describe, expect, it } from 'vitest'
import { commands } from '../../content/commands'
import { glossary } from '../../content/glossary'
import { topics } from '../../content/learn'
import { renderCheatsheet, renderGlossary, renderLearningGuide, renderTopic, SECTION_TITLES } from '../../scripts/docs-render'

describe('learning content follows the 12-part template', () => {
  it('has at least one topic with unique ids', () => {
    expect(topics.length).toBeGreaterThan(0)
    expect(new Set(topics.map((t) => t.id)).size).toBe(topics.length)
  })

  for (const topic of topics) {
    describe(topic.id, () => {
      it('fills every one of the 12 parts', () => {
        expect(topic.explanation.length).toBeGreaterThan(0)
        expect(topic.why.length).toBeGreaterThan(0)
        expect(topic.examples.length).toBeGreaterThan(0)
        expect(topic.diagram.art.trim()).not.toBe('')
        expect(topic.experiment.length).toBeGreaterThan(0)
        expect(topic.commands.length).toBeGreaterThan(0)
        expect(topic.expectedOutput.trim()).not.toBe('')
        expect(topic.outputExplained.length).toBeGreaterThan(0)
        expect(topic.mistakes.length).toBeGreaterThan(0)
        expect(topic.challenge.trim()).not.toBe('')
        expect(topic.quiz.length).toBeGreaterThan(0)
        expect(topic.docs.length).toBeGreaterThan(0)
      })

      it('has valid quiz answers and https documentation links', () => {
        for (const q of topic.quiz) {
          expect(q.options.length).toBeGreaterThanOrEqual(2)
          expect(Number.isInteger(q.answer)).toBe(true)
          expect(q.answer).toBeGreaterThanOrEqual(0)
          expect(q.answer).toBeLessThan(q.options.length)
          expect(q.explanation.trim()).not.toBe('')
        }
        for (const d of topic.docs) expect(d.url.startsWith('https://')).toBe(true)
      })

      it('renders all 12 numbered headings into the guide', () => {
        const md = renderTopic(topic)
        SECTION_TITLES.forEach((title, i) => expect(md).toContain(`### ${i + 1}. ${title}`))
      })
    })
  }
})

describe('generated documents', () => {
  it('the guide lists every topic', () => {
    const md = renderLearningGuide(topics)
    for (const t of topics) expect(md).toContain(`## ${t.title}`)
  })

  it('the glossary contains every term, alphabetically', () => {
    const md = renderGlossary(glossary)
    for (const g of glossary) expect(md).toContain(`**${g.term}**`)
    const order = [...glossary].map((g) => g.term).sort((a, b) => a.localeCompare(b))
    const positions = order.map((term) => md.indexOf(`**${term}**`))
    expect(positions).toEqual([...positions].sort((a, b) => a - b))
  })

  it('the cheatsheet contains every command and every experiment command', () => {
    const md = renderCheatsheet(commands, topics)
    for (const c of commands) expect(md).toContain(`### ${c.title}`)
    for (const t of topics) for (const s of t.commands) expect(md).toContain(s.command)
  })

  it('every command entry has an example for at least one operating system', () => {
    for (const c of commands) expect(c.example.macos ?? c.example.windows).toBeTruthy()
  })
})
