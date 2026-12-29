import { describe, expect, it } from 'vitest'
import { answersReducer, isAnswered, isCorrect } from './answersReducer'
import type { AnswersState } from './answersReducer'
import type { ChoiceQuestionElement, TextQuestionElement } from '../content/types'

const choiceQ: ChoiceQuestionElement = {
  type: 'choice-question',
  id: 'q1',
  prompt: 'Testi?',
  options: ['a', 'b', 'c'],
  correct: [0, 2],
}

const textQ: TextQuestionElement = {
  type: 'text-question',
  id: 'q2',
  prompt: 'Kerro?',
}

describe('answersReducer', () => {
  it('records an answer', () => {
    const state = answersReducer(
      {},
      { type: 'answer', questionId: 'q1', value: [1], screenId: 's1' },
    )
    expect(state).toEqual({ q1: { value: [1], screenId: 's1' } })
  })

  it('overwrites the same question and keeps others', () => {
    const initial: AnswersState = {
      q1: { value: [1], screenId: 's1' },
      q2: { value: 'moi', screenId: 's2' },
    }
    const state = answersReducer(initial, {
      type: 'answer',
      questionId: 'q1',
      value: [0, 2],
      screenId: 's1',
    })
    expect(state.q1.value).toEqual([0, 2])
    expect(state.q2.value).toBe('moi')
  })

  it('reset clears all answers', () => {
    const initial: AnswersState = { q1: { value: [1], screenId: 's1' } }
    expect(answersReducer(initial, { type: 'reset' })).toEqual({})
  })
})

describe('isAnswered', () => {
  it('is false for missing, empty and whitespace-only answers', () => {
    expect(isAnswered(undefined)).toBe(false)
    expect(isAnswered({ value: '', screenId: 's' })).toBe(false)
    expect(isAnswered({ value: '   ', screenId: 's' })).toBe(false)
    expect(isAnswered({ value: [], screenId: 's' })).toBe(false)
  })

  it('is true for real answers', () => {
    expect(isAnswered({ value: 'vastaus', screenId: 's' })).toBe(true)
    expect(isAnswered({ value: [2], screenId: 's' })).toBe(true)
  })
})

describe('isCorrect', () => {
  it('is null for text questions and unscored choice questions', () => {
    expect(isCorrect(textQ, { value: 'moi', screenId: 's' })).toBeNull()
    const unscored: ChoiceQuestionElement = { ...choiceQ, correct: undefined }
    expect(isCorrect(unscored, { value: [1], screenId: 's' })).toBeNull()
  })

  it('matches regardless of selection order', () => {
    expect(isCorrect(choiceQ, { value: [2, 0], screenId: 's' })).toBe(true)
  })

  it('is false for wrong, partial or missing answers', () => {
    expect(isCorrect(choiceQ, { value: [1], screenId: 's' })).toBe(false)
    expect(isCorrect(choiceQ, { value: [0], screenId: 's' })).toBe(false)
    expect(isCorrect(choiceQ, undefined)).toBe(false)
  })
})
