import { existsSync } from 'node:fs'
import path from 'node:path'
import { describe, expect, it } from 'vitest'
import { contentFileIds, deck } from './deck'
import { allScreens } from './utils'
import { flattenElements, validateDeck } from './validate'

describe('deck content (content/**/*.json)', () => {
  it('has no content errors (warnings are printed, not failed)', () => {
    const problems = validateDeck(deck)
    for (const p of problems.filter((p) => p.level === 'warning')) {
      const section = p.sectionIndex === undefined ? undefined : deck.sections[p.sectionIndex]
      const screen =
        section && p.screenIndex !== undefined ? section.screens[p.screenIndex] : undefined
      const where = section ? ` (${section.id}${screen ? `/${screen.id}` : ''})` : ''
      console.warn(`content warning${where}: ${p.message}`)
    }
    expect(problems.filter((p) => p.level === 'error')).toEqual([])
  })

  it('lists every file under content/sections/ in deck.json or a _section.json', () => {
    const listed = deck.sections
      .flatMap((s) => [`${s.id}/_section`, ...s.screens.map((sc) => `${s.id}/${sc.id}`)])
      .sort()
    expect(listed).toEqual(contentFileIds)
  })

  it('only references images that exist under public/', () => {
    const sources = allScreens(deck).flatMap(({ screen }) => [
      screen.image?.src,
      ...flattenElements(screen.extras ?? []).map((el) => (el.type === 'image' ? el.src : undefined)),
    ])
    for (const src of sources) {
      if (!src) continue
      expect(existsSync(path.join('public', src)), `${src} is missing from public/`).toBe(true)
    }
  })
})
