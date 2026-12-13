/**
 * Pure functions that turn the typed content into Markdown.
 * Kept separate from build-docs.ts so tests can call them without touching disk.
 */
import type { CommandEntry, CommandSnippet, GlossaryTerm, Os, Topic } from '../content/types'

export const SECTION_TITLES = [
  'Beginner-friendly explanation',
  'Why it exists',
  'Real-world examples',
  'Architecture diagram',
  'Step-by-step experiment',
  'Terminal commands',
  'Expected output',
  'The output explained',
  'Common beginner mistakes',
  'Challenge',
  'Knowledge test',
  'Official documentation'
] as const

const OS_LABEL: Record<Os, string> = { macos: 'macOS', windows: 'Windows (PowerShell)', both: 'macOS and Windows' }

const bullets = (items: string[]): string => items.map((i) => `- ${i}`).join('\n')
const numbered = (items: string[]): string => items.map((i, n) => `${n + 1}. ${i}`).join('\n')
const fence = (text: string): string => '```text\n' + text + '\n```'

function snippet(s: CommandSnippet): string {
  return `**${OS_LABEL[s.os]}** - ${s.note}\n\n` + '```\n' + s.command + '\n```'
}

export function renderTopic(topic: Topic): string {
  const t = SECTION_TITLES
  const quiz = topic.quiz
    .map(
      (q, n) =>
        `**Q${n + 1}. ${q.question}**\n\n` +
        q.options.map((o, i) => `- ${String.fromCharCode(97 + i)}) ${o}`).join('\n') +
        `\n\n*Answer: ${String.fromCharCode(97 + q.answer)}.* ${q.explanation}`
    )
    .join('\n\n')
  return [
    `## ${topic.title}`,
    `*Introduced in milestone ${topic.milestone}.* ${topic.summary}`,
    `### 1. ${t[0]}\n\n${topic.explanation.join('\n\n')}`,
    `### 2. ${t[1]}\n\n${topic.why.join('\n\n')}`,
    `### 3. ${t[2]}\n\n${bullets(topic.examples)}`,
    `### 4. ${t[3]}: ${topic.diagram.title}\n\n${fence(topic.diagram.art)}\n\n${topic.diagram.caption}`,
    `### 5. ${t[4]}\n\n${numbered(topic.experiment)}`,
    `### 6. ${t[5]}\n\n${topic.commands.map(snippet).join('\n\n')}`,
    `### 7. ${t[6]}\n\n${fence(topic.expectedOutput)}`,
    `### 8. ${t[7]}\n\n${bullets(topic.outputExplained)}`,
    `### 9. ${t[8]}\n\n${bullets(topic.mistakes)}`,
    `### 10. ${t[9]}\n\n${topic.challenge}`,
    `### 11. ${t[10]}\n\n${quiz}`,
    `### 12. ${t[11]}\n\n${topic.docs.map((d) => `- [${d.title}](${d.url})`).join('\n')}`
  ].join('\n\n')
}

export function renderLearningGuide(topics: Topic[]): string {
  const toc = topics.map((t) => `- [${t.title}](#${slug(t.title)}) (${t.milestone})`).join('\n')
  return [
    '# SyncLab Learning Guide',
    '> Generated from `content/learn/` by `npm run docs:build`. Do not edit by hand: edit the content files instead.',
    'Every topic follows the same twelve parts, so you always know where to look.',
    `## Topics\n\n${toc}`,
    ...topics.map(renderTopic)
  ].join('\n\n') + '\n'
}

export function renderGlossary(terms: GlossaryTerm[]): string {
  const sorted = [...terms].sort((a, b) => a.term.localeCompare(b.term))
  return [
    '# SyncLab Glossary',
    '> Generated from `content/glossary.ts` by `npm run docs:build`.',
    ...sorted.map((t) => `**${t.term}**\n: ${t.definition}`)
  ].join('\n\n') + '\n'
}

export function renderCheatsheet(commands: CommandEntry[], topics: Topic[]): string {
  const entry = (c: CommandEntry): string => {
    const lines = [`### ${c.title}`, `*${c.category}.* ${c.purpose}`]
    if (c.syntax.macos) lines.push(`**macOS syntax**\n\n\`\`\`\n${c.syntax.macos}\n\`\`\``)
    if (c.syntax.windows) lines.push(`**Windows (PowerShell) syntax**\n\n\`\`\`\n${c.syntax.windows}\n\`\`\``)
    if (c.example.macos) lines.push(`**macOS example**\n\n\`\`\`\n${c.example.macos}\n\`\`\``)
    if (c.example.windows) lines.push(`**Windows example**\n\n\`\`\`\n${c.example.windows}\n\`\`\``)
    lines.push(`**Expected output**\n\n${fence(c.expectedOutput)}`, c.explanation)
    return lines.join('\n\n')
  }
  const experiments = topics
    .map((t) => `### ${t.title} (${t.milestone})\n\n${t.commands.map(snippet).join('\n\n')}`)
    .join('\n\n')
  return [
    '# SyncLab Command Cheatsheet',
    '> Generated from `content/commands.ts` and `content/learn/` by `npm run docs:build`. Every command is read-only.',
    '## Command reference',
    ...commands.map(entry),
    '## Commands used in experiments',
    experiments
  ].join('\n\n') + '\n'
}

function slug(title: string): string {
  return title.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '')
}
