import type { TextQuestionElement } from '../content/types'
import { useAnswers } from '../state/AnswersContext'

export function TextQuestion({ el, screenId }: { el: TextQuestionElement; screenId: string }) {
  const { answers, dispatch } = useAnswers()
  const record = answers[el.id]
  const value = typeof record?.value === 'string' ? record.value : ''

  return (
    <div className="question" onClick={(e) => e.stopPropagation()}>
      <label className="question-prompt" htmlFor={`q-${el.id}`}>
        {el.prompt}
      </label>
      <textarea
        id={`q-${el.id}`}
        className="text-answer"
        rows={4}
        value={value}
        placeholder={el.placeholder}
        onChange={(e) =>
          dispatch({ type: 'answer', questionId: el.id, value: e.target.value, screenId })
        }
      />
    </div>
  )
}
