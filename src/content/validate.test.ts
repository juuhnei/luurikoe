import { describe, expect, it } from 'vitest'
import { validateDeck } from './validate'
import type { Deck, Screen, Section } from './types'

function screen(overrides: Partial<Screen> = {}): Screen {
  return { id: 'dia', layout: 'text', advance: 'button', text: { heading: 'Hei' }, ...overrides }
}

function section(id: string, screens: Screen[], overrides: Partial<Section> = {}): Section {
  return { id, title: id, screens, ...overrides }
}

/** A deck whose last slide carries the summary unless one is already present. */
function deckOf(...sections: Section[]): Deck {
  const hasSummary = sections.some((s) =>
    s.screens.some((sc) => (sc.extras ?? []).some((el) => el.type === 'summary')),
  )
  if (!hasSummary) {
    const last = sections[sections.length - 1]?.screens.slice(-1)[0]
    if (last && !last.extras) last.extras = [{ type: 'summary' }]
  }
  return { title: 'Testi', sections }
}

const messages = (deck: Deck, level?: 'error' | 'warning') =>
  validateDeck(deck)
    .filter((p) => !level || p.level === level)
    .map((p) => p.message)

describe('validateDeck', () => {
  it('accepts a minimal valid deck', () => {
    expect(validateDeck(deckOf(section('osio', [screen()])))).toEqual([])
  })

  it('checks sections: id, name, duplicates and emptiness', () => {
    expect(
      messages(
        deckOf(
          section('Iso', [screen({ id: 'a' })], { title: '' }),
          section('tyhja', []),
          section('tyhja', [screen({ id: 'b' })]),
        ),
        'error',
      ),
    ).toEqual([
      expect.stringContaining('Osion id saa sisältää'),
      'Osiolla ei ole nimeä.',
      'Osiossa ei ole yhtään diaa.',
      'Osion id "tyhja" on jo käytössä.',
      'Osion id "tyhja" on käytössä myös osiolla 3.',
    ])
    expect(
      messages(
        deckOf(section('a', [screen()], { kind: 'quiz' as unknown as Section['kind'] })),
        'error',
      ),
    ).toEqual(['Tuntematon osion tyyppi "quiz".'])
    expect(messages({ title: '', sections: [] }, 'error')).toEqual([
      'Esityksellä ei ole nimeä.',
      'Esityksessä ei ole yhtään osiota.',
    ])
  })

  it('rejects bad and duplicate slide ids, also across sections', () => {
    expect(messages(deckOf(section('a', [screen({ id: 'Iso Kirjain' })])), 'error')).toEqual([
      expect.stringContaining('Dian id saa sisältää'),
    ])
    const dup = validateDeck(
      deckOf(section('a', [screen({ id: 'sama' })]), section('b', [screen({ id: 'sama' })])),
    )
    // Reported on both slides so the editor shows it whichever one is being edited.
    expect(dup).toEqual([
      {
        level: 'error',
        sectionIndex: 1,
        screenIndex: 0,
        message: 'Dian id "sama" on jo käytössä osiossa "a".',
      },
      {
        level: 'error',
        sectionIndex: 0,
        screenIndex: 0,
        message: 'Dian id "sama" on käytössä myös osiossa "b".',
      },
    ])
  })

  it('requires an image for image layouts and a leading slash on its path', () => {
    expect(messages(deckOf(section('a', [screen({ layout: 'image-left' })])), 'error')).toEqual([
      'Valittu asettelu tarvitsee kuvan.',
    ])
    expect(
      messages(
        deckOf(section('a', [screen({ layout: 'image-top', image: { src: 'kuva.png', alt: 'x' } })])),
        'error',
      ),
    ).toEqual([expect.stringContaining('alkaa "/"')])
    expect(
      messages(
        deckOf(section('a', [screen({ layout: 'image-top', image: { src: '/images/k.png', alt: '' } })])),
      ),
    ).toEqual([expect.stringContaining('alt')])
  })

  it('checks questions and links inside extras, including nested reveals', () => {
    const problems = messages(
      deckOf(
        section('a', [
          screen({
            id: 'x',
            extras: [
              { type: 'choice-question', id: 'q', prompt: '?', options: ['vain yksi'], correct: [3] },
              { type: 'link', url: 'http://insecure.example', label: 'Linkki' },
            ],
          }),
        ]),
        section('b', [
          screen({
            id: 'y',
            extras: [
              {
                type: 'reveal',
                buttonLabel: 'Näytä',
                content: [{ type: 'text-question', id: 'q', prompt: 'taas?' }],
              },
              { type: 'summary' },
            ],
          }),
        ]),
      ),
      'error',
    )
    expect(problems).toEqual([
      expect.stringContaining('vähintään kaksi vaihtoehtoa'),
      expect.stringContaining('oikea vastaus 3'),
      expect.stringContaining('https://'),
      expect.stringContaining('Kysymyksen id "q" on jo käytössä'),
    ])
  })

  it('warns, but does not block, when the summary is misplaced or missing', () => {
    const misplaced = validateDeck({
      title: 'T',
      sections: [section('a', [screen({ id: 'a1', extras: [{ type: 'summary' }] }), screen({ id: 'a2' })])],
    })
    expect(misplaced).toEqual([
      {
        level: 'warning',
        sectionIndex: 0,
        screenIndex: 0,
        message: 'Yhteenveto kuuluu yleensä osion viimeiselle dialle.',
      },
    ])
    const missing = validateDeck({ title: 'T', sections: [section('a', [screen()])] })
    expect(missing).toEqual([
      { level: 'warning', message: expect.stringContaining('ei ole yhteenvetoa') },
    ])
  })

  it('checks that a summary points at an existing section and names its signatures', () => {
    const deck = deckOf(
      section('osio', [
        screen({ extras: [{ type: 'summary', section: 'puuttuu', signatures: ['Lapsi', ' '] }] }),
      ]),
    )
    expect(messages(deck, 'error')).toEqual([
      'Yhteenvedon osiota "puuttuu" ei ole olemassa.',
      'Yhteenvedon allekirjoituksella pitää olla nimi.',
    ])
    const ok = deckOf(
      section('osio', [screen({ extras: [{ type: 'summary', section: 'osio', signatures: ['Lapsi'] }] })]),
    )
    expect(messages(ok, 'error')).toEqual([])
  })
})
