// @vitest-environment happy-dom
//
// Mounts the real editor against the real content, edits it and saves
// through a mocked dev-server API.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { act } from 'react'
import { createRoot } from 'react-dom/client'
import type { Root } from 'react-dom/client'
import { deck } from '../content/deck'
import type { Deck } from '../content/types'
import { Editor, slugify, uniqueId } from './Editor'

declare global {
  // eslint-disable-next-line no-var
  var IS_REACT_ACT_ENVIRONMENT: boolean
}
globalThis.IS_REACT_ACT_ENVIRONMENT = true

let container: HTMLDivElement
let root: Root
let savedDecks: Deck[]

const totalSlides = deck.sections.reduce((n, s) => n + s.screens.length, 0)
const allSlideIds = deck.sections.flatMap((s) => s.screens.map((sc) => sc.id))

function jsonResponse(data: unknown, status = 200) {
  return { ok: status < 400, status, text: async () => JSON.stringify(data) }
}

async function flush() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
  })
}

function mountEditor() {
  container = document.createElement('div')
  document.body.appendChild(container)
  act(() => {
    root = createRoot(container)
    root.render(<Editor />)
  })
}

beforeEach(async () => {
  savedDecks = []
  sessionStorage.clear()
  localStorage.clear()
  window.location.hash = ''
  document.body.innerHTML = ''
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      if (url.endsWith('/images') && method === 'GET') return jsonResponse(['/images/luuri.svg'])
      if (url.endsWith('/deck') && method === 'GET') return jsonResponse(deck)
      if (url.endsWith('/deck') && method === 'PUT') {
        const body = JSON.parse(String(init?.body)) as Deck
        savedDecks.push(body)
        return jsonResponse({ written: ['deck.json'], deleted: [] })
      }
      return jsonResponse({ error: 'not found' }, 404)
    }),
  )
  mountEditor()
  await flush() // let the image list request settle
})

afterEach(() => {
  act(() => root.unmount())
  vi.unstubAllGlobals()
})

function click(el: Element | null | undefined) {
  expect(el).toBeTruthy()
  act(() => {
    el!.dispatchEvent(new MouseEvent('click', { bubbles: true, cancelable: true }))
  })
}

function setValue(el: HTMLInputElement | HTMLTextAreaElement | null, value: string) {
  expect(el).not.toBeNull()
  const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement : HTMLInputElement
  const setter = Object.getOwnPropertyDescriptor(proto.prototype, 'value')!.set!
  act(() => {
    setter.call(el!, value)
    el!.dispatchEvent(new Event('input', { bubbles: true }))
  })
}

const $ = <T extends Element = HTMLElement>(selector: string) => container.querySelector<T>(selector)
const buttonWithText = (text: string) =>
  [...container.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent?.trim() === text)
const saveButton = () =>
  [...container.querySelectorAll<HTMLButtonElement>('button.btn-primary')].find((b) =>
    b.textContent?.startsWith('Tallenna'),
  )!

describe('Editor', () => {
  it('shows the main page first, then every section and slide from disk', () => {
    expect($('.tree-home.active')).not.toBeNull()
    expect($('.editor-preview .section-list')).not.toBeNull()
    expect($<HTMLInputElement>('#f-title')!.value).toBe(deck.title)
    expect(container.querySelectorAll('.section-item')).toHaveLength(deck.sections.length)
    expect(container.querySelectorAll('.slide-item')).toHaveLength(totalSlides)
    expect(saveButton().disabled).toBe(true)
  })

  it('keeps the presentation header and navigation in the phone preview', () => {
    click(buttonWithText('Puhelin'))
    const frame = $('.editor-preview-frame.phone')!
    expect(frame.querySelector('.workbook .app-title')?.textContent).toBe(deck.title)
    expect(frame.querySelector('progress')?.max).toBe(deck.sections.length)
    click(frame.querySelector('.section-card'))
    expect(frame.querySelector('.section-crumb')?.textContent).toBe(deck.sections[0].title)
    expect(frame.querySelectorAll('.progress-seg')).toHaveLength(deck.sections[0].screens.length)
    click(frame.querySelector('a.app-title'))
    expect(frame.querySelector('.workbook .home')).not.toBeNull()
  })

  it('previews slide edits live and saves the whole deck as sections', async () => {
    click(container.querySelectorAll('.slide-item')[0])
    const original = deck.sections[0].screens[0]
    expect(window.location.hash).toBe('#/0/0')
    expect($('.editor-preview .screen-card')).not.toBeNull()

    setValue($<HTMLInputElement>('#f-heading'), 'Uusi otsikko')
    expect($('.editor-preview h2')!.textContent).toBe('Uusi otsikko')
    expect($('.editor-status')!.textContent).toContain('Tallentamattomia')
    expect(saveButton().disabled).toBe(false)

    click(saveButton())
    await flush()

    expect(savedDecks).toHaveLength(1)
    const saved = savedDecks[0]
    expect(saved.title).toBe(deck.title)
    expect(saved.sections.map((s) => s.id)).toEqual(deck.sections.map((s) => s.id))
    expect(saved.sections[0].screens[0].id).toBe(original.id)
    expect(saved.sections[0].screens[0].text?.heading).toBe('Uusi otsikko')
    expect(saved.sections[0].screens[0].extras).toEqual(original.extras)
    expect($('.editor-status')!.textContent).toContain('Tallennettu')
    expect(saveButton().disabled).toBe(true)
    expect(sessionStorage.getItem('luurikoe-editor-draft-v2')).toBeNull()
  })

  it('blocks saving while the content has errors and explains why', () => {
    click(container.querySelectorAll('.slide-item')[0])
    const otherId = allSlideIds.find((id) => id !== deck.sections[0].screens[0].id)!
    setValue($<HTMLInputElement>('#f-id'), otherId)

    expect($('.editor-panel .problem.error')!.textContent).toMatch(/käytössä myös osiossa/)
    expect(saveButton().disabled).toBe(true)
    expect($('.editor-status')!.textContent).toContain('estää tallennuksen')
    expect(container.querySelectorAll('.section-item')[0].textContent).toContain('⚠️')

    click([...container.querySelectorAll('.layout-option')][2])
    expect($('.editor-panel')!.textContent).toContain('tarvitsee kuvan')
    expect($('.editor-preview .slide-image-placeholder')).not.toBeNull()
  })

  it('"Lataa levyltä" says so when the disk already matched the editor', async () => {
    // A stale draft that only differs in whitespace, not content, must not look like a change.
    act(() => root.unmount())
    sessionStorage.setItem(
      'luurikoe-editor-draft-v2',
      JSON.stringify({
        ...deck,
        title: ` ${deck.title} `,
        sections: deck.sections.map((s) => ({ ...s, title: `${s.title}  ` })),
      }),
    )
    mountEditor()
    await flush()
    expect(saveButton().disabled).toBe(true)
    expect($('.editor-status')!.textContent).toContain('Kaikki tallennettu')

    click(buttonWithText('Lataa levyltä'))
    await flush()
    expect($('.editor-banner.ok')!.textContent).toContain('mikään ei muuttunut')
  })

  it('"Lataa levyltä" discards the draft and reads the files back from the dev server', async () => {
    click(container.querySelectorAll('.slide-item')[0])
    setValue($<HTMLInputElement>('#f-heading'), 'Hylättävä muutos')
    expect(saveButton().disabled).toBe(false)

    const originalConfirm = window.confirm
    const confirmCalls: string[] = []
    window.confirm = (message?: string) => {
      confirmCalls.push(message ?? '')
      return true
    }
    try {
      click(buttonWithText('Lataa levyltä'))
      await flush()
    } finally {
      window.confirm = originalConfirm
    }

    expect(confirmCalls).toHaveLength(1)
    expect(fetch).toHaveBeenCalledWith(
      expect.stringMatching(/\/deck$/),
      expect.objectContaining({ cache: 'no-store' }),
    )
    expect($<HTMLInputElement>('#f-heading')!.value).toBe(deck.sections[0].screens[0].text?.heading ?? '')
    expect($('.editor-status')!.textContent).toContain('Ladattu levyltä')
    expect($('.editor-banner.ok')!.textContent).toContain('Tallentamattomat muutokset hylättiin')
    expect(saveButton().disabled).toBe(true)
    expect(savedDecks).toHaveLength(0)
  })

  it('adds slides to a section and new sections, and keeps the draft across a reload', async () => {
    // "+ Uusi dia" under the first section appends a slide there and selects it.
    click([...container.querySelectorAll('.slide-add')][0])
    const n0 = deck.sections[0].screens.length
    expect(container.querySelectorAll('.slide-item')).toHaveLength(totalSlides + 1)
    expect(window.location.hash).toBe(`#/0/${n0}`)
    expect($<HTMLInputElement>('#f-id')!.value).toBe(uniqueId('uusi-dia', new Set(allSlideIds)))

    // "+ Uusi osio" adds a section with one slide after the current one.
    click(buttonWithText('+ Uusi osio'))
    expect(container.querySelectorAll('.section-item')).toHaveLength(deck.sections.length + 1)
    expect(window.location.hash).toBe('#/1')
    expect($<HTMLInputElement>('#f-section-title')!.value).toBe('Uusi osio')
    expect(container.querySelectorAll('.editor-preview .section-card')).toHaveLength(
      deck.sections.length + 1,
    )

    const draft = JSON.parse(sessionStorage.getItem('luurikoe-editor-draft-v2')!) as Deck
    expect(draft.sections[1].id).toBe('uusi-osio')
    expect(draft.sections[1].screens).toHaveLength(1)

    act(() => root.unmount())
    mountEditor()
    await flush()
    expect(container.querySelectorAll('.section-item')).toHaveLength(deck.sections.length + 1)
    expect(container.querySelectorAll('.slide-item')).toHaveLength(totalSlides + 2)
    expect($('.editor-status')!.textContent).toContain('Tallentamattomia')
  })

  it('changes a section\'s type, which regroups it on the main page preview', () => {
    click(container.querySelectorAll('.section-item')[0])
    expect(window.location.hash).toBe('#/0')
    const group = $('.editor-panel [aria-label="Tyyppi etusivulla"]')!
    const koe = [...group.querySelectorAll('button')].find((b) => b.textContent === 'Koe')
    click(koe)
    const draft = JSON.parse(sessionStorage.getItem('luurikoe-editor-draft-v2')!) as Deck
    expect(draft.sections[0].kind).toBe('exam')
    expect(container.querySelectorAll('.section-item')[0].textContent).toContain('Koe')
    // The preview's main page now lists that section in the exam group.
    const examGroup = $('.editor-preview .home-group-exam')!
    expect(examGroup.querySelector(`[data-section="${deck.sections[0].id}"]`)).not.toBeNull()
  })

  it('moves a slide to another section', () => {
    expect(deck.sections.length).toBeGreaterThan(1)
    click(container.querySelectorAll('.slide-item')[0])
    const movedId = deck.sections[0].screens[0].id
    const select = $<HTMLSelectElement>('#f-move-section')!
    act(() => {
      select.value = '1'
      select.dispatchEvent(new Event('change', { bubbles: true }))
    })
    const draft = JSON.parse(sessionStorage.getItem('luurikoe-editor-draft-v2')!) as Deck
    expect(draft.sections[0].screens.map((s) => s.id)).not.toContain(movedId)
    expect(draft.sections[1].screens.slice(-1)[0].id).toBe(movedId)
    expect(window.location.hash).toBe(`#/1/${deck.sections[1].screens.length}`)
  })
})

describe('Editor start-up checks', () => {
  async function remountWithFetch(mock: (url: string, init?: RequestInit) => Promise<unknown>) {
    act(() => root.unmount())
    sessionStorage.clear()
    vi.stubGlobal('fetch', vi.fn(mock))
    mountEditor()
    await flush()
  }

  it('takes the content as the dev server reads it when the bundled copy is behind', async () => {
    const onDisk: Deck = { ...deck, title: 'Levyllä uudempi nimi' }
    await remountWithFetch(async (url) => {
      if (url.endsWith('/images')) return jsonResponse([])
      if (url.endsWith('/deck')) return jsonResponse(onDisk)
      return jsonResponse({ error: 'not found' }, 404)
    })
    expect($<HTMLInputElement>('#f-title')!.value).toBe('Levyllä uudempi nimi')
    expect($('.editor-status')!.textContent).toContain('Kaikki tallennettu')
    expect($('.editor-banner')).toBeNull()
  })

  it('warns visibly when the dev server API is not there', async () => {
    await remountWithFetch(async () => {
      throw new TypeError('Failed to fetch')
    })
    expect($('.editor-banner.warning')!.textContent).toContain('ei vastaa')
    expect($<HTMLInputElement>('#f-title')!.value).toBe(deck.title)
  })

  it('shows API errors in a banner that can be dismissed', async () => {
    await remountWithFetch(async (url) => {
      if (url.endsWith('/images')) return jsonResponse([])
      return jsonResponse({ error: 'content/deck.json: Unexpected token' }, 500)
    })
    expect($('.editor-banner.error')!.textContent).toContain('content/deck.json')
    click($('.editor-banner.error button'))
    expect($('.editor-banner.error')).toBeNull()
  })
})

describe('helpers', () => {
  it('slugifies ids and keeps them unique', () => {
    expect(slugify('Mitä voin tehdä?')).toBe('mita-voin-tehda-')
    expect(slugify('  Aivot & uni ')).toBe('aivot-uni-')
    expect(uniqueId('dia', new Set(['dia', 'dia-2']))).toBe('dia-3')
  })
})
