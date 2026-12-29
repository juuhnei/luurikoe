import type { ChoiceQuestionElement, QuestionElement } from '../content/types'

/** Text answer, or selected option indices for a choice question. */
export type AnswerValue = string | number[]

export interface AnswerRecord {
  value: AnswerValue
  screenId: string
}

export type AnswersState = Record<string, AnswerRecord>

export type AnswersAction =
  | { type: 'answer'; questionId: string; value: AnswerValue; screenId: string }
  | { type: 'reset' }

export function answersReducer(state: AnswersState, action: AnswersAction): AnswersState {
  switch (action.type) {
    case 'answer':
      return {
        ...state,
        [action.questionId]: { value: action.value, screenId: action.screenId },
      }
    case 'reset':
      return {}
  }
}

export function isAnswered(record: AnswerRecord | undefined): boolean {
  if (!record) return false
  return Array.isArray(record.value) ? record.value.length > 0 : record.value.trim().length > 0
}

/** Whether the recorded answer matches `correct`; null when the question isn't scored. */
export function isCorrect(
  question: QuestionElement,
  record: AnswerRecord | undefined,
): boolean | null {
  if (question.type !== 'choice-question' || !question.correct) return null
  return choiceMatches(question, record)
}

function choiceMatches(
  question: ChoiceQuestionElement,
  record: AnswerRecord | undefined,
): boolean {
  if (!record || !Array.isArray(record.value)) return false
  const selected = [...record.value].sort((a, b) => a - b)
  const correct = [...(question.correct ?? [])].sort((a, b) => a - b)
  return selected.length === correct.length && selected.every((v, i) => v === correct[i])
}
