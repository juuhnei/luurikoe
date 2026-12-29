import { useCallback, useEffect, useRef, useState } from 'react'
import { deck } from './content/deck'
import { AnswersProvider } from './state/AnswersContext'
import { ProgressProvider, useProgress } from './state/ProgressContext'
import { parseRoute, routeHash } from './routes'
import type { Route } from './routes'
import { HomeView } from './components/HomeView'
import { ProgressBar } from './components/ProgressBar'
import { ScreenView } from './components/ScreenView'

export default function App() {
  return (
    <AnswersProvider>
      <ProgressProvider>
        <Presentation />
      </ProgressProvider>
    </AnswersProvider>
  )
}

function EditorLink() {
  if (!import.meta.env.DEV) return null
  return (
    <a className="editor-link" href="/editor.html" title="Avaa diaeditori (vain kehityspalvelimella)">
      Muokkaa
    </a>
  )
}

function Presentation() {
  // The URL hash is the navigation source of truth so browser back/forward
  // works: "#/" is the main page, "#/<section>/<n>" a slide in a section.
  const [route, setRoute] = useState<Route>(() => parseRoute(window.location.hash, deck))
  const { progress, markCompleted, setPosition } = useProgress()

  // The hash the app itself last wrote; hashchange events echoing it are ignored.
  const currentHash = useRef(routeHash(route))

  useEffect(() => {
    const onHashChange = () => {
      if (window.location.hash === currentHash.current) return
      setRoute(parseRoute(window.location.hash, deck))
    }
    window.addEventListener('hashchange', onHashChange)
    return () => window.removeEventListener('hashchange', onHashChange)
  }, [])

  useEffect(() => {
    const target = routeHash(route)
    currentHash.current = target
    if (window.location.hash !== target) window.location.hash = target
    if (route.kind === 'section') setPosition(route.sectionId, route.index)
  }, [route, setPosition])

  // The header scrolls with the slide, so start each new slide at the top.
  useEffect(() => {
    if (route.kind === 'section') window.scrollTo(0, 0)
  }, [route])

  const goHome = useCallback(() => setRoute({ kind: 'home' }), [])

  const openSection = useCallback(
    (sectionId: string) => {
      const section = deck.sections.find((s) => s.id === sectionId)
      if (!section || section.screens.length === 0) return
      // Resume an unfinished section where the user left it; restart a finished one.
      const resume = progress.completed[sectionId] ? 0 : (progress.position[sectionId] ?? 0)
      setRoute({ kind: 'section', sectionId, index: Math.min(resume, section.screens.length - 1) })
    },
    [progress],
  )

  if (route.kind === 'home') {
    const done = deck.sections.filter((section) => progress.completed[section.id]).length
    const total = deck.sections.length
    return (
      <div className="app workbook">
        <header className="app-header no-print">
          <h1 className="app-title">{deck.title}</h1>
          <div className="course-progress">
            <progress value={done} max={total || 1} aria-label="Edistyminen" />
            {done === total && total > 0 ? 'Kaikki osiot tehty! 🎉' : `${done} / ${total} osiota tehty`}
          </div>
        </header>
        <main>
          <HomeView deck={deck} onOpen={openSection} />
        </main>
        <EditorLink />
      </div>
    )
  }

  const section = deck.sections.find((s) => s.id === route.sectionId)!
  const total = section.screens.length
  const screen = section.screens[route.index]
  const isFirst = route.index === 0
  const isLast = route.index === total - 1

  const goNext = () => {
    if (isLast) {
      markCompleted(section.id)
      goHome()
    } else {
      setRoute({ kind: 'section', sectionId: section.id, index: route.index + 1 })
    }
  }
  const goPrev = () => {
    if (isFirst) goHome()
    else setRoute({ kind: 'section', sectionId: section.id, index: route.index - 1 })
  }

  return (
    <div className="app">
      <header className="app-header no-print">
        <a
          className="app-title"
          href="#/"
          onClick={(e) => {
            e.preventDefault()
            goHome()
          }}
        >
          {deck.title}
        </a>
        <span className="section-crumb">
          {section.title}
        </span>
        <ProgressBar index={route.index} total={total} />
        <EditorLink />
      </header>
      <main>
        <ScreenView
          key={`${section.id}/${route.index}`}
          screen={screen}
          isFirst={isFirst}
          isLast={isLast}
          contract={section.kind === 'contract'}
          onNext={goNext}
          onPrev={goPrev}
        />
      </main>
    </div>
  )
}
