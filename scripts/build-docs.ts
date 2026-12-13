/** Generates the Markdown guides from the typed content. Run: npm run docs:build */
import { writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { commands } from '../content/commands'
import { glossary } from '../content/glossary'
import { topics } from '../content/learn'
import { renderCheatsheet, renderGlossary, renderLearningGuide } from './docs-render'

const root = resolve(__dirname, '..')
const outputs: Array<[string, string]> = [
  ['LEARNING_GUIDE.md', renderLearningGuide(topics)],
  ['GLOSSARY.md', renderGlossary(glossary)],
  ['COMMAND_CHEATSHEET.md', renderCheatsheet(commands, topics)]
]
for (const [name, text] of outputs) {
  writeFileSync(resolve(root, name), text, 'utf8')
  console.log(`wrote ${name} (${text.length} characters)`)
}
