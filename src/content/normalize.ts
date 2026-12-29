import type { Deck, Screen, Section, SlideText } from './types'

/**
 * The shape written to the content files: a stable key order, no empty
 * strings, and no image on a text-only layout. Applied by the editor right
 * before saving so the JSON files stay tidy and diff well.
 */
export function normalizeScreen(screen: Screen): Screen {
  const out: Screen = {
    id: screen.id.trim(),
    layout: screen.layout,
    advance: screen.advance,
  }
  if (screen.logo) out.logo = true
  const text = normalizeText(screen.text)
  if (text) out.text = text
  if (screen.layout !== 'text' && screen.image?.src.trim()) {
    out.image = { src: screen.image.src.trim(), alt: screen.image.alt?.trim() ?? '' }
  }
  if (screen.extras && screen.extras.length > 0) out.extras = screen.extras
  return out
}

function normalizeText(text: SlideText | undefined): SlideText | undefined {
  if (!text) return undefined
  const heading = text.heading?.trim()
  const body = text.body?.trim()
  if (!heading && !body) return undefined
  const out: SlideText = {}
  if (heading) out.heading = heading
  if (body) out.body = body
  out.size = text.size ?? 'm'
  out.bold = Boolean(text.bold)
  out.align = text.align ?? 'left'
  return out
}

export function normalizeSection(section: Section): Section {
  const description = section.description?.trim()
  const icon = section.icon?.trim()
  return {
    id: section.id.trim(),
    title: section.title.trim(),
    kind: section.kind ?? 'study',
    ...(description ? { description } : {}),
    ...(icon ? { icon } : {}),
    screens: section.screens.map(normalizeScreen),
  }
}

export function normalizeDeck(deck: Deck): Deck {
  const intro = deck.intro?.trim()
  return {
    title: deck.title.trim(),
    ...(intro ? { intro } : {}),
    sections: deck.sections.map(normalizeSection),
  }
}
