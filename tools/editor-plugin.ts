/**
 * Vite dev-server plugin behind the slide editor (editor.html).
 *
 * It adds a tiny local API so the editor can read and write the content files:
 *   GET  /__editor/api/deck              → the deck assembled from content/
 *   GET  /__editor/api/images            → ["/images/a.png", …]
 *   POST /__editor/api/images?name=x.png → saves the body to public/images/, returns { src }
 *   PUT  /__editor/api/deck              → writes content/deck.json and
 *                                          content/sections/<section>/{_section,<slide>}.json
 *
 * Dev server only (`apply: 'serve'`); the production build has no API and
 * no editor. Everything the editor saves is a plain file to commit to git.
 */
import { promises as fs } from 'node:fs'
import path from 'node:path'
import type { IncomingMessage, ServerResponse } from 'node:http'
import type { Plugin } from 'vite'

export const API_PREFIX = '/__editor/api'

/** Section and slide ids double as folder/file names; must match src/content/validate.ts. */
export const ID_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const SECTION_FILE = '_section.json'

const IMAGE_EXTENSIONS = new Set(['.png', '.jpg', '.jpeg', '.gif', '.webp', '.svg', '.avif'])
const MAX_IMAGE_BYTES = 15 * 1024 * 1024
const MAX_DECK_BYTES = 5 * 1024 * 1024

export interface EditorPaths {
  /** Directory holding deck.json and sections/. */
  contentDir: string
  /** Vite's public directory; uploads go to <publicDir>/images/. */
  publicDir: string
}

export class EditorError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

export interface SaveResult {
  /** Files written, relative to the content directory. */
  written: string[]
  /** Stale files and folders removed, relative to the content directory. */
  deleted: string[]
}

type ScreenPayload = { id: string } & Record<string, unknown>
const SECTION_KINDS = new Set(['study', 'exam', 'contract'])

export interface SectionPayload {
  id: string
  title: string
  kind?: string
  description?: string
  icon?: string
  screens: ScreenPayload[]
}
export interface DeckPayload {
  title: string
  intro?: string
  sections: SectionPayload[]
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function parseDeckPayload(payload: unknown): DeckPayload {
  if (!isRecord(payload)) throw new EditorError(400, 'Virheellinen pyyntö: odotettiin esitystä.')
  const { title, intro, sections } = payload
  if (typeof title !== 'string') throw new EditorError(400, 'Esityksen nimi puuttuu.')
  if (intro !== undefined && typeof intro !== 'string') {
    throw new EditorError(400, 'Esittelytekstin pitää olla tekstiä.')
  }
  if (!Array.isArray(sections) || sections.length === 0) {
    throw new EditorError(400, 'Esityksessä ei ole yhtään osiota.')
  }

  const sectionIds = new Set<string>()
  const screenIds = new Set<string>()
  const out: SectionPayload[] = []
  for (const raw of sections as unknown[]) {
    if (!isRecord(raw)) throw new EditorError(400, 'Virheellinen osio.')
    const id = raw.id
    if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
      throw new EditorError(400, `Virheellinen osion id: ${JSON.stringify(id)}`)
    }
    if (sectionIds.has(id)) throw new EditorError(400, `Sama id kahdella osiolla: "${id}".`)
    sectionIds.add(id)
    if (typeof raw.title !== 'string') throw new EditorError(400, `Osiolla "${id}" ei ole nimeä.`)
    if (raw.kind !== undefined && !(typeof raw.kind === 'string' && SECTION_KINDS.has(raw.kind))) {
      throw new EditorError(400, `Osion "${id}" tyyppi on tuntematon: ${JSON.stringify(raw.kind)}`)
    }
    if (!Array.isArray(raw.screens)) throw new EditorError(400, `Osion "${id}" diat puuttuvat.`)

    const screens: ScreenPayload[] = []
    for (const screen of raw.screens as unknown[]) {
      if (!isRecord(screen)) throw new EditorError(400, `Osiossa "${id}" on virheellinen dia.`)
      const screenId = screen.id
      if (typeof screenId !== 'string' || !ID_PATTERN.test(screenId)) {
        throw new EditorError(400, `Virheellinen dian id: ${JSON.stringify(screenId)}`)
      }
      if (screenIds.has(screenId)) {
        throw new EditorError(400, `Sama id kahdella dialla: "${screenId}".`)
      }
      screenIds.add(screenId)
      screens.push(screen as ScreenPayload)
    }
    out.push({
      id,
      title: raw.title,
      ...(typeof raw.kind === 'string' ? { kind: raw.kind } : {}),
      ...(typeof raw.description === 'string' && raw.description ? { description: raw.description } : {}),
      ...(typeof raw.icon === 'string' && raw.icon ? { icon: raw.icon } : {}),
      screens,
    })
  }
  return { title, ...(intro ? { intro } : {}), sections: out }
}

async function writeJson(file: string, data: unknown): Promise<void> {
  await fs.writeFile(file, JSON.stringify(data, null, 2) + '\n')
}

/**
 * Writes the deck to disk. Order matters for the dev server's file watcher:
 * slide files, then each section's index, then deck.json, then stale files —
 * so an index never points at a file that does not exist yet.
 */
export async function writeDeck(paths: EditorPaths, payload: unknown): Promise<SaveResult> {
  const deck = parseDeckPayload(payload)
  const sectionsDir = path.join(paths.contentDir, 'sections')
  await fs.mkdir(sectionsDir, { recursive: true })

  const written: string[] = []
  for (const section of deck.sections) {
    const dir = path.join(sectionsDir, section.id)
    await fs.mkdir(dir, { recursive: true })
    for (const { id, ...rest } of section.screens) {
      await writeJson(path.join(dir, `${id}.json`), rest)
      written.push(`sections/${section.id}/${id}.json`)
    }
    const { id: _id, screens, ...meta } = section
    await writeJson(path.join(dir, SECTION_FILE), { ...meta, screens: screens.map((s) => s.id) })
    written.push(`sections/${section.id}/${SECTION_FILE}`)
  }

  const { sections, ...deckMeta } = deck
  await writeJson(path.join(paths.contentDir, 'deck.json'), {
    ...deckMeta,
    sections: sections.map((s) => s.id),
  })
  written.push('deck.json')

  const deleted: string[] = []
  for (const section of deck.sections) {
    const dir = path.join(sectionsDir, section.id)
    const keep = new Set(section.screens.map((s) => `${s.id}.json`))
    for (const name of (await fs.readdir(dir)).sort()) {
      if (name.endsWith('.json') && name !== SECTION_FILE && !keep.has(name)) {
        await fs.unlink(path.join(dir, name))
        deleted.push(`sections/${section.id}/${name}`)
      }
    }
  }
  const keepSections = new Set(deck.sections.map((s) => s.id))
  for (const name of (await fs.readdir(sectionsDir)).sort()) {
    if (keepSections.has(name) || !ID_PATTERN.test(name)) continue
    const dir = path.join(sectionsDir, name)
    if (!(await fs.stat(dir)).isDirectory()) continue
    await fs.rm(dir, { recursive: true, force: true })
    deleted.push(`sections/${name}/`)
  }
  return { written, deleted }
}

async function readJsonFile(paths: EditorPaths, file: string): Promise<unknown> {
  const shown = path.relative(path.dirname(paths.contentDir), file)
  let raw: string
  try {
    raw = await fs.readFile(file, 'utf8')
  } catch {
    throw new EditorError(500, `Tiedostoa ${shown} ei löydy.`)
  }
  try {
    return JSON.parse(raw)
  } catch (err) {
    throw new EditorError(500, `${shown}: ${err instanceof Error ? err.message : 'virheellinen JSON'}`)
  }
}

/** Reads deck.json, the section indexes and the slide files back into one deck (ids included). */
export async function readDeck(paths: EditorPaths): Promise<DeckPayload> {
  const index = await readJsonFile(paths, path.join(paths.contentDir, 'deck.json'))
  if (!isRecord(index) || typeof index.title !== 'string' || !Array.isArray(index.sections)) {
    throw new EditorError(500, 'content/deck.json: odotettiin { "title": "…", "sections": [ … ] }.')
  }
  const sections: SectionPayload[] = []
  for (const sectionId of index.sections as unknown[]) {
    if (typeof sectionId !== 'string' || !ID_PATTERN.test(sectionId)) {
      throw new EditorError(500, `content/deck.json: virheellinen osion id ${JSON.stringify(sectionId)}.`)
    }
    const dir = path.join(paths.contentDir, 'sections', sectionId)
    const meta = await readJsonFile(paths, path.join(dir, SECTION_FILE))
    if (!isRecord(meta) || typeof meta.title !== 'string' || !Array.isArray(meta.screens)) {
      throw new EditorError(
        500,
        `content/sections/${sectionId}/${SECTION_FILE}: odotettiin { "title": "…", "screens": [ … ] }.`,
      )
    }
    const screens: ScreenPayload[] = []
    for (const id of meta.screens as unknown[]) {
      if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
        throw new EditorError(
          500,
          `content/sections/${sectionId}/${SECTION_FILE}: virheellinen dian id ${JSON.stringify(id)}.`,
        )
      }
      const screen = await readJsonFile(paths, path.join(dir, `${id}.json`))
      if (!isRecord(screen)) {
        throw new EditorError(500, `content/sections/${sectionId}/${id}.json: odotettiin oliota { … }.`)
      }
      screens.push({ id, ...screen })
    }
    sections.push({
      id: sectionId,
      title: meta.title,
      ...(typeof meta.kind === 'string' ? { kind: meta.kind } : {}),
      ...(typeof meta.description === 'string' ? { description: meta.description } : {}),
      ...(typeof meta.icon === 'string' ? { icon: meta.icon } : {}),
      screens,
    })
  }
  return {
    title: index.title,
    ...(typeof index.intro === 'string' ? { intro: index.intro } : {}),
    sections,
  }
}

export async function listImages(paths: EditorPaths): Promise<string[]> {
  let names: string[]
  try {
    names = await fs.readdir(path.join(paths.publicDir, 'images'))
  } catch {
    return []
  }
  return names
    .filter((name) => IMAGE_EXTENSIONS.has(path.extname(name).toLowerCase()))
    .sort()
    .map((name) => `/images/${name}`)
}

/** "Kuva Ääkkösillä.PNG" → "kuva-aakkosilla.png". Throws for unsupported types. */
export function safeImageName(original: string): string {
  const base = original.split(/[\\/]/).pop() ?? ''
  const ext = path.extname(base).toLowerCase()
  if (!IMAGE_EXTENSIONS.has(ext)) {
    throw new EditorError(
      400,
      `Tiedostotyyppi ei ole tuettu: "${ext || base}". Sallitut: png, jpg, gif, webp, svg, avif.`,
    )
  }
  const stem = base
    .slice(0, -ext.length)
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
  return `${stem || 'kuva'}${ext}`
}

async function exists(file: string): Promise<boolean> {
  try {
    await fs.access(file)
    return true
  } catch {
    return false
  }
}

/** Saves an upload under public/images/ without overwriting; returns its `/images/…` path. */
export async function saveImage(
  paths: EditorPaths,
  originalName: string,
  data: Buffer,
): Promise<string> {
  if (data.length === 0) throw new EditorError(400, 'Tiedosto on tyhjä.')
  if (data.length > MAX_IMAGE_BYTES) throw new EditorError(413, 'Kuva on liian suuri (enintään 15 Mt).')
  const dir = path.join(paths.publicDir, 'images')
  await fs.mkdir(dir, { recursive: true })

  const safe = safeImageName(originalName)
  const ext = path.extname(safe)
  const stem = safe.slice(0, -ext.length)
  let name = safe
  for (let n = 2; await exists(path.join(dir, name)); n++) name = `${stem}-${n}${ext}`

  await fs.writeFile(path.join(dir, name), data)
  return `/images/${name}`
}

function readBody(req: IncomingMessage, limit: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = []
    let size = 0
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > limit) {
        reject(new EditorError(413, 'Pyyntö on liian suuri.'))
        req.destroy()
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => resolve(Buffer.concat(chunks)))
    req.on('error', reject)
  })
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  res.statusCode = status
  res.setHeader('Content-Type', 'application/json; charset=utf-8')
  res.setHeader('Cache-Control', 'no-store')
  res.end(JSON.stringify(body))
}

/**
 * Serves one API request (`req.url` is relative to API_PREFIX). Returns false
 * when the request is not one of ours so the next middleware can run.
 */
export async function handleRequest(
  paths: EditorPaths,
  req: IncomingMessage,
  res: ServerResponse,
): Promise<boolean> {
  const url = new URL(req.url ?? '/', 'http://localhost')
  const route = `${req.method ?? 'GET'} ${url.pathname}`
  try {
    if (route === 'GET /deck') {
      sendJson(res, 200, await readDeck(paths))
      return true
    }
    if (route === 'GET /images') {
      sendJson(res, 200, await listImages(paths))
      return true
    }
    if (route === 'POST /images') {
      const body = await readBody(req, MAX_IMAGE_BYTES)
      const src = await saveImage(paths, url.searchParams.get('name') ?? '', body)
      sendJson(res, 200, { src })
      return true
    }
    if (route === 'PUT /deck') {
      const body = await readBody(req, MAX_DECK_BYTES)
      let payload: unknown
      try {
        payload = JSON.parse(body.toString('utf8'))
      } catch {
        throw new EditorError(400, 'Pyynnön sisältö ei ole kelvollista JSONia.')
      }
      sendJson(res, 200, await writeDeck(paths, payload))
      return true
    }
    return false
  } catch (err) {
    const status = err instanceof EditorError ? err.status : 500
    sendJson(res, status, { error: err instanceof Error ? err.message : String(err) })
    return true
  }
}

export function luurikoeEditor(): Plugin {
  return {
    name: 'luurikoe-editor',
    apply: 'serve',
    configureServer(server) {
      const root = server.config.root
      const paths: EditorPaths = {
        contentDir: path.resolve(root, 'content'),
        publicDir: server.config.publicDir || path.resolve(root, 'public'),
      }
      server.middlewares.use(API_PREFIX, (req, res, next) => {
        handleRequest(paths, req, res).then((handled) => {
          if (!handled) next()
        }, next)
      })
    },
  }
}
