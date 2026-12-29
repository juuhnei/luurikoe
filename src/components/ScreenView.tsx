import type { Screen } from '../content/types'
import { screenQuestions } from '../content/utils'
import { useAnswers } from '../state/AnswersContext'
import { isAnswered } from '../state/answersReducer'
import { ContractActions } from './ContractActions'
import { Slide } from './Slide'

interface Props {
  screen: Screen
  /** First slide of its section: "back" returns to the main page. */
  isFirst: boolean
  /** Last slide of its section: "next" finishes the section. */
  isLast: boolean
  /** A contract slide gets "copy all" and "save as PDF" buttons under it. */
  contract?: boolean
  onNext: () => void
  onPrev: () => void
}

export function ScreenView({ screen, isFirst, isLast, contract, onNext, onPrev }: Props) {
  const { answers } = useAnswers()
  const questions = screenQuestions(screen)
  const allAnswered = questions.every((q) => isAnswered(answers[q.id]))

  // Tapping through is never used on the last slide so a stray tap cannot
  // finish the section by accident.
  const tapAnywhere = screen.advance === 'tap-anywhere' && !isLast
  const nextLocked = screen.advance === 'auto-after-answer' && !allAnswered

  return (
    <div className="screen">
      {tapAnywhere ? (
        <div
          className="screen-card tappable"
          role="button"
          tabIndex={0}
          aria-label="Jatka seuraavaan ruutuun"
          onClick={onNext}
          onKeyDown={(e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault()
              onNext()
            }
          }}
        >
          <Slide screen={screen} />
          <p className="tap-hint">Napauta ruutua jatkaaksesi 👆</p>
        </div>
      ) : (
        <div className="screen-card">
          <Slide screen={screen} />
          {contract && <ContractActions screen={screen} />}
        </div>
      )}
      <nav className="nav no-print">
        <button type="button" className="btn btn-ghost" onClick={onPrev}>
          {isFirst ? '‹ Etusivu' : '‹ Edellinen'}
        </button>
        {!tapAnywhere && (
          <button
            type="button"
            className="btn btn-primary"
            onClick={onNext}
            disabled={nextLocked}
          >
            {isLast ? 'Valmis ✓' : 'Seuraava ›'}
          </button>
        )}
      </nav>
      {nextLocked && <p className="nav-hint no-print">Vastaa ensin, niin pääset eteenpäin.</p>}
    </div>
  )
}
