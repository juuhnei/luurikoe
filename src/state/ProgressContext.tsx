import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import type { ReactNode } from 'react'
import { emptyProgress, loadProgress, saveProgress } from './storage'
import type { Progress } from './storage'

interface ProgressContextValue {
  progress: Progress
  /** Marks a section done and rewinds its position to the first slide. */
  markCompleted: (sectionId: string) => void
  setPosition: (sectionId: string, index: number) => void
  reset: () => void
}

const ProgressContext = createContext<ProgressContextValue | null>(null)

/** Section completion state. `persist={false}` keeps it in memory only (editor preview). */
export function ProgressProvider({
  children,
  persist = true,
}: {
  children: ReactNode
  persist?: boolean
}) {
  const [progress, setProgress] = useState<Progress>(() =>
    persist ? loadProgress() : emptyProgress(),
  )

  useEffect(() => {
    if (persist) saveProgress(progress)
  }, [progress, persist])

  const markCompleted = useCallback((sectionId: string) => {
    setProgress((p) => ({
      completed: { ...p.completed, [sectionId]: new Date().toISOString() },
      position: { ...p.position, [sectionId]: 0 },
    }))
  }, [])

  const setPosition = useCallback((sectionId: string, index: number) => {
    setProgress((p) =>
      p.position[sectionId] === index ? p : { ...p, position: { ...p.position, [sectionId]: index } },
    )
  }, [])

  const reset = useCallback(() => setProgress(emptyProgress()), [])

  const value = useMemo<ProgressContextValue>(
    () => ({ progress, markCompleted, setPosition, reset }),
    [progress, markCompleted, setPosition, reset],
  )

  return <ProgressContext.Provider value={value}>{children}</ProgressContext.Provider>
}

export function useProgress(): ProgressContextValue {
  const ctx = useContext(ProgressContext)
  if (!ctx) throw new Error('useProgress must be used inside <ProgressProvider>')
  return ctx
}
