import type { ChoiceQuestionElement } from '../content/types'
import { useAnswers } from '../state/AnswersContext'

export function ChoiceQuestion({ el, screenId }: { el: ChoiceQuestionElement; screenId: string }) {
  const { answers, dispatch } = useAnswers()
  const record = answers[el.id]
  const selected = Array.isArray(record?.value) ? record.value : []

  function toggle(i: number) {
    const next = el.multi
      ? selected.includes(i)
        ? selected.filter((v) => v !== i)
        : [...selected, i].sort((a, b) => a - b)
      : [i]
    dispatch({ type: 'answer', questionId: el.id, value: next, screenId })
  }

  return (
    <fieldset className="question" onClick={(e) => e.stopPropagation()}>
      <legend className="question-prompt">{el.prompt}</legend>
      <div className="options">
        {el.options.map((label, i) => (
          <button
            key={i}
            type="button"
            className={`btn option${selected.includes(i) ? ' selected' : ''}`}
            aria-pressed={selected.includes(i)}
            onClick={() => toggle(i)}
          >
            {label}
          </button>
        ))}
      </div>
    </fieldset>
  )
}
