import { useEffect, useMemo, useRef, useState } from 'react'
import type { ChangeEvent } from 'react'
import { deck as deckOnDisk } from '../content/deck'
import { normalizeDeck } from '../content/normalize'
import { ADVANCE_MODES, SECTION_KINDS, SLIDE_LAYOUTS, TEXT_ALIGNS, TEXT_SIZES } from '../content/types'
import type {
  AdvanceMode,
  Deck,
  DeckElement,
  Screen,
  Section,
  SectionKind,
  SlideLayout,
  SlideText,
  TextAlign,
  TextSize,
} from '../content/types'
import { validateDeck } from '../content/validate'
import type { Problem } from '../content/validate'
import { HomeHeader, SlideHeader } from '../components/WorkbookHeader'
import { HomeView } from '../components/HomeView'
import { SectionIcon } from '../components/SectionIcon'
import { ScreenView } from '../components/ScreenView'
import { AnswersProvider } from '../state/AnswersContext'
import { ProgressProvider } from '../state/ProgressContext'
import { ApiUnreachableError, fetchDeck, fetchImages, saveDeck, uploadImage } from './api'

const DRAFT_KEY = 'luurikoe-editor-draft-v2'
const LEGACY_DRAFT_KEY = 'luurikoe-editor-draft-v1'

const LAYOUT_LABELS: Record<SlideLayout, string> = {
  text: 'Vain teksti',
  'title-image': 'Otsikko + kuva',
  'image-left': 'Kuva vasemmalla',
  'image-top': 'Kuva ylhäällä',
}
const SIZE_LABELS: Record<TextSize, string> = { s: 'Pieni', m: 'Normaali', l: 'Suuri' }
const ALIGN_LABELS: Record<TextAlign, string> = { left: 'Vasen', center: 'Keskitetty' }
const KIND_LABELS: Record<SectionKind, string> = {
  study: 'Opiskelu',
  exam: 'Koe',
  contract: 'Sopimus',
}
const ADVANCE_LABELS: Record<AdvanceMode, string> = {
  button: 'Seuraava-painike',
  'tap-anywhere': 'Napautus mihin tahansa',
  'auto-after-answer': 'Painike aukeaa, kun kysymyksiin on vastattu',
}

type Status =
  | { kind: 'idle' }
  | { kind: 'busy'; message: string }
  | { kind: 'ok'; message: string }
  | { kind: 'error'; message: string }

/** What the editor is focused on: the main page, a section's settings, or a slide. */
type Selection =
  | { kind: 'home' }
  | { kind: 'section'; s: number }
  | { kind: 'slide'; s: number; i: number }

function cloneDeck(deck: Deck): Deck {
  return JSON.parse(JSON.stringify(deck)) as Deck
}

/** Content equality, ignoring key order, whitespace and other things saving would normalise away. */
function sameDeck(a: Deck, b: Deck): boolean {
  return JSON.stringify(normalizeDeck(a)) === JSON.stringify(normalizeDeck(b))
}

function loadDraft(): Deck | null {
  try {
    const raw = sessionStorage.getItem(DRAFT_KEY)
    if (raw) {
      const parsed = JSON.parse(raw) as Deck
      return Array.isArray(parsed.sections) ? parsed : null
    }
    // A draft from the editor version without sections: keep the work in one section.
    const legacy = sessionStorage.getItem(LEGACY_DRAFT_KEY)
    if (legacy) {
      sessionStorage.removeItem(LEGACY_DRAFT_KEY)
      const parsed = JSON.parse(legacy) as { title?: string; screens?: Screen[] }
      if (Array.isArray(parsed.screens)) {
        return {
          title: parsed.title ?? 'Luurikoe',
          sections: [{ id: 'osio', title: 'Osio', screens: parsed.screens }],
        }
      }
    }
    return null
  } catch {
    return null
  }
}

function storeDraft(deck: Deck | null): void {
  try {
    if (deck) sessionStorage.setItem(DRAFT_KEY, JSON.stringify(deck))
    else sessionStorage.removeItem(DRAFT_KEY)
  } catch {
    // Storage unavailable — the draft just lives in memory.
  }
}

function selectionFromHash(): Selection {
  const m = window.location.hash.match(/^#\/(\d+)(?:\/(\d+))?$/)
  if (!m) return { kind: 'home' }
  const s = Number.parseInt(m[1], 10)
  if (m[2] === undefined) return { kind: 'section', s }
  return { kind: 'slide', s, i: Number.parseInt(m[2], 10) }
}

function hashFor(sel: Selection): string {
  if (sel.kind === 'home') return '#/'
  if (sel.kind === 'section') return `#/${sel.s}`
  return `#/${sel.s}/${sel.i}`
}

function clampSelection(sel: Selection, deck: Deck): Selection {
  if (sel.kind === 'home' || deck.sections.length === 0) return { kind: 'home' }
  const s = Math.min(Math.max(sel.s, 0), deck.sections.length - 1)
  if (sel.kind === 'section') return { kind: 'section', s }
  const count = deck.sections[s].screens.length
  if (count === 0) return { kind: 'section', s }
  return { kind: 'slide', s, i: Math.min(Math.max(sel.i, 0), count - 1) }
}

/** "Mitä voin tehdä?" → "mita-voin-tehda-" (trailing dashes are allowed while typing). */
export function slugify(value: string): string {
  return value
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9-]+/g, '-')
    .replace(/-{2,}/g, '-')
    .replace(/^-+/, '')
}

export function uniqueId(base: string, taken: Set<string>): string {
  if (!taken.has(base)) return base
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`
    if (!taken.has(candidate)) return candidate
  }
}

function allScreenIds(deck: Deck): Set<string> {
  return new Set(deck.sections.flatMap((section) => section.screens.map((s) => s.id)))
}

function newScreen(id: string): Screen {
  return {
    id,
    layout: 'text',
    advance: 'button',
    text: { heading: 'Uusi dia', body: '', size: 'm', bold: false, align: 'left' },
  }
}

/** Question ids must stay unique when a slide is duplicated. */
function suffixQuestionIds(elements: DeckElement[], suffix: string): DeckElement[] {
  return elements.map((el) => {
    if (el.type === 'choice-question' || el.type === 'text-question') {
      return { ...el, id: `${el.id}${suffix}` }
    }
    if (el.type === 'reveal') return { ...el, content: suffixQuestionIds(el.content, suffix) }
    return el
  })
}

export function Editor() {
  const [draft, setDraft] = useState<Deck>(() => loadDraft() ?? cloneDeck(deckOnDisk))
  const [saved, setSaved] = useState<Deck>(() => cloneDeck(deckOnDisk))
  const [selection, setSelection] = useState<Selection>(selectionFromHash)
  const [images, setImages] = useState<string[]>([])
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const [previewWidth, setPreviewWidth] = useState<'desktop' | 'phone'>('desktop')
  const [diskChanged, setDiskChanged] = useState(false)
  const [apiDown, setApiDown] = useState(false)

  const dirty = useMemo(() => !sameDeck(draft, saved), [draft, saved])
  const problems = useMemo(() => validateDeck(draft), [draft])
  const errors = problems.filter((p) => p.level === 'error')
  const canSave = dirty && errors.length === 0 && status.kind !== 'busy'

  const sel = clampSelection(selection, draft)
  const section = sel.kind === 'home' ? undefined : draft.sections[sel.s]
  const screen = sel.kind === 'slide' && section ? section.screens[sel.i] : undefined

  // The draft survives a page reload until it has been saved.
  useEffect(() => {
    storeDraft(dirty ? draft : null)
  }, [draft, dirty])

  // Latest values for callbacks that resolve after a render (fetches).
  const savedRef = useRef(saved)
  savedRef.current = saved
  const dirtyRef = useRef(dirty)
  dirtyRef.current = dirty
  const skipUnloadGuard = useRef(false)

  function adoptFromDisk(fresh: Deck) {
    setDraft(cloneDeck(fresh))
    setSaved(cloneDeck(fresh))
    storeDraft(null)
    setDiskChanged(false)
  }

  // When the content files change on disk (hand edit, git checkout), the dev
  // server hot-reloads `deckOnDisk`. Adopt it if nothing is pending here,
  // otherwise just tell the user. Our own save shows up here too and is
  // recognised by matching the saved snapshot.
  const diskSerialized = JSON.stringify(deckOnDisk)
  const lastDiskRef = useRef(diskSerialized)
  useEffect(() => {
    if (diskSerialized === lastDiskRef.current) return
    lastDiskRef.current = diskSerialized
    if (sameDeck(deckOnDisk, saved)) return
    if (dirty) setDiskChanged(true)
    else adoptFromDisk(deckOnDisk)
  })

  // On start-up, check that the dev server's editor API answers, and take the
  // files as it reads them now in case the bundled copy is behind.
  useEffect(() => {
    fetchDeck().then(
      (fresh) => {
        setApiDown(false)
        if (!dirtyRef.current && !sameDeck(fresh, savedRef.current)) adoptFromDisk(fresh)
      },
      (err: unknown) => {
        if (err instanceof ApiUnreachableError) setApiDown(true)
        else setStatus({ kind: 'error', message: err instanceof Error ? err.message : String(err) })
      },
    )
  }, [])

  useEffect(() => {
    const target = hashFor(sel)
    if (window.location.hash !== target) window.location.hash = target
  }, [sel])

  useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (!dirty || skipUnloadGuard.current) return
      e.preventDefault()
      e.returnValue = ''
    }
    window.addEventListener('beforeunload', onBeforeUnload)
    return () => window.removeEventListener('beforeunload', onBeforeUnload)
  }, [dirty])

  useEffect(() => {
    fetchImages().then(setImages, () => setImages([]))
  }, [])

  // Success banners go away by themselves; errors stay until dismissed.
  useEffect(() => {
    if (status.kind !== 'ok') return
    const timer = setTimeout(() => setStatus({ kind: 'idle' }), 6000)
    return () => clearTimeout(timer)
  }, [status])

  const saveRef = useRef<() => void>(() => {})
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 's') {
        e.preventDefault()
        saveRef.current()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [])

  // ---- deck / section / slide updates -------------------------------------

  function updateSections(fn: (sections: Section[]) => Section[]) {
    setDraft((d) => ({ ...d, sections: fn(d.sections) }))
  }

  function updateSectionAt(s: number, patch: Partial<Section> | ((sec: Section) => Section)) {
    updateSections((sections) =>
      sections.map((sec, idx) =>
        idx !== s ? sec : typeof patch === 'function' ? patch(sec) : { ...sec, ...patch },
      ),
    )
  }

  function updateScreen(patch: Partial<Screen> | ((sc: Screen) => Screen)) {
    if (sel.kind !== 'slide') return
    const { s, i } = sel
    updateSectionAt(s, (sec) => ({
      ...sec,
      screens: sec.screens.map((sc, idx) =>
        idx !== i ? sc : typeof patch === 'function' ? patch(sc) : { ...sc, ...patch },
      ),
    }))
  }

  function updateText(patch: Partial<SlideText>) {
    updateScreen((sc) => ({ ...sc, text: { ...(sc.text ?? {}), ...patch } }))
  }

  function updateImage(patch: { src?: string; alt?: string }) {
    updateScreen((sc) => ({
      ...sc,
      image: { src: patch.src ?? sc.image?.src ?? '', alt: patch.alt ?? sc.image?.alt ?? '' },
    }))
  }

  // ---- slide actions ------------------------------------------------------

  /** Adds a slide to section `s`, after slide `after` (or at the end). */
  function addScreen(s: number, after?: number) {
    const fresh = newScreen(uniqueId('uusi-dia', allScreenIds(draft)))
    const at = after === undefined ? draft.sections[s].screens.length : after + 1
    updateSectionAt(s, (sec) => ({
      ...sec,
      screens: [...sec.screens.slice(0, at), fresh, ...sec.screens.slice(at)],
    }))
    setSelection({ kind: 'slide', s, i: at })
  }

  function duplicateScreen() {
    if (sel.kind !== 'slide' || !screen) return
    const copy = cloneDeck({ title: '', sections: [{ id: 'x', title: '', screens: [screen] }] })
      .sections[0].screens[0]
    copy.id = uniqueId(`${screen.id}-kopio`, allScreenIds(draft))
    if (copy.extras) copy.extras = suffixQuestionIds(copy.extras, `-${copy.id}`)
    const at = sel.i + 1
    updateSectionAt(sel.s, (sec) => ({
      ...sec,
      screens: [...sec.screens.slice(0, at), copy, ...sec.screens.slice(at)],
    }))
    setSelection({ kind: 'slide', s: sel.s, i: at })
  }

  function removeScreen() {
    if (sel.kind !== 'slide' || !screen || !section) return
    if (!window.confirm(`Poistetaanko dia ${sel.i + 1} (${screen.id}) osiosta "${section.title}"?`)) {
      return
    }
    const { s, i } = sel
    updateSectionAt(s, (sec) => ({ ...sec, screens: sec.screens.filter((_, idx) => idx !== i) }))
    setSelection(section.screens.length === 1 ? { kind: 'section', s } : { kind: 'slide', s, i: Math.max(0, i - 1) })
  }

  function moveScreen(direction: -1 | 1) {
    if (sel.kind !== 'slide' || !section) return
    const { s, i } = sel
    const to = i + direction
    if (to < 0 || to >= section.screens.length) return
    updateSectionAt(s, (sec) => {
      const next = [...sec.screens]
      ;[next[i], next[to]] = [next[to], next[i]]
      return { ...sec, screens: next }
    })
    setSelection({ kind: 'slide', s, i: to })
  }

  function moveScreenToSection(target: number) {
    if (sel.kind !== 'slide' || !screen || target === sel.s) return
    const { s, i } = sel
    updateSections((sections) =>
      sections.map((sec, idx) => {
        if (idx === s) return { ...sec, screens: sec.screens.filter((_, j) => j !== i) }
        if (idx === target) return { ...sec, screens: [...sec.screens, screen] }
        return sec
      }),
    )
    setSelection({ kind: 'slide', s: target, i: draft.sections[target].screens.length })
  }

  // ---- section actions ----------------------------------------------------

  function addSection() {
    const taken = new Set(draft.sections.map((sec) => sec.id))
    const fresh: Section = {
      id: uniqueId('uusi-osio', taken),
      title: 'Uusi osio',
      kind: 'study',
      icon: '📘',
      screens: [newScreen(uniqueId('uusi-dia', allScreenIds(draft)))],
    }
    const at = sel.kind === 'home' ? draft.sections.length : sel.s + 1
    updateSections((sections) => [...sections.slice(0, at), fresh, ...sections.slice(at)])
    setSelection({ kind: 'section', s: at })
  }

  function removeSection() {
    if (sel.kind === 'home' || !section) return
    if (draft.sections.length === 1) return
    const count = section.screens.length
    const what = count === 0 ? '' : ` ja sen ${count} dia${count === 1 ? '' : 'a'}`
    if (!window.confirm(`Poistetaanko osio "${section.title}"${what}? Kansio content/sections/${section.id}/ poistetaan tallennettaessa.`)) {
      return
    }
    const { s } = sel
    updateSections((sections) => sections.filter((_, idx) => idx !== s))
    setSelection(s === 0 ? { kind: 'home' } : { kind: 'section', s: s - 1 })
  }

  function moveSection(direction: -1 | 1) {
    if (sel.kind === 'home') return
    const { s } = sel
    const to = s + direction
    if (to < 0 || to >= draft.sections.length) return
    updateSections((sections) => {
      const next = [...sections]
      ;[next[s], next[to]] = [next[to], next[s]]
      return next
    })
    setSelection(sel.kind === 'section' ? { kind: 'section', s: to } : { kind: 'slide', s: to, i: sel.i })
  }

  // ---- save / reload / upload ---------------------------------------------

  async function save() {
    if (!canSave) return
    setStatus({ kind: 'busy', message: 'Tallennetaan…' })
    const normalized = normalizeDeck(draft)
    try {
      const result = await saveDeck(normalized)
      setDraft(normalized)
      setSaved(normalized)
      storeDraft(null)
      setDiskChanged(false)
      const deleted = result.deleted.length ? `, ${result.deleted.length} poistettu` : ''
      setStatus({
        kind: 'ok',
        message: `Tallennettu: ${result.written.length} tiedostoa kirjoitettu${deleted}.`,
      })
    } catch (err) {
      console.error('[luurikoe-editor] save failed:', err)
      if (err instanceof ApiUnreachableError) setApiDown(true)
      setStatus({ kind: 'error', message: err instanceof Error ? err.message : String(err) })
    }
  }
  saveRef.current = () => {
    void save()
  }

  async function reloadFromDisk() {
    if (dirty && !window.confirm('Hylätäänkö tallentamattomat muutokset ja ladataanko sisältö levyltä?')) {
      return
    }
    setStatus({ kind: 'busy', message: 'Ladataan levyltä…' })
    try {
      const fresh = await fetchDeck()
      setApiDown(false)
      const unchanged = sameDeck(fresh, draft)
      adoptFromDisk(fresh)
      const count = fresh.sections.reduce((n, sec) => n + sec.screens.length, 0)
      const summary = `${fresh.sections.length} osiota, ${count} diaa`
      setStatus({
        kind: 'ok',
        message: unchanged
          ? `Ladattu levyltä (${summary}). Sisältö oli jo sama kuin editorissa, joten mikään ei muuttunut.`
          : `Ladattu levyltä (${summary}). Tallentamattomat muutokset hylättiin.`,
      })
    } catch (err) {
      if (err instanceof ApiUnreachableError) {
        // No editor API (stopped or outdated dev server): a plain page reload at
        // least re-imports the content files through the dev server.
        console.error('[luurikoe-editor] API unreachable, reloading the page instead:', err)
        skipUnloadGuard.current = true
        storeDraft(null)
        window.location.reload()
        return
      }
      console.error('[luurikoe-editor] reload from disk failed:', err)
      setStatus({ kind: 'error', message: err instanceof Error ? err.message : String(err) })
    }
  }

  async function onUpload(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setStatus({ kind: 'busy', message: 'Ladataan kuvaa…' })
    try {
      const src = await uploadImage(file)
      setImages((list) => (list.includes(src) ? list : [...list, src].sort()))
      updateImage({ src })
      setStatus({ kind: 'ok', message: `Kuva tallennettu: public${src}` })
    } catch (err) {
      setStatus({ kind: 'error', message: err instanceof Error ? err.message : String(err) })
    }
  }

  // ---- derived view data --------------------------------------------------

  const imageOptions = useMemo(() => {
    const current = screen?.image?.src
    return current && !images.includes(current) ? [current, ...images] : images
  }, [images, screen?.image?.src])

  const statusText =
    status.kind === 'idle'
      ? errors.length > 0
        ? `${errors.length} virhe${errors.length === 1 ? '' : 'ttä'} estää tallennuksen`
        : dirty
          ? 'Tallentamattomia muutoksia'
          : 'Kaikki tallennettu'
      : status.message

  const sectionHasError = (s: number) => errors.some((p) => p.sectionIndex === s)
  const slideHasError = (s: number, i: number) =>
    errors.some((p) => p.sectionIndex === s && p.screenIndex === i)
  const currentProblems = problems.filter((p) => {
    if (sel.kind === 'home') return p.sectionIndex === undefined
    if (sel.kind === 'section') return p.sectionIndex === sel.s && p.screenIndex === undefined
    return p.sectionIndex === sel.s && p.screenIndex === sel.i
  })

  const previewLabel =
    sel.kind === 'slide' && section
      ? `Esikatselu · ${section.title} · dia ${sel.i + 1} / ${section.screens.length}`
      : 'Esikatselu · etusivu'

  return (
    <div className="editor">
      <header className="editor-topbar">
        <a className="editor-brand" href="/" title="Avaa esitys">
          Luurikoe
        </a>
        <span className="editor-deck-title">{draft.title === 'Luurikoe' ? 'Diaeditori' : draft.title}</span>
        <span className={`editor-status ${status.kind}${dirty ? ' dirty' : ''}`} role="status">
          {statusText}
        </span>
        <button
          type="button"
          className="btn btn-ghost"
          onClick={() => void reloadFromDisk()}
          disabled={status.kind === 'busy'}
          title="Hylkää tallentamattomat muutokset ja lue content/-kansion tiedostot uudelleen"
        >
          Lataa levyltä
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={() => void save()}
          disabled={!canSave}
          title="Kirjoittaa content/-kansion tiedostot (Ctrl/⌘+S)"
        >
          Tallenna{dirty ? ' •' : ''}
        </button>
      </header>

      <aside className="editor-sidebar">
        <nav className="tree" aria-label="Sisältö">
          <button
            type="button"
            className={`tree-home${sel.kind === 'home' ? ' active' : ''}`}
            onClick={() => setSelection({ kind: 'home' })}
          >
            <svg aria-hidden="true" width="21" height="21" viewBox="0 0 24 24"
              fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round">
              <path d="M3 10 12 3l9 7v11h-7v-7h-4v7H3Z" />
            </svg>
            Etusivu
          </button>
          {draft.sections.map((sec, s) => (
            <div className="tree-section" key={s}>
              <button
                type="button"
                className={`section-item${sel.kind === 'section' && sel.s === s ? ' active' : ''}`}
                onClick={() => setSelection({ kind: 'section', s })}
              >
                <span className="section-item-icon" aria-hidden="true">
                  <SectionIcon icon={sec.icon} />
                </span>
                <span className="section-item-title">{sec.title || sec.id}</span>
                <span className="section-item-meta">
                  {sec.kind && sec.kind !== 'study' ? `${KIND_LABELS[sec.kind]} · ` : ''}
                  {sec.screens.length}
                  {sectionHasError(s) ? ' ⚠️' : ''}
                </span>
              </button>
              <ol className="slide-list">
                {sec.screens.map((sc, i) => {
                  const active = sel.kind === 'slide' && sel.s === s && sel.i === i
                  return (
                    <li key={i}>
                      <button
                        type="button"
                        className={`slide-item${active ? ' active' : ''}`}
                        aria-current={active ? 'true' : undefined}
                        onClick={() => setSelection({ kind: 'slide', s, i })}
                      >
                        <span className="slide-num">{i + 1}</span>
                        <span className="slide-item-text">
                          <span className="slide-item-title">{sc.text?.heading || sc.id}</span>
                          <span className="slide-item-meta">
                            {LAYOUT_LABELS[sc.layout] ?? sc.layout}
                            {slideHasError(s, i) ? ' · ⚠️ virhe' : ''}
                          </span>
                        </span>
                      </button>
                    </li>
                  )
                })}
                <li>
                  <button type="button" className="slide-add" onClick={() => addScreen(s)}>
                    + Uusi dia
                  </button>
                </li>
              </ol>
            </div>
          ))}
        </nav>
        <div className="slide-actions">
          <button type="button" className="btn btn-primary" onClick={addSection}>
            + Uusi osio
          </button>
        </div>
      </aside>

      <main className="editor-preview">
        {apiDown && (
          <div className="editor-banner warning" role="alert">
            ⚠️ Kehityspalvelimen editori-API ei vastaa. Käynnistä <code>npm run dev</code> (tai{' '}
            <code>npm run editor</code>) uudelleen ja lataa tämä sivu – tallennus ja Lataa levyltä
            eivät toimi ilman sitä.
          </div>
        )}
        {status.kind === 'error' && (
          <div className="editor-banner error" role="alert">
            ⛔ {status.message}
            <button type="button" className="btn btn-ghost" onClick={() => setStatus({ kind: 'idle' })}>
              Sulje
            </button>
          </div>
        )}
        {status.kind === 'ok' && (
          <div className="editor-banner ok" role="status">
            ✅ {status.message}
            <button type="button" className="btn btn-ghost" onClick={() => setStatus({ kind: 'idle' })}>
              Sulje
            </button>
          </div>
        )}
        <div className="editor-preview-toolbar">
          <span>{previewLabel}</span>
          <div className="segmented" role="group" aria-label="Esikatselun leveys">
            <button
              type="button"
              className={previewWidth === 'desktop' ? 'active' : ''}
              aria-pressed={previewWidth === 'desktop'}
              onClick={() => setPreviewWidth('desktop')}
            >
              Tietokone
            </button>
            <button
              type="button"
              className={previewWidth === 'phone' ? 'active' : ''}
              aria-pressed={previewWidth === 'phone'}
              onClick={() => setPreviewWidth('phone')}
            >
              Puhelin
            </button>
          </div>
        </div>
        <div className={`editor-preview-frame ${previewWidth}`}>
          <AnswersProvider>
            <ProgressProvider persist={false}>
              <div className={sel.kind === 'slide' ? 'app' : 'app workbook'}>
                {sel.kind === 'slide' && screen && section ? (
                  <SlideHeader
                    title={draft.title}
                    section={section}
                    index={sel.i}
                    onHome={() => setSelection({ kind: 'home' })}
                  />
                ) : (
                  <HomeHeader deck={draft} />
                )}
                {sel.kind === 'slide' && screen && section ? (
                  <ScreenView
                    key={`${sel.s}/${sel.i}`}
                    screen={screen}
                    contract={section.kind === 'contract'}
                    isFirst={sel.i === 0}
                    isLast={sel.i === section.screens.length - 1}
                    onNext={() =>
                      setSelection(
                        sel.i < section.screens.length - 1
                          ? { kind: 'slide', s: sel.s, i: sel.i + 1 }
                          : { kind: 'home' },
                      )
                    }
                    onPrev={() =>
                      setSelection(
                        sel.i > 0 ? { kind: 'slide', s: sel.s, i: sel.i - 1 } : { kind: 'home' },
                      )
                    }
                  />
                ) : (
                  <HomeView
                    deck={draft}
                    onOpen={(id) => {
                      const s = draft.sections.findIndex((sec) => sec.id === id)
                      if (s < 0) return
                      setSelection(
                        draft.sections[s].screens.length > 0
                          ? { kind: 'slide', s, i: 0 }
                          : { kind: 'section', s },
                      )
                    }}
                  />
                )}
              </div>
            </ProgressProvider>
          </AnswersProvider>
        </div>
      </main>

      <aside className="editor-panel">
        {sel.kind === 'home' && (
          <>
            <h2>Etusivu</h2>
            {diskChanged && <DiskChangedNotice />}
            <ProblemList problems={currentProblems} />
            <label className="field" htmlFor="f-title">
              <span className="field-label">Esityksen nimi</span>
              <input
                id="f-title"
                value={draft.title}
                onChange={(e) => setDraft((d) => ({ ...d, title: e.target.value }))}
              />
            </label>
            <label className="field" htmlFor="f-intro">
              <span className="field-label">Esittelyteksti etusivulla</span>
              <textarea
                id="f-intro"
                rows={5}
                value={draft.intro ?? ''}
                placeholder="Yksi kappale per rivi."
                onChange={(e) => setDraft((d) => ({ ...d, intro: e.target.value }))}
              />
            </label>
            <p className="hint">
              Etusivu listaa osiot järjestyksessä. Kun osion viimeinen dia on käyty läpi, osio
              merkitään tehdyksi ja käyttäjä palaa etusivulle.
            </p>
            <button type="button" className="btn btn-primary" onClick={addSection}>
              + Uusi osio
            </button>
          </>
        )}

        {sel.kind === 'section' && section && (
          <>
            <h2>Osio {sel.s + 1}</h2>
            <div className="panel-actions">
              <button type="button" className="btn btn-ghost" onClick={() => moveSection(-1)} disabled={sel.s === 0} title="Siirrä ylös">
                ▲
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => moveSection(1)} disabled={sel.s === draft.sections.length - 1} title="Siirrä alas">
                ▼
              </button>
              <button type="button" className="btn btn-ghost danger" onClick={removeSection} disabled={draft.sections.length === 1} title="Poista osio ja sen diat">
                Poista osio
              </button>
            </div>
            {diskChanged && <DiskChangedNotice />}
            <ProblemList problems={currentProblems} />
            <div className="field-row">
              <label className="field" htmlFor="f-section-icon">
                <span className="field-label">Kuvake (emoji)</span>
                <input
                  id="f-section-icon"
                  value={section.icon ?? ''}
                  maxLength={4}
                  onChange={(e) => updateSectionAt(sel.s, { icon: e.target.value })}
                />
              </label>
              <label className="field" htmlFor="f-section-title">
                <span className="field-label">Osion nimi</span>
                <input
                  id="f-section-title"
                  value={section.title}
                  onChange={(e) => updateSectionAt(sel.s, { title: e.target.value })}
                />
              </label>
            </div>
            <Segmented
              label="Tyyppi etusivulla"
              options={SECTION_KINDS}
              labels={KIND_LABELS}
              value={section.kind ?? 'study'}
              onChange={(kind) => updateSectionAt(sel.s, { kind })}
            />
            <p className="hint">
              Etusivu näyttää ensin Opiskelu-osiot numeroituina, sitten viivan ja kokeen, sitten
              viivan ja sopimuksen.
            </p>
            <label className="field" htmlFor="f-section-desc">
              <span className="field-label">Kuvaus etusivun kortissa</span>
              <input
                id="f-section-desc"
                value={section.description ?? ''}
                onChange={(e) => updateSectionAt(sel.s, { description: e.target.value })}
              />
            </label>
            <label className="field" htmlFor="f-section-id">
              <span className="field-label">Osion id (kansion nimi)</span>
              <input
                id="f-section-id"
                value={section.id}
                spellCheck={false}
                onChange={(e) => updateSectionAt(sel.s, { id: slugify(e.target.value) })}
              />
              <small className="hint">content/sections/{section.id || '…'}/</small>
            </label>
            <button type="button" className="btn btn-primary" onClick={() => addScreen(sel.s)}>
              + Uusi dia tähän osioon
            </button>
          </>
        )}

        {sel.kind === 'slide' && screen && section && (
          <>
            <h2>
              {section.title} · dia {sel.i + 1}
            </h2>
            <div className="panel-actions">
              <button type="button" className="btn btn-ghost" onClick={duplicateScreen} title="Monista dia">
                Monista
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => moveScreen(-1)} disabled={sel.i === 0} title="Siirrä ylös">
                ▲
              </button>
              <button type="button" className="btn btn-ghost" onClick={() => moveScreen(1)} disabled={sel.i === section.screens.length - 1} title="Siirrä alas">
                ▼
              </button>
              <button type="button" className="btn btn-ghost danger" onClick={removeScreen} title="Poista dia">
                Poista
              </button>
            </div>
            {draft.sections.length > 1 && (
              <label className="field" htmlFor="f-move-section">
                <span className="field-label">Siirrä toiseen osioon</span>
                <select
                  id="f-move-section"
                  value={sel.s}
                  onChange={(e) => moveScreenToSection(Number.parseInt(e.target.value, 10))}
                >
                  {draft.sections.map((sec, s) => (
                    <option key={s} value={s}>
                      {sec.icon ? `${sec.icon} ` : ''}
                      {sec.title || sec.id}
                      {s === sel.s ? ' (nykyinen)' : ''}
                    </option>
                  ))}
                </select>
              </label>
            )}
            {diskChanged && <DiskChangedNotice />}
            <ProblemList problems={currentProblems} />

            <div className="field">
              <span className="field-label">Asettelu</span>
              <div className="layout-grid">
                {SLIDE_LAYOUTS.map((layout) => (
                  <button
                    key={layout}
                    type="button"
                    className={`layout-option${screen.layout === layout ? ' active' : ''}`}
                    aria-pressed={screen.layout === layout}
                    onClick={() => updateScreen({ layout })}
                  >
                    <LayoutIcon layout={layout} />
                    <span>{LAYOUT_LABELS[layout]}</span>
                  </button>
                ))}
              </div>
            </div>

            <label className="field" htmlFor="f-heading">
              <span className="field-label">Otsikko</span>
              <input
                id="f-heading"
                value={screen.text?.heading ?? ''}
                onChange={(e) => updateText({ heading: e.target.value })}
              />
            </label>

            <label className="field" htmlFor="f-body">
              <span className="field-label">Teksti</span>
              <textarea
                id="f-body"
                rows={6}
                value={screen.text?.body ?? ''}
                placeholder={'Yksi kappale per rivi.\nAloita rivi "- " tehdäksesi luettelon.\n"Lainaukset" ja ==tämä== näkyvät liilana, **tämä** lihavoituna.'}
                onChange={(e) => updateText({ body: e.target.value })}
              />
            </label>

            <div className="field-row">
              <Segmented
                label="Tekstin koko"
                options={TEXT_SIZES}
                labels={SIZE_LABELS}
                value={screen.text?.size ?? 'm'}
                onChange={(size) => updateText({ size })}
              />
              <Segmented
                label="Tasaus"
                options={TEXT_ALIGNS}
                labels={ALIGN_LABELS}
                value={screen.text?.align ?? 'left'}
                onChange={(align) => updateText({ align })}
              />
            </div>

            <label className="check">
              <input
                id="f-bold"
                type="checkbox"
                checked={Boolean(screen.text?.bold)}
                onChange={(e) => updateText({ bold: e.target.checked })}
              />
              Lihavoitu leipäteksti
            </label>

            {screen.layout !== 'text' && (
              <div className="field image-field">
                <span className="field-label">Kuva</span>
                {screen.image?.src ? (
                  <img className="image-thumb" src={screen.image.src} alt="" />
                ) : (
                  <div className="image-thumb empty">Ei kuvaa</div>
                )}
                <select
                  id="f-image"
                  value={screen.image?.src ?? ''}
                  onChange={(e) => updateImage({ src: e.target.value })}
                >
                  <option value="">– Valitse kuva –</option>
                  {imageOptions.map((src) => (
                    <option key={src} value={src}>
                      {src.replace(/^\/images\//, '')}
                    </option>
                  ))}
                </select>
                <label className="btn btn-ghost upload">
                  Lataa uusi kuva…
                  <input type="file" accept="image/*" onChange={(e) => void onUpload(e)} hidden />
                </label>
                <label className="field" htmlFor="f-alt">
                  <span className="field-label">Kuvan kuvaus (alt-teksti)</span>
                  <input
                    id="f-alt"
                    value={screen.image?.alt ?? ''}
                    onChange={(e) => updateImage({ alt: e.target.value })}
                  />
                </label>
              </div>
            )}

            <label className="check">
              <input
                id="f-logo"
                type="checkbox"
                checked={Boolean(screen.logo)}
                onChange={(e) => updateScreen({ logo: e.target.checked })}
              />
              Luurikoe-logo oikeassa alakulmassa
            </label>

            <label className="field" htmlFor="f-advance">
              <span className="field-label">Siirtyminen eteenpäin</span>
              <select
                id="f-advance"
                value={screen.advance}
                onChange={(e) => updateScreen({ advance: e.target.value as AdvanceMode })}
              >
                {ADVANCE_MODES.map((mode) => (
                  <option key={mode} value={mode}>
                    {ADVANCE_LABELS[mode]}
                  </option>
                ))}
              </select>
            </label>

            <label className="field" htmlFor="f-id">
              <span className="field-label">Dian id (tiedostonimi)</span>
              <input
                id="f-id"
                value={screen.id}
                spellCheck={false}
                onChange={(e) => updateScreen({ id: slugify(e.target.value) })}
              />
              <small className="hint">
                content/sections/{section.id}/{screen.id || '…'}.json
              </small>
            </label>

            <details className="field extras">
              <summary>
                Lisäosat: kysymykset, linkit, piilotettu sisältö ({(screen.extras ?? []).length})
              </summary>
              <ExtrasEditor
                key={`${sel.s}/${sel.i}/${screen.id}`}
                value={screen.extras ?? []}
                onChange={(extras) => updateScreen({ extras })}
              />
            </details>
          </>
        )}
      </aside>
    </div>
  )
}

function DiskChangedNotice() {
  return (
    <p className="problem warning">
      ⚠️ Tiedostot ovat muuttuneet levyllä sen jälkeen, kun aloitit muokkauksen. Tallenna
      kirjoittaa ne yli; Lataa levyltä hylkää omat muutoksesi.
    </p>
  )
}

function ProblemList({ problems }: { problems: Problem[] }) {
  if (problems.length === 0) return null
  return (
    <ul className="problems">
      {problems.map((p, i) => (
        <li key={i} className={`problem ${p.level}`}>
          {p.level === 'error' ? '⛔ ' : '⚠️ '}
          {p.message}
        </li>
      ))}
    </ul>
  )
}

function Segmented<T extends string>({
  label,
  options,
  labels,
  value,
  onChange,
}: {
  label: string
  options: readonly T[]
  labels: Record<T, string>
  value: T
  onChange: (value: T) => void
}) {
  return (
    <div className="field">
      <span className="field-label">{label}</span>
      <div className="segmented" role="group" aria-label={label}>
        {options.map((option) => (
          <button
            key={option}
            type="button"
            className={option === value ? 'active' : ''}
            aria-pressed={option === value}
            onClick={() => onChange(option)}
          >
            {labels[option]}
          </button>
        ))}
      </div>
    </div>
  )
}

function LayoutIcon({ layout }: { layout: SlideLayout }) {
  const lines = (x: number, y: number, w: number) => (
    <>
      <rect x={x} y={y} width={w} height="3" rx="1.5" />
      <rect x={x} y={y + 6} width={w * 0.8} height="3" rx="1.5" />
      <rect x={x} y={y + 12} width={w * 0.6} height="3" rx="1.5" />
    </>
  )
  return (
    <svg className="layout-icon" viewBox="0 0 48 32" width="48" height="32" aria-hidden="true">
      <rect className="frame" x="0.5" y="0.5" width="47" height="31" rx="3" />
      {layout === 'text' && lines(8, 8, 32)}
      {layout === 'title-image' && (
        <>
          <rect x="8" y="5" width="32" height="3" rx="1.5" />
          <rect className="img" x="6" y="11" width="36" height="16" rx="2" />
        </>
      )}
      {layout === 'image-left' && (
        <>
          <rect className="img" x="5" y="6" width="17" height="20" rx="2" />
          {lines(26, 8, 17)}
        </>
      )}
      {layout === 'image-top' && (
        <>
          <rect className="img" x="6" y="5" width="36" height="16" rx="2" />
          <rect x="8" y="24" width="32" height="3" rx="1.5" />
        </>
      )}
    </svg>
  )
}

/** Raw-JSON editing for the parts the simple editor has no form for. */
function ExtrasEditor({
  value,
  onChange,
}: {
  value: DeckElement[]
  onChange: (extras: DeckElement[]) => void
}) {
  const [text, setText] = useState(() => JSON.stringify(value, null, 2))
  const [error, setError] = useState<string | null>(null)
  const lastApplied = useRef(JSON.stringify(value))

  useEffect(() => {
    const serialized = JSON.stringify(value)
    if (serialized !== lastApplied.current) {
      lastApplied.current = serialized
      setText(JSON.stringify(value, null, 2))
      setError(null)
    }
  }, [value])

  function onInput(next: string) {
    setText(next)
    try {
      const parsed: unknown = JSON.parse(next)
      if (!Array.isArray(parsed)) throw new Error('Lisäosien pitää olla lista: [ … ].')
      for (const el of parsed) {
        if (!el || typeof el !== 'object' || typeof (el as { type?: unknown }).type !== 'string') {
          throw new Error('Jokaisella lisäosalla pitää olla "type"-kenttä.')
        }
      }
      lastApplied.current = JSON.stringify(parsed)
      setError(null)
      onChange(parsed as DeckElement[])
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err))
    }
  }

  return (
    <div className="extras-editor">
      <p className="hint">
        Muokataan JSON-muodossa. Tyypit: text, image, reveal, link, choice-question,
        text-question, summary — kentät on kuvattu tiedostossa src/content/types.ts.
      </p>
      <textarea
        id="f-extras"
        className={`json${error ? ' invalid' : ''}`}
        rows={14}
        spellCheck={false}
        value={text}
        onChange={(e) => onInput(e.target.value)}
      />
      {error && <p className="problem error">⛔ {error}</p>}
    </div>
  )
}
