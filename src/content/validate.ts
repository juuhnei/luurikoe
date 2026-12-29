import { ADVANCE_MODES, SECTION_KINDS, SLIDE_LAYOUTS, isQuestion } from './types'
import type { Deck, DeckElement } from './types'

/** Section and slide ids double as folder/file names, so keep them simple and URL-safe. */
export const SCREEN_ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/

export interface Problem {
  /** Errors block saving in the editor; warnings are shown but allowed. */
  level: 'error' | 'warning'
  /** Where the problem is; both undefined = the deck itself. */
  sectionIndex?: number
  screenIndex?: number
  message: string
}

/** Every element in a list, including those nested inside reveals. */
export function flattenElements(elements: DeckElement[]): DeckElement[] {
  return elements.flatMap((el) =>
    el.type === 'reveal' ? [el, ...flattenElements(el.content)] : [el],
  )
}

type Where = Pick<Problem, 'sectionIndex' | 'screenIndex'>

/**
 * Checks the content rules the app relies on. Shared by the tests (which
 * require no errors) and the editor (which blocks saving on errors).
 */
export function validateDeck(deck: Deck): Problem[] {
  const problems: Problem[] = []
  const error = (message: string, where: Where = {}) =>
    problems.push({ level: 'error', message, ...where })
  const warning = (message: string, where: Where = {}) =>
    problems.push({ level: 'warning', message, ...where })

  if (!deck.title.trim()) error('Esityksellä ei ole nimeä.')
  if (deck.sections.length === 0) error('Esityksessä ei ole yhtään osiota.')

  const sectionOwners = new Map<string, Where>()
  const screenOwners = new Map<string, { sectionId: string; where: Where }>()
  const questionOwners = new Map<string, string>()
  let summaries = 0

  deck.sections.forEach((section, sectionIndex) => {
    const at: Where = { sectionIndex }
    if (!SCREEN_ID_PATTERN.test(section.id)) {
      error('Osion id saa sisältää vain pieniä kirjaimia a–z, numeroita ja väliviivoja.', at)
    }
    const sectionOwner = sectionOwners.get(section.id)
    if (sectionOwner) {
      error(`Osion id "${section.id}" on jo käytössä.`, at)
      error(`Osion id "${section.id}" on käytössä myös osiolla ${sectionIndex + 1}.`, sectionOwner)
    } else {
      sectionOwners.set(section.id, at)
    }
    if (!section.title.trim()) error('Osiolla ei ole nimeä.', at)
    if (section.kind !== undefined && !SECTION_KINDS.includes(section.kind)) {
      error(`Tuntematon osion tyyppi "${String(section.kind)}".`, at)
    }
    if (section.screens.length === 0) error('Osiossa ei ole yhtään diaa.', at)

    section.screens.forEach((screen, screenIndex) => {
      const here: Where = { sectionIndex, screenIndex }
      if (!SCREEN_ID_PATTERN.test(screen.id)) {
        error('Dian id saa sisältää vain pieniä kirjaimia a–z, numeroita ja väliviivoja.', here)
      }
      const owner = screenOwners.get(screen.id)
      if (owner) {
        error(`Dian id "${screen.id}" on jo käytössä osiossa "${owner.sectionId}".`, here)
        error(`Dian id "${screen.id}" on käytössä myös osiossa "${section.id}".`, owner.where)
      } else {
        screenOwners.set(screen.id, { sectionId: section.id, where: here })
      }

      if (!SLIDE_LAYOUTS.includes(screen.layout)) {
        error(`Tuntematon asettelu "${String(screen.layout)}".`, here)
      }
      if (!ADVANCE_MODES.includes(screen.advance)) {
        error(`Tuntematon siirtymistapa "${String(screen.advance)}".`, here)
      }
      if (screen.layout !== 'text' && !screen.image?.src) {
        error('Valittu asettelu tarvitsee kuvan.', here)
      }
      if (screen.image?.src && !screen.image.src.startsWith('/')) {
        error('Kuvan polun pitää alkaa "/" (esim. /images/kuva.png).', here)
      }
      if (screen.layout !== 'text' && screen.image?.src && !screen.image.alt?.trim()) {
        warning('Kuvalla ei ole vaihtoehtoista tekstiä (alt).', here)
      }

      for (const el of flattenElements(screen.extras ?? [])) {
        if (isQuestion(el)) {
          const questionOwner = questionOwners.get(el.id)
          if (questionOwner) {
            error(`Kysymyksen id "${el.id}" on jo käytössä dialla "${questionOwner}".`, here)
          }
          questionOwners.set(el.id, screen.id)
        }
        switch (el.type) {
          case 'choice-question':
            if (el.options.length < 2) {
              error(`Monivalinnassa "${el.id}" pitää olla vähintään kaksi vaihtoehtoa.`, here)
            }
            if (el.correct) {
              if (el.correct.length === 0) {
                error(`Monivalinnan "${el.id}" correct-lista on tyhjä.`, here)
              }
              for (const i of el.correct) {
                if (!Number.isInteger(i) || i < 0 || i >= el.options.length) {
                  error(
                    `Monivalinnan "${el.id}" oikea vastaus ${i} ei vastaa mitään vaihtoehtoa.`,
                    here,
                  )
                }
              }
            }
            break
          case 'link':
            if (!/^https:\/\//.test(el.url)) {
              error(`Linkin "${el.label}" pitää alkaa https://.`, here)
            }
            break
          case 'image':
            if (!el.src.startsWith('/')) error('Kuvan polun pitää alkaa "/".', here)
            break
          case 'summary':
            summaries++
            if (screenIndex !== section.screens.length - 1) {
              warning('Yhteenveto kuuluu yleensä osion viimeiselle dialle.', here)
            }
            if (el.section !== undefined && !deck.sections.some((s) => s.id === el.section)) {
              error(`Yhteenvedon osiota "${el.section}" ei ole olemassa.`, here)
            }
            if (el.signatures?.some((name) => !name.trim())) {
              error('Yhteenvedon allekirjoituksella pitää olla nimi.', here)
            }
            break
        }
      }
    })
  })

  if (deck.sections.length > 0 && summaries === 0) {
    warning('Missään osiossa ei ole yhteenvetoa vastauksista (summary-elementtiä).')
  }

  return problems
}
