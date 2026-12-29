import type { CSSProperties } from 'react'
import type { Deck, Section, SectionKind } from '../content/types'
import { useProgress } from '../state/ProgressContext'
import { Body } from './TextBlock'

interface Group {
  kind: SectionKind
  heading?: string
  sections: Section[]
}

/** Study sections under a heading, then the exam, then the contract — each after a line. */
export function groupSections(sections: Section[]): Group[] {
  const groups: Group[] = [
    { kind: 'study', heading: 'Opiskelu', sections: [] },
    { kind: 'exam', sections: [] },
    { kind: 'contract', sections: [] },
  ]
  for (const section of sections) {
    const kind = section.kind ?? 'study'
    groups.find((g) => g.kind === kind)!.sections.push(section)
  }
  return groups.filter((g) => g.sections.length > 0)
}

const illustrations: Record<string, string> = {
  '⏰': 'clock', '🧠': 'brain', '🌧️': 'cloud', '💪': 'rocket', '📝': 'exam', '🤝': 'contract',
}

function Arrow() {
  return (
    <svg aria-hidden="true" width="22" height="22" viewBox="0 0 24 24" fill="none"
      stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M4 12h16m-7-7 7 7-7 7" />
    </svg>
  )
}

/** The main page: intro text and one card per section with its completion status. */
export function HomeView({ deck, onOpen }: { deck: Deck; onOpen: (sectionId: string) => void }) {
  const { progress } = useProgress()
  const available = deck.sections.filter((section) => section.screens.length > 0)
  const unfinished = available.filter((section) => !progress.completed[section.id])
  const resume = unfinished.find((section) => progress.position[section.id] > 0)
  const next = resume ?? unfinished[0] ?? available[0]
  const groups = groupSections(deck.sections)

  return (
    <div className="home">
      {deck.intro && (
        <section className="home-intro">
          <img className="home-intro-image" src="/images/hello-phone.svg" alt="" />
          <div className="home-intro-text text-block">
            <h2>Luuri haltuun!</h2>
            <Body body={deck.intro} />
            {next && (
              <button className="btn btn-primary" onClick={() => onOpen(next.id)}>
                {resume ? 'Jatka' : !unfinished.length ? 'Kertaa' : available.length === unfinished.length ? 'Aloita opiskelu' : 'Seuraava osio'}
                <Arrow />
              </button>
            )}
          </div>
        </section>
      )}
      {groups.map((group, gi) => (
        <section key={group.kind} className={`home-group home-group-${group.kind}`}>
          {gi > 0 && <hr className="home-divider" />}
          {group.heading && <h2 className="home-group-heading">{group.heading}</h2>}
          <ol className={`section-list${group.sections.length === 1 ? ' single' : ''}`}>
            {group.sections.map((section, i) => {
              const done = Boolean(progress.completed[section.id])
              const position = progress.position[section.id] ?? 0
              const started = !done && position > 0
              const read = done ? 100 : started ? 100 * (position + 1) / section.screens.length : 0
              const status = done
                ? 'Tehty ✓'
                : started
                  ? `Kesken · ${position + 1} / ${section.screens.length}`
                  : `${section.screens.length} diaa`
              const number = group.kind === 'study' ? `${i + 1}. ` : ''
              return (
                <li key={section.id}>
                  <button
                    type="button"
                    className={`section-card${done ? ' done' : ''}`}
                    data-section={section.id}
                    onClick={() => onOpen(section.id)}
                    disabled={section.screens.length === 0}
                  >
                    <span
                      className="section-icon"
                      aria-hidden="true"
                      style={{ '--read': `${read}%` } as CSSProperties}
                    >
                      {section.icon && illustrations[section.icon] ? (
                        <svg viewBox="0 0 110 96" fill="none" stroke="currentColor"
                          strokeWidth="3.3" strokeLinecap="round" strokeLinejoin="round">
                          <use href={`/images/lessons.svg#${illustrations[section.icon]}`} />
                        </svg>
                      ) : section.icon ?? '📘'}
                    </span>
                    <span className="section-body">
                      <span className="section-title">
                        {number}
                        {section.title}
                      </span>
                      {section.description && (
                        <span className="section-desc">{section.description}</span>
                      )}
                    </span>
                    <span
                      className={`section-status${done ? ' done' : started ? ' started' : ''}`}
                    >
                      {!done && (
                        <svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24"
                          fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round">
                          <rect x="7" y="3" width="14" height="14" rx="3" />
                          <path d="M3 8v10a3 3 0 0 0 3 3h10" />
                        </svg>
                      )}
                      {status}
                    </span>
                    <span className="card-arrow"><Arrow /></span>
                  </button>
                </li>
              )
            })}
          </ol>
        </section>
      ))}
      <details className="home-privacy">
        <summary>Tietosuoja</summary>
        <p>
          Luurikoe ei käytä evästeitä, seurantaa eikä mainoksia. Vastauksesi ja edistymisesi
          tallentuvat vain tämän laitteen selaimeen, eikä niitä lähetetä kenellekään.
        </p>
        <p>
          Tiedot saa pois yhteenvetosivun Aloita alusta ‑painikkeella tai tyhjentämällä selaimen
          sivustotiedot. Sivuston palvelin käsittelee kävijän IP-osoitetta teknisissä lokeissa,
          kuten kaikki verkkosivut.
        </p>
      </details>
    </div>
  )
}
