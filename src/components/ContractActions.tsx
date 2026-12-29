import { useState } from 'react'
import type { Screen } from '../content/types'

/** The slide as plain text: heading, then the body without the **bold** and ==highlight== marks. */
export function slidePlainText(screen: Screen): string {
  const heading = screen.text?.heading?.trim() ?? ''
  const body = (screen.text?.body ?? '').replace(/\*\*|==/g, '').trim()
  return [heading, body].filter(Boolean).join('\n\n')
}

/** Buttons under the contract: copy its text, or print it / save it as a PDF. */
export function ContractActions({ screen }: { screen: Screen }) {
  const [status, setStatus] = useState<'idle' | 'copied' | 'failed'>('idle')

  async function copyAll() {
    try {
      await navigator.clipboard.writeText(slidePlainText(screen))
      setStatus('copied')
    } catch {
      setStatus('failed')
    }
    window.setTimeout(() => setStatus('idle'), 2500)
  }

  return (
    <div className="summary-actions contract-actions no-print" onClick={(e) => e.stopPropagation()}>
      <button type="button" className="btn btn-primary" onClick={() => window.print()}>
        Tallenna PDF
      </button>
      <button type="button" className="btn btn-reveal" onClick={copyAll}>
        {status === 'copied' ? 'Kopioitu ✓' : 'Kopioi kaikki'}
      </button>
      {status === 'failed' && (
        <p className="nav-hint" role="status">
          Kopiointi ei onnistunut. Valitse teksti ja kopioi se käsin.
        </p>
      )}
    </div>
  )
}
