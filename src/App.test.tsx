// @vitest-environment happy-dom
//
// End-to-end smoke test: mounts the real App and goes through every section
// from the main page the way a user would. It reads the deck itself rather
// than hard-coding slide texts, so editing the content does not break it.
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import App from './App'
import { deck } from './content/deck'
import { allQuestions, allScreens } from './content/utils'
import { flattenElements } from './content/validate'
import { groupSections } from './components/HomeView'

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root | null = null

function mount() {
  container = document.createElement('div')
  document.body.appendChild(container)
  act(() => {
    root = createRoot(container)
    root.render(<App />)
  })
}

function unmount() {
  if (!root) return
  const current = root
  root = null
  act(() => {
    current.unmount()
  })
}

function click(el: Element | null | undefined) {
  expect(el).toBeTruthy()
  act(() => {
    el!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

function typeIntoTextarea(textarea: HTMLTextAreaElement, value: string) {
  const setter = Object.getOwnPropertyDescriptor(
    window.HTMLTextAreaElement.prototype,
    'value',
  )!.set!
  act(() => {
    setter.call(textarea, value)
    textarea.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const onHome = () => container.querySelector('.section-list') !== null
const $$ = (selector: string) => [...container.querySelectorAll<HTMLElement>(selector)]
const sectionCards = () => [...container.querySelectorAll<HTMLButtonElement>('.section-card')]
const cardFor = (sectionId: string) =>
  container.querySelector<HTMLButtonElement>(`.section-card[data-section="${sectionId}"]`)
const primaryNav = () =>
  [...container.querySelectorAll<HTMLButtonElement>('nav.nav button.btn-primary')][0] ?? null

const questionsByPrompt = new Map(
  allQuestions(deck).map(({ question }) => [question.prompt, question] as const),
)

/** Opens reveals and answers every question on the current screen (correctly, when scored). */
function answerCurrentScreen() {
  for (const reveal of [...container.querySelectorAll('button.btn-reveal')]) click(reveal)
  for (const fieldset of [...container.querySelectorAll('fieldset.question')]) {
    if (fieldset.querySelector('.option.selected')) continue
    const prompt = fieldset.querySelector('.question-prompt')?.textContent ?? ''
    const question = questionsByPrompt.get(prompt)
    const indices =
      question?.type === 'choice-question' && question.correct?.length ? question.correct : [0]
    const options = fieldset.querySelectorAll('.option')
    for (const i of indices) click(options[i])
  }
  for (const textarea of [...container.querySelectorAll<HTMLTextAreaElement>('textarea.text-answer')]) {
    if (!textarea.value) typeIntoTextarea(textarea, 'Illalla ennen nukkumaanmenoa.')
  }
}

/** Taps through, or presses Seuraava / Valmis. */
function advance() {
  const tappable = container.querySelector('.screen-card.tappable')
  if (tappable) {
    click(tappable)
    return
  }
  const next = primaryNav()
  expect(next, 'a Seuraava/Valmis button should exist').not.toBeNull()
  expect(next!.disabled, 'the button should unlock once every question is answered').toBe(false)
  click(next)
}

const hasSummary = allScreens(deck).some(({ screen }) =>
  flattenElements(screen.extras ?? []).some((el) => el.type === 'summary'),
)

beforeEach(() => {
  localStorage.clear()
  window.location.hash = ''
  document.body.innerHTML = ''
})

// Unmount so the previous App's hash listener does not react to the next test.
afterEach(() => {
  unmount()
})

describe('Luurikoe end-to-end', () => {
  it('starts the course and resumes an unfinished section from the intro', () => {
    if (!deck.intro) return
    mount()
    click(container.querySelector('.home-intro button'))
    expect(window.location.hash).toBe(`#/${deck.sections[0].id}/0`)
    unmount()

    const section = deck.sections.find((s) => s.screens.length > 1)!
    const destination = `#/${section.id}/1`
    window.location.hash = destination
    mount()
    click(container.querySelector('a.app-title'))
    expect(onHome()).toBe(true)
    click(container.querySelector('.home-intro button'))
    expect(window.location.hash).toBe(destination)
  })

  it('goes through every section from the main page and marks each one done', () => {
    mount()
    expect(onHome()).toBe(true)
    expect(sectionCards()).toHaveLength(deck.sections.length)
    expect(container.querySelectorAll('.section-card.done')).toHaveLength(0)
    if (deck.intro) expect(container.textContent).toContain(deck.intro.split('\n')[0])

    // Study sections under "Opiskelu", then a line and the exam, then a line and the contract.
    const groups = groupSections(deck.sections)
    expect(container.querySelectorAll('.home-group')).toHaveLength(groups.length)
    expect(container.querySelectorAll('.home-divider')).toHaveLength(groups.length - 1)
    const study = groups.find((g) => g.kind === 'study')
    if (study) {
      expect($$('.home-group-heading').map((h) => h.textContent)).toEqual(['Opiskelu'])
      study.sections.forEach((section, i) => {
        expect(cardFor(section.id)!.textContent).toContain(`${i + 1}. ${section.title}`)
      })
    }
    for (const group of groups.filter((g) => g.kind !== 'study')) {
      for (const section of group.sections) {
        expect(cardFor(section.id)!.textContent).not.toMatch(/\d+\. /)
      }
    }

    const visitedScreenIds = new Set<string>()
    let sawSummary = false
    let sawLockedNext = false

    deck.sections.forEach((section, si) => {
      click(cardFor(section.id))
      expect(onHome()).toBe(false)
      expect(container.textContent).toContain(section.title)
      const firstText = section.screens[0].text?.heading ?? section.screens[0].text?.body
      if (firstText) expect(container.textContent).toContain(firstText)

      section.screens.forEach((screen, i) => {
        expect(onHome(), `${section.id}: should still be inside the section at slide ${i + 1}`).toBe(false)
        expect(window.location.hash).toBe(`#/${section.id}/${i}`)

        const summary = container.querySelector('.summary')
        const summaryEl = flattenElements(screen.extras ?? []).find((el) => el.type === 'summary')
        if (summary && summaryEl?.type === 'summary') {
          sawSummary = true
          const listed = allQuestions(deck).filter(
            (q) => !summaryEl.section || q.section.id === summaryEl.section,
          )
          const unanswered = listed.filter((q) => !visitedScreenIds.has(q.screen.id))
          if (summaryEl.signatures?.length) {
            // A form to sign: blank lines instead of "Ei vastausta", one signature line per name.
            expect(summary.textContent).not.toContain('Ei vastausta')
            expect(summary.querySelectorAll('.signature')).toHaveLength(summaryEl.signatures.length)
            expect(summary.textContent).not.toContain('Aloita alusta')
          } else {
            // Everything visited so far has been answered; the rest has not.
            expect((summary.textContent?.match(/Ei vastausta/g) ?? []).length).toBe(unanswered.length)
          }
          expect(summary.querySelectorAll('.summary-item')).toHaveLength(listed.length)
          // Answers are for discussion with an adult, not graded.
          expect(summary.textContent).not.toMatch(/Oikein|Väärin|pistettä/)
          // Every option of every listed choice question is shown, with the picked ones marked.
          const choices = listed.flatMap(({ question }) =>
            question.type === 'choice-question' ? [question] : [],
          )
          const optionCount = choices.reduce((n, q) => n + q.options.length, 0)
          expect(summary.querySelectorAll('.summary-options li')).toHaveLength(optionCount)
          const answeredChoices = listed.filter(
            (q) => q.question.type === 'choice-question' && visitedScreenIds.has(q.screen.id),
          )
          expect(summary.querySelectorAll('.summary-options li.picked').length).toBeGreaterThanOrEqual(
            answeredChoices.length,
          )
        }
        for (const link of container.querySelectorAll<HTMLAnchorElement>('a.btn-link')) {
          expect(link.target).toBe('_blank')
          expect(link.rel).toContain('noopener')
        }
        if (primaryNav()?.disabled) sawLockedNext = true
        if (i === section.screens.length - 1 && primaryNav()) {
          expect(primaryNav()!.textContent).toContain('Valmis')
        }

        answerCurrentScreen()
        visitedScreenIds.add(screen.id)
        advance()
      })

      expect(onHome(), `should return to the main page after section "${section.id}"`).toBe(true)
      expect(container.querySelectorAll('.section-card.done')).toHaveLength(si + 1)
      expect(cardFor(section.id)!.textContent).toContain('Tehty ✓')
    })

    expect(container.textContent).toContain('Kaikki osiot tehty')
    expect(sawSummary).toBe(hasSummary)
    const hasLockingScreen = allScreens(deck).some(
      ({ screen }) => screen.advance === 'auto-after-answer' && (screen.extras ?? []).length > 0,
    )
    expect(sawLockedNext).toBe(hasLockingScreen)
  })

  it('"Etusivu" on the first slide returns to the main page without finishing the section', () => {
    mount()
    click(cardFor(deck.sections[0].id))
    expect(onHome()).toBe(false)
    click([...container.querySelectorAll('nav.nav button')].find((b) => b.textContent?.includes('Etusivu')))
    expect(onHome()).toBe(true)
    expect(container.querySelectorAll('.section-card.done')).toHaveLength(0)
  })

  it('remembers completed sections, the position in a section and answers across a refresh', () => {
    const longSection = deck.sections.findIndex((s) => s.screens.length >= 2)
    expect(longSection, 'the deck should have a section with at least two slides').toBeGreaterThan(-1)

    mount()
    // Finish the first section completely.
    click(cardFor(deck.sections[0].id))
    for (let i = 0; i < deck.sections[0].screens.length; i++) {
      answerCurrentScreen()
      advance()
    }
    expect(container.querySelectorAll('.section-card.done')).toHaveLength(1)

    // Step one slide into a longer section and leave via the browser (remount).
    if (longSection !== 0) {
      click(cardFor(deck.sections[longSection].id))
      answerCurrentScreen()
      advance()
      expect(window.location.hash).toBe(`#/${deck.sections[longSection].id}/1`)
    }
    const chosen = container.querySelector('button.option.selected')?.textContent
    unmount()
    window.location.hash = ''
    mount()

    expect(onHome()).toBe(true)
    expect(cardFor(deck.sections[0].id)!.textContent).toContain('Tehty ✓')
    if (longSection !== 0) {
      expect(cardFor(deck.sections[longSection].id)!.textContent).toContain('Kesken · 2 /')
      click(cardFor(deck.sections[longSection].id))
      expect(window.location.hash).toBe(`#/${deck.sections[longSection].id}/1`)
      if (chosen) expect(container.querySelector('button.option.selected')?.textContent).toBe(chosen)
    }
  })
})
