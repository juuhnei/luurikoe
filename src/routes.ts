import type { Deck } from './content/types'

/** `#/` is the main page; `#/<section-id>/<n>` is slide n of a section. */
export type Route = { kind: 'home' } | { kind: 'section'; sectionId: string; index: number }

export function parseRoute(hash: string, deck: Deck): Route {
  const m = hash.match(/^#\/([a-z0-9-]+)(?:\/(\d+))?$/)
  if (!m) return { kind: 'home' }
  const section = deck.sections.find((s) => s.id === m[1])
  if (!section || section.screens.length === 0) return { kind: 'home' }
  const requested = Number.parseInt(m[2] ?? '0', 10)
  const index = Math.min(Math.max(requested, 0), section.screens.length - 1)
  return { kind: 'section', sectionId: section.id, index }
}

export function routeHash(route: Route): string {
  return route.kind === 'home' ? '#/' : `#/${route.sectionId}/${route.index}`
}
