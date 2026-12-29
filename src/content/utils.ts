import { isQuestion } from './types'
import type { Deck, DeckElement, QuestionElement, Screen, Section } from './types'

/** All questions inside a list of elements, including those nested in reveals. */
export function collectQuestions(elements: DeckElement[]): QuestionElement[] {
  const out: QuestionElement[] = []
  for (const el of elements) {
    if (isQuestion(el)) out.push(el)
    else if (el.type === 'reveal') out.push(...collectQuestions(el.content))
  }
  return out
}

/** All questions on a screen. */
export function screenQuestions(screen: Screen): QuestionElement[] {
  return collectQuestions(screen.extras ?? [])
}

export interface DeckScreen {
  section: Section
  screen: Screen
}

/** Every slide in the deck, in presentation order. */
export function allScreens(deck: Deck): DeckScreen[] {
  return deck.sections.flatMap((section) =>
    section.screens.map((screen) => ({ section, screen })),
  )
}

export interface DeckQuestion extends DeckScreen {
  question: QuestionElement
}

/** Every question in the deck, in presentation order. */
export function allQuestions(deck: Deck): DeckQuestion[] {
  return allScreens(deck).flatMap(({ section, screen }) =>
    screenQuestions(screen).map((question) => ({ section, screen, question })),
  )
}
