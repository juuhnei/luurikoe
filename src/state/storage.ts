import type { AnswersState } from './answersReducer'

const ANSWERS_KEY = 'luurikoe-answers-v1'
const PROGRESS_KEY = 'luurikoe-progress-v1'
const LEGACY_SCREEN_KEY = 'luurikoe-screen-v1'

/** Which sections are done (ISO timestamp) and where the user last was in each. */
export interface Progress {
  completed: Record<string, string>
  position: Record<string, number>
}

export function emptyProgress(): Progress {
  return { completed: {}, position: {} }
}

export function loadAnswers(): AnswersState {
  try {
    const raw = localStorage.getItem(ANSWERS_KEY)
    return raw ? (JSON.parse(raw) as AnswersState) : {}
  } catch {
    return {}
  }
}

export function saveAnswers(state: AnswersState): void {
  try {
    localStorage.setItem(ANSWERS_KEY, JSON.stringify(state))
  } catch {
    // Storage unavailable (private mode, quota) — the session still works in memory.
  }
}

export function loadProgress(): Progress {
  try {
    const raw = localStorage.getItem(PROGRESS_KEY)
    if (!raw) return emptyProgress()
    const parsed = JSON.parse(raw) as Partial<Progress>
    return {
      completed:
        parsed.completed && typeof parsed.completed === 'object' ? parsed.completed : {},
      position: parsed.position && typeof parsed.position === 'object' ? parsed.position : {},
    }
  } catch {
    return emptyProgress()
  }
}

export function saveProgress(progress: Progress): void {
  try {
    localStorage.setItem(PROGRESS_KEY, JSON.stringify(progress))
  } catch {
    // Storage unavailable — ignore.
  }
}

export function clearStored(): void {
  try {
    localStorage.removeItem(ANSWERS_KEY)
    localStorage.removeItem(PROGRESS_KEY)
    localStorage.removeItem(LEGACY_SCREEN_KEY)
  } catch {
    // Storage unavailable — ignore.
  }
}
