import { createContext, useContext, useEffect, useReducer } from 'react'
import type { Dispatch, ReactNode } from 'react'
import { answersReducer } from './answersReducer'
import type { AnswersAction, AnswersState } from './answersReducer'
import { loadAnswers, saveAnswers } from './storage'

interface AnswersContextValue {
  answers: AnswersState
  dispatch: Dispatch<AnswersAction>
}

const AnswersContext = createContext<AnswersContextValue | null>(null)

export function AnswersProvider({ children }: { children: ReactNode }) {
  const [answers, dispatch] = useReducer(answersReducer, undefined, loadAnswers)

  useEffect(() => {
    saveAnswers(answers)
  }, [answers])

  return <AnswersContext.Provider value={{ answers, dispatch }}>{children}</AnswersContext.Provider>
}

export function useAnswers(): AnswersContextValue {
  const ctx = useContext(AnswersContext)
  if (!ctx) throw new Error('useAnswers must be used inside <AnswersProvider>')
  return ctx
}
