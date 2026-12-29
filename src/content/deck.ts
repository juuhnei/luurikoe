import type { Deck, DeckIndex, Screen, SectionFile } from './types'
import index from '../../content/deck.json'

/** A slide file has everything except the id, which is its file name. */
export type ScreenFile = Omit<Screen, 'id'>

export interface ContentFiles {
  /** section id → _section.json */
  sections: Map<string, SectionFile>
  /** section id → slide id → slide file */
  screens: Map<string, Map<string, ScreenFile>>
}

const modules = import.meta.glob<unknown>('../../content/sections/*/*.json', {
  eager: true,
  import: 'default',
})

/** Groups the globbed files by section folder; `_section.json` is the section's own file. */
export function groupContentFiles(files: Record<string, unknown>): ContentFiles {
  const out: ContentFiles = { sections: new Map(), screens: new Map() }
  for (const [path, data] of Object.entries(files)) {
    const parts = path.split('/')
    const name = parts[parts.length - 1].replace(/\.json$/, '')
    const sectionId = parts[parts.length - 2]
    if (name === '_section') {
      out.sections.set(sectionId, data as SectionFile)
    } else {
      let screens = out.screens.get(sectionId)
      if (!screens) {
        screens = new Map()
        out.screens.set(sectionId, screens)
      }
      screens.set(name, data as ScreenFile)
    }
  }
  return out
}

export const contentFiles = groupContentFiles(modules)

/** "aika/_section", "aika/intro", … for every file on disk, listed in an index or not. */
export const contentFileIds: string[] = [
  ...[...contentFiles.sections.keys()].map((id) => `${id}/_section`),
  ...[...contentFiles.screens].flatMap(([sectionId, screens]) =>
    [...screens.keys()].map((id) => `${sectionId}/${id}`),
  ),
].sort()

/**
 * Assembles the deck from the indexes and the slide files. A section or slide
 * listed in an index without a file is a hard error; a file missing from the
 * indexes is ignored here and flagged by the content tests.
 */
export function buildDeck(deckIndex: DeckIndex, files: ContentFiles): Deck {
  return {
    title: deckIndex.title,
    ...(deckIndex.intro ? { intro: deckIndex.intro } : {}),
    sections: deckIndex.sections.map((sectionId) => {
      const sectionFile = files.sections.get(sectionId)
      if (!sectionFile) {
        throw new Error(
          `Osio "${sectionId}" on listattu content/deck.json-tiedostossa, mutta content/sections/${sectionId}/_section.json puuttuu.`,
        )
      }
      const screenFiles = files.screens.get(sectionId) ?? new Map<string, ScreenFile>()
      return {
        id: sectionId,
        title: sectionFile.title,
        kind: sectionFile.kind ?? 'study',
        ...(sectionFile.description ? { description: sectionFile.description } : {}),
        ...(sectionFile.icon ? { icon: sectionFile.icon } : {}),
        screens: sectionFile.screens.map((id) => {
          const file = screenFiles.get(id)
          if (!file) {
            throw new Error(
              `Dia "${id}" on listattu tiedostossa content/sections/${sectionId}/_section.json, mutta content/sections/${sectionId}/${id}.json puuttuu.`,
            )
          }
          return { id, ...file }
        }),
      }
    }),
  }
}

/** The Luurikoe presentation content, loaded from content/ at build time. */
export const deck: Deck = buildDeck(index as DeckIndex, contentFiles)
