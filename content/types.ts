/**
 * The shapes of SyncLab's learning content.
 *
 * Everything you read in the app's Learn section, glossary and command
 * reference is written ONCE, in these typed files, and then used twice:
 *   1. rendered inside the app, and
 *   2. turned into LEARNING_GUIDE.md / GLOSSARY.md / COMMAND_CHEATSHEET.md
 *      by `npm run docs:build`.
 * Because both come from the same source, the app and the documents can never disagree.
 */

export type Os = 'macos' | 'windows' | 'both'

export interface CommandSnippet {
  os: Os
  command: string
  /** What this command does, in one sentence. */
  note: string
}

export interface QuizQuestion {
  question: string
  options: string[]
  /** Index into `options` of the correct answer. */
  answer: number
  explanation: string
}

export interface DocLink {
  title: string
  url: string
}

/** One learning topic. The fields mirror the 12-part template, in order. */
export interface Topic {
  id: string
  title: string
  /** The milestone that introduces this topic. */
  milestone: string
  summary: string
  /** 1. Beginner-friendly explanation */
  explanation: string[]
  /** 2. Why the concept exists */
  why: string[]
  /** 3. Real-world examples */
  examples: string[]
  /** 4. Architecture diagram (plain text art, so it works everywhere) */
  diagram: { title: string; art: string; caption: string }
  /** 5. Step-by-step practical experiment */
  experiment: string[]
  /** 6. Terminal commands */
  commands: CommandSnippet[]
  /** 7. Expected output */
  expectedOutput: string
  /** 8. Explanation of the output */
  outputExplained: string[]
  /** 9. Common beginner mistakes */
  mistakes: string[]
  /** 10. A small challenge */
  challenge: string
  /** 11. A short knowledge test */
  quiz: QuizQuestion[]
  /** 12. Official documentation */
  docs: DocLink[]
}

export interface GlossaryTerm {
  term: string
  definition: string
}

export type CommandCategory = 'Processes' | 'Environment' | 'Logs' | 'Filesystem' | 'Encoding' | 'Network'

/** A reference entry for the Unix Command Center. Every entry here is read-only/safe. */
export interface CommandEntry {
  id: string
  title: string
  category: CommandCategory
  purpose: string
  syntax: { macos?: string; windows?: string }
  example: { macos?: string; windows?: string }
  expectedOutput: string
  explanation: string
}
