import type { Deck } from '../content/types'

/** Served by tools/editor-plugin.ts on the Vite dev server only. */
const API = '/__editor/api'
const TIMEOUT_MS = 10_000

export interface SaveResult {
  written: string[]
  deleted: string[]
}

const NO_SERVER =
  'Kehityspalvelimen editori-API ei vastaa. Käynnistä `npm run dev` uudelleen ja avaa editori sen osoitteesta.'

/** The dev server (or its editor API) is not there at all, as opposed to it reporting an error. */
export class ApiUnreachableError extends Error {}

async function request<T>(url: string, init?: RequestInit): Promise<T> {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), TIMEOUT_MS)
  let res: Response
  try {
    res = await fetch(url, { cache: 'no-store', ...init, signal: controller.signal })
  } catch (err) {
    clearTimeout(timer)
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error(`Palvelin ei vastannut ${TIMEOUT_MS / 1000} sekunnissa.`)
    }
    throw new ApiUnreachableError(NO_SERVER)
  }
  clearTimeout(timer)

  const text = await res.text()
  let data: unknown = null
  try {
    data = text ? JSON.parse(text) : null
  } catch {
    data = null
  }
  const apiError =
    data && typeof data === 'object' && 'error' in data
      ? String((data as { error: unknown }).error)
      : null
  if (!res.ok) {
    if (apiError === null && (res.status === 404 || res.status === 405)) {
      throw new ApiUnreachableError(NO_SERVER)
    }
    throw new Error(apiError ?? `Palvelin vastasi virheellä ${res.status}.`)
  }
  if (apiError === null && data === null) throw new ApiUnreachableError(NO_SERVER)
  return data as T
}

/** The deck as currently on disk, read by the dev server. */
export function fetchDeck(): Promise<Deck> {
  return request<Deck>(`${API}/deck`)
}

export function fetchImages(): Promise<string[]> {
  return request<string[]>(`${API}/images`)
}

export async function uploadImage(file: File): Promise<string> {
  const result = await request<{ src: string }>(
    `${API}/images?name=${encodeURIComponent(file.name)}`,
    { method: 'POST', body: file, headers: { 'Content-Type': 'application/octet-stream' } },
  )
  return result.src
}

export function saveDeck(deck: Deck): Promise<SaveResult> {
  return request<SaveResult>(`${API}/deck`, {
    method: 'PUT',
    body: JSON.stringify(deck),
    headers: { 'Content-Type': 'application/json' },
  })
}
