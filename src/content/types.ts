/**
 * Content schema for the Luurikoe presentation.
 *
 * Content lives as JSON under `content/`:
 *   content/deck.json                          title, intro text and the section order
 *   content/sections/<section>/_section.json   section title, icon, description, slide order
 *   content/sections/<section>/<slide>.json    one slide each (the file name is the slide id)
 * Edit the files by hand or with the slide editor (`npm run editor`).
 */

export interface Deck {
  title: string
  /** Shown on the main page above the section list; formatted like slide body text. */
  intro?: string
  sections: Section[]
}

/** Shape of content/deck.json. */
export interface DeckIndex {
  title: string
  intro?: string
  /** Section ids in order; each has a folder under content/sections/. */
  sections: string[]
}

/**
 * How a section is grouped on the main page: study sections are listed
 * first under "Opiskelu", then the exam, then the contract example, each
 * separated by a line. Defaults to 'study'.
 */
export type SectionKind = 'study' | 'exam' | 'contract'
export const SECTION_KINDS: readonly SectionKind[] = ['study', 'exam', 'contract']

/**
 * A section is a run of slides opened from the main page. Finishing its last
 * slide marks the section done and returns the user to the main page.
 */
export interface Section {
  /** Unique, URL-safe (a-z, 0-9, -); also the folder name under content/sections/. */
  id: string
  title: string
  kind?: SectionKind
  description?: string
  /** An emoji shown on the section card. */
  icon?: string
  screens: Screen[]
}

/** Shape of content/sections/<id>/_section.json. */
export interface SectionFile {
  title: string
  kind?: SectionKind
  description?: string
  icon?: string
  /** Slide ids in order; each has a file in the same folder. */
  screens: string[]
}

/**
 * How the user moves past a screen:
 * - 'button': a "Seuraava" button is always available
 * - 'tap-anywhere': tapping/clicking anywhere on the screen advances
 * - 'auto-after-answer': the "Seuraava" button unlocks once every
 *   question on the screen has been answered
 */
export type AdvanceMode = 'button' | 'tap-anywhere' | 'auto-after-answer'
export const ADVANCE_MODES: readonly AdvanceMode[] = ['button', 'tap-anywhere', 'auto-after-answer']

/**
 * Where the text and the image go on a slide:
 * - 'text':        text only
 * - 'title-image': heading in the top ~20 %, image fills the rest
 * - 'image-left':  image on the left half, text on the right half
 * - 'image-top':   image fills the top ~80 %, text underneath
 */
export type SlideLayout = 'text' | 'title-image' | 'image-left' | 'image-top'
export const SLIDE_LAYOUTS: readonly SlideLayout[] = ['text', 'title-image', 'image-left', 'image-top']

export type TextSize = 's' | 'm' | 'l'
export const TEXT_SIZES: readonly TextSize[] = ['s', 'm', 'l']

export type TextAlign = 'left' | 'center'
export const TEXT_ALIGNS: readonly TextAlign[] = ['left', 'center']

export interface SlideText {
  heading?: string
  /** Plain text. Each line is a paragraph; lines starting with "- " become bullets. */
  body?: string
  /** Defaults to 'm'. */
  size?: TextSize
  /** Bold body text. The heading is always bold. */
  bold?: boolean
  /** Defaults to 'left'. */
  align?: TextAlign
}

export interface SlideImage {
  /** Path under public/, e.g. "/images/kuva.png". */
  src: string
  alt: string
}

export interface Screen {
  /** Unique across the deck, URL-safe (a-z, 0-9, -); also the file name inside the section folder. */
  id: string
  layout: SlideLayout
  advance: AdvanceMode
  text?: SlideText
  /** Shown by every layout except 'text'. */
  image?: SlideImage
  /** Show the Luurikoe logo in the bottom-right corner of the slide. */
  logo?: boolean
  /** Interactive content rendered under the layout: questions, reveals, links, summary. */
  extras?: DeckElement[]
}

export interface TextElement {
  type: 'text'
  heading?: string
  body?: string
}

export interface ImageElement {
  type: 'image'
  src: string
  alt: string
}

/** Content hidden behind a button, shown when the user taps it. */
export interface RevealElement {
  type: 'reveal'
  buttonLabel: string
  content: DeckElement[]
}

/** External link; always opens in a new tab. */
export interface LinkElement {
  type: 'link'
  url: string
  label: string
}

export interface ChoiceQuestionElement {
  type: 'choice-question'
  /** Unique across the whole deck; keys the answer in storage and on the summary. */
  id: string
  prompt: string
  options: string[]
  /** Allow selecting several options. Defaults to single choice. */
  multi?: boolean
  /** Indices into `options`. Optional and not shown anywhere: answers are discussed with an adult, not graded. */
  correct?: number[]
}

export interface TextQuestionElement {
  type: 'text-question'
  /** Unique across the whole deck; keys the answer in storage and on the summary. */
  id: string
  prompt: string
  placeholder?: string
}

/** Renders the questions with the user's answers, for printing. */
export interface SummaryElement {
  type: 'summary'
  /** Only the questions of this section (its id). Defaults to every question in the deck. */
  section?: string
  /**
   * Makes the summary a form to sign, like the family contract: a signature
   * line with a date for each name, a blank line to write on for unanswered
   * questions, and no "Aloita alusta" button.
   */
  signatures?: string[]
}

export type QuestionElement = ChoiceQuestionElement | TextQuestionElement

export type DeckElement =
  | TextElement
  | ImageElement
  | RevealElement
  | LinkElement
  | ChoiceQuestionElement
  | TextQuestionElement
  | SummaryElement

export function isQuestion(el: DeckElement): el is QuestionElement {
  return el.type === 'choice-question' || el.type === 'text-question'
}
