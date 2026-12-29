import { deck } from '../content/deck'
import type { ChoiceQuestionElement, QuestionElement, SummaryElement } from '../content/types'
import { allQuestions } from '../content/utils'
import { useAnswers } from '../state/AnswersContext'
import { isAnswered } from '../state/answersReducer'
import { useProgress } from '../state/ProgressContext'
import { clearStored } from '../state/storage'

/**
 * Lists the questions with their options and the answers, for talking through
 * with an adult; nothing is graded. With `signatures` it is a form to sign.
 */
export function SummaryView({ el }: { el: SummaryElement }) {
  const { answers, dispatch } = useAnswers()
  const { reset: resetProgress } = useProgress()
  const questions = allQuestions(deck).filter(({ section }) => !el.section || section.id === el.section)
  const form = Boolean(el.signatures?.length)

  function textAnswer(q: QuestionElement): string {
    const record = answers[q.id]
    return record && isAnswered(record) ? String(record.value) : ''
  }

  /** Every option is listed so the wrong ones are there to talk about; the picked ones are marked. */
  function choiceAnswer(q: ChoiceQuestionElement) {
    const record = answers[q.id]
    const picked = record && isAnswered(record) && Array.isArray(record.value) ? record.value : []
    return (
      <>
        <ul className="summary-options">
          {q.options.map((option, i) => (
            <li key={i} className={picked.includes(i) ? 'picked' : undefined}>
              <span aria-hidden="true">{picked.includes(i) ? '☑' : '☐'}</span> {option}
              {picked.includes(i) && <span className="visually-hidden"> (valittu)</span>}
            </li>
          ))}
        </ul>
        {picked.length === 0 && <p className="summary-answer">Ei vastausta</p>}
      </>
    )
  }

  function startOver() {
    if (!window.confirm('Haluatko varmasti aloittaa alusta? Vastauksesi ja edistymisesi poistetaan.')) {
      return
    }
    dispatch({ type: 'reset' })
    resetProgress()
    clearStored()
    window.location.hash = '#/'
  }

  return (
    <section className="summary">
      <ol className="summary-list">
        {questions.map(({ question }) => (
          <li key={question.id} className="summary-item">
            <p className="summary-prompt">{question.prompt}</p>
            {question.type === 'choice-question' ? (
              choiceAnswer(question)
            ) : (
              <TextAnswer text={textAnswer(question)} form={form} />
            )}
          </li>
        ))}
      </ol>
      {form && (
        <div className="signatures">
          {el.signatures!.map((name, i) => (
            <div key={i} className="signature">
              <span className="signature-line" />
              <span className="signature-name">{name}, päiväys ja allekirjoitus</span>
            </div>
          ))}
        </div>
      )}
      <div className="summary-actions no-print">
        <button type="button" className="btn btn-primary" onClick={() => window.print()}>
          Tulosta / tallenna PDF
        </button>
        {!form && (
          <button type="button" className="btn btn-ghost" onClick={startOver}>
            Aloita alusta
          </button>
        )}
      </div>
    </section>
  )
}

/** A written answer; an empty one is "Ei vastausta", or on a form a blank line to fill in by hand. */
function TextAnswer({ text, form }: { text: string; form: boolean }) {
  if (text) return <p className="summary-answer summary-text">{text}</p>
  if (form) return <span className="write-line" aria-label="Tyhjä, täytä käsin" />
  return <p className="summary-answer">Ei vastausta</p>
}
