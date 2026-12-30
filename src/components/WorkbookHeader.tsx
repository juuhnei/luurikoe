import type { ReactNode } from 'react'
import type { Deck, Section } from '../content/types'
import { useProgress } from '../state/ProgressContext'
import { ProgressBar } from './ProgressBar'

export function HomeHeader({ deck }: { deck: Deck }) {
  const { progress } = useProgress()
  const done = deck.sections.filter((section) => progress.completed[section.id]).length
  const total = deck.sections.length
  return (
    <header className="app-header no-print">
      <h1 className="app-title">{deck.title}</h1>
      <div className="course-progress">
        <progress value={done} max={total || 1} aria-label="Edistyminen" />
        {done === total && total > 0 ? 'Kaikki osiot tehty! 🎉' : `${done} / ${total} osiota tehty`}
      </div>
    </header>
  )
}

interface SlideHeaderProps {
  title: string
  section: Section
  index: number
  onHome: () => void
  children?: ReactNode
}

export function SlideHeader({ title, section, index, onHome, children }: SlideHeaderProps) {
  return (
    <header className="app-header no-print">
      <a
        className="app-title"
        href="#/"
        onClick={(event) => {
          event.preventDefault()
          onHome()
        }}
      >
        {title}
      </a>
      <span className="section-crumb">{section.title}</span>
      <ProgressBar index={index} total={section.screens.length} />
      {children}
    </header>
  )
}
