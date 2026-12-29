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

/** The main page: intro text and one card per section with its completion status. */
export function HomeView({ deck, onOpen }: { deck: Deck; onOpen: (sectionId: string) => void }) {
  const { progress } = useProgress()
  const doneCount = deck.sections.filter((s) => progress.completed[s.id]).length
  const allDone = deck.sections.length > 0 && doneCount === deck.sections.length
  const groups = groupSections(deck.sections)

  return (
    <div className="home">
      {deck.intro && (
        <section className="screen-card home-intro">
          <img className="home-intro-image" src="/images/luuri.svg" alt="" />
          <div className="home-intro-text text-block">
            <Body body={deck.intro} />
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
                    <span className="section-icon" aria-hidden="true">
                      {section.icon ?? '📘'}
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
                      {status}
                    </span>
                  </button>
                </li>
              )
            })}
          </ol>
        </section>
      ))}
      <p className={`home-progress${allDone ? ' all-done' : ''}`}>
        {allDone ? 'Kaikki osiot tehty! 🎉' : `${doneCount} / ${deck.sections.length} osiota tehty`}
      </p>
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
