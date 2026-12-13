import { useState } from 'react'
import type { QuizQuestion } from '@content/types'

export function Quiz({ questions }: { questions: QuizQuestion[] }) {
  const [picked, setPicked] = useState<Record<number, number>>({})
  const answered = Object.keys(picked).length
  const correct = questions.filter((q, i) => picked[i] === q.answer).length

  return (
    <div className="space-y-5" data-testid="quiz">
      {questions.map((q, qi) => {
        const choice = picked[qi]
        const isAnswered = choice !== undefined
        return (
          <fieldset key={q.question}>
            <legend className="mb-2 text-sm font-medium text-fg">
              {qi + 1}. {q.question}
            </legend>
            <div className="space-y-1.5">
              {q.options.map((option, oi) => {
                const isChosen = choice === oi
                const isRight = oi === q.answer
                let style = 'border-line text-fg-muted hover:border-line-strong hover:text-fg'
                if (isAnswered && isRight) style = 'border-ok/50 bg-ok/10 text-fg'
                else if (isAnswered && isChosen) style = 'border-bad/50 bg-bad/10 text-fg'
                return (
                  <button
                    key={option}
                    type="button"
                    disabled={isAnswered}
                    onClick={() => setPicked((p) => ({ ...p, [qi]: oi }))}
                    className={`block w-full rounded-md border px-3 py-2 text-left text-[13px] transition-colors ${style}`}
                  >
                    {option}
                  </button>
                )
              })}
            </div>
            {isAnswered && (
              <p className="mt-2 text-[12.5px] leading-relaxed text-fg-muted">
                <span className={choice === q.answer ? 'text-ok' : 'text-bad'}>
                  {choice === q.answer ? 'Correct. ' : 'Not quite. '}
                </span>
                {q.explanation}
              </p>
            )}
          </fieldset>
        )
      })}
      {answered === questions.length && (
        <p className="text-sm text-fg">
          Score: {correct} of {questions.length}
        </p>
      )}
    </div>
  )
}
