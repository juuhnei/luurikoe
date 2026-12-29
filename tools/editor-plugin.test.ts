import { promises as fs } from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { Readable } from 'node:stream'
import type { IncomingMessage, ServerResponse } from 'node:http'
import { afterEach, beforeEach, describe, expect, it } from 'vitest'
import {
  handleRequest,
  listImages,
  readDeck,
  safeImageName,
  saveImage,
  writeDeck,
} from './editor-plugin'
import type { EditorPaths } from './editor-plugin'

let paths: EditorPaths

beforeEach(async () => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'luurikoe-editor-'))
  paths = { contentDir: path.join(root, 'content'), publicDir: path.join(root, 'public') }
})

afterEach(async () => {
  await fs.rm(path.dirname(paths.contentDir), { recursive: true, force: true })
})

async function readJson(...parts: string[]): Promise<unknown> {
  return JSON.parse(await fs.readFile(path.join(paths.contentDir, ...parts), 'utf8'))
}

const deck = {
  title: 'Testi',
  intro: 'Tervetuloa',
  sections: [
    {
      id: 'aika',
      title: 'Aika',
      icon: '⏰',
      screens: [
        { id: 'eka', layout: 'text', advance: 'button', text: { heading: 'Hei' } },
        { id: 'toka', layout: 'text', advance: 'button' },
      ],
    },
    {
      id: 'koe',
      title: 'Koe',
      kind: 'exam',
      description: 'Testaa',
      screens: [{ id: 'kysymys', layout: 'text', advance: 'button' }],
    },
  ],
}

describe('writeDeck', () => {
  it('writes a folder per section with its index and one file per slide', async () => {
    const result = await writeDeck(paths, deck)

    expect(result.written).toEqual([
      'sections/aika/eka.json',
      'sections/aika/toka.json',
      'sections/aika/_section.json',
      'sections/koe/kysymys.json',
      'sections/koe/_section.json',
      'deck.json',
    ])
    expect(result.deleted).toEqual([])
    expect(await readJson('deck.json')).toEqual({
      title: 'Testi',
      intro: 'Tervetuloa',
      sections: ['aika', 'koe'],
    })
    expect(await readJson('sections', 'aika', '_section.json')).toEqual({
      title: 'Aika',
      icon: '⏰',
      screens: ['eka', 'toka'],
    })
    expect(await readJson('sections', 'koe', '_section.json')).toEqual({
      title: 'Koe',
      kind: 'exam',
      description: 'Testaa',
      screens: ['kysymys'],
    })
    expect(await readJson('sections', 'aika', 'eka.json')).toEqual({
      layout: 'text',
      advance: 'button',
      text: { heading: 'Hei' },
    })
  })

  it('reads the written files back as the same deck', async () => {
    await writeDeck(paths, deck)
    expect(await readDeck(paths)).toEqual(deck)
  })

  it('removes slide files and section folders that are no longer in the deck', async () => {
    await writeDeck(paths, deck)
    const smaller = {
      ...deck,
      sections: [{ ...deck.sections[0], screens: [deck.sections[0].screens[1]] }],
    }
    const result = await writeDeck(paths, smaller)

    expect(result.deleted).toEqual(['sections/aika/eka.json', 'sections/koe/'])
    expect(await fs.readdir(path.join(paths.contentDir, 'sections'))).toEqual(['aika'])
    expect((await fs.readdir(path.join(paths.contentDir, 'sections', 'aika'))).sort()).toEqual([
      '_section.json',
      'toka.json',
    ])
  })

  it('explains what is wrong when the files on disk are broken', async () => {
    await expect(readDeck(paths)).rejects.toThrow(/content\/deck\.json ei löydy/)

    await writeDeck(paths, deck)
    await fs.unlink(path.join(paths.contentDir, 'sections', 'aika', 'toka.json'))
    await expect(readDeck(paths)).rejects.toThrow(/sections\/aika\/toka\.json ei löydy/)

    await fs.writeFile(path.join(paths.contentDir, 'sections', 'aika', 'toka.json'), '{ oops')
    await expect(readDeck(paths)).rejects.toThrow(/sections\/aika\/toka\.json:/)
  })

  it('rejects unsafe or duplicate ids before touching the disk', async () => {
    const section = (id: string, screens: unknown[]) => ({ id, title: 'x', screens })
    const bad = [
      { title: 'x', sections: [section('../etc', [])] },
      { title: 'x', sections: [section('a', [{ id: '../passwd' }])] },
      { title: 'x', sections: [section('a', []), section('a', [])] },
      { title: 'x', sections: [section('a', [{ id: 'x' }]), section('b', [{ id: 'x' }])] },
      { title: 'x', sections: [] },
      { title: 'x', screens: [{ id: 'old-shape' }] },
      { title: 'x', sections: [{ ...section('a', [{ id: 'x' }]), kind: 'quiz' }] },
    ]
    for (const payload of bad) {
      await expect(writeDeck(paths, payload)).rejects.toMatchObject({ status: 400 })
    }
    await expect(fs.access(paths.contentDir)).rejects.toBeDefined()
  })
})

describe('images', () => {
  it('sanitises file names', () => {
    expect(safeImageName('Kuva Ääkkösillä.PNG')).toBe('kuva-aakkosilla.png')
    expect(safeImageName('/tmp/some dir/Shot (1).jpeg')).toBe('shot-1.jpeg')
    expect(() => safeImageName('virus.exe')).toThrow(/ei ole tuettu/)
    expect(() => safeImageName('')).toThrow()
  })

  it('lists only image files, sorted, as /images/ paths', async () => {
    expect(await listImages(paths)).toEqual([])
    const dir = path.join(paths.publicDir, 'images')
    await fs.mkdir(dir, { recursive: true })
    await fs.writeFile(path.join(dir, 'b.png'), 'x')
    await fs.writeFile(path.join(dir, 'a.svg'), 'x')
    await fs.writeFile(path.join(dir, 'notes.txt'), 'x')
    expect(await listImages(paths)).toEqual(['/images/a.svg', '/images/b.png'])
  })

  it('saves uploads without overwriting existing files', async () => {
    const first = await saveImage(paths, 'Kuva.png', Buffer.from('one'))
    const second = await saveImage(paths, 'kuva.png', Buffer.from('two'))
    expect(first).toBe('/images/kuva.png')
    expect(second).toBe('/images/kuva-2.png')
    expect(await fs.readFile(path.join(paths.publicDir, 'images', 'kuva.png'), 'utf8')).toBe('one')
    await expect(saveImage(paths, 'x.png', Buffer.alloc(0))).rejects.toMatchObject({ status: 400 })
  })
})

function fakeRequest(method: string, url: string, body?: string): IncomingMessage {
  const req = Readable.from(body ? [Buffer.from(body)] : []) as unknown as IncomingMessage
  req.method = method
  req.url = url
  return req
}

function fakeResponse(): ServerResponse & { body: string } {
  const res = {
    statusCode: 200,
    body: '',
    setHeader() {},
    end(chunk?: string) {
      this.body = chunk ?? ''
    },
  }
  return res as unknown as ServerResponse & { body: string }
}

describe('handleRequest', () => {
  it('routes PUT /deck to writeDeck and GET /deck to readDeck', async () => {
    const put = fakeResponse()
    expect(await handleRequest(paths, fakeRequest('PUT', '/deck', JSON.stringify(deck)), put)).toBe(true)
    expect(put.statusCode).toBe(200)
    expect(JSON.parse(put.body).written).toContain('deck.json')

    const get = fakeResponse()
    expect(await handleRequest(paths, fakeRequest('GET', '/deck'), get)).toBe(true)
    expect(JSON.parse(get.body)).toEqual(deck)

    await fs.rm(paths.contentDir, { recursive: true })
    const missing = fakeResponse()
    await handleRequest(paths, fakeRequest('GET', '/deck'), missing)
    expect(missing.statusCode).toBe(500)
    expect(JSON.parse(missing.body).error).toMatch(/deck\.json/)
  })

  it('answers GET /images and reports bad JSON as 400', async () => {
    const list = fakeResponse()
    expect(await handleRequest(paths, fakeRequest('GET', '/images'), list)).toBe(true)
    expect(JSON.parse(list.body)).toEqual([])

    const bad = fakeResponse()
    await handleRequest(paths, fakeRequest('PUT', '/deck', '{not json'), bad)
    expect(bad.statusCode).toBe(400)
    expect(JSON.parse(bad.body).error).toMatch(/JSON/)
  })

  it('leaves unknown routes to the next middleware', async () => {
    expect(await handleRequest(paths, fakeRequest('GET', '/nothing'), fakeResponse())).toBe(false)
  })
})
