import { useState } from 'react'
import type { RevealElement } from '../content/types'
import { ElementRenderer } from './ElementRenderer'

export function Reveal({ el, screenId }: { el: RevealElement; screenId: string }) {
  const [open, setOpen] = useState(false)

  if (!open) {
    return (
      <button
        type="button"
        className="btn btn-reveal"
        onClick={(e) => {
          e.stopPropagation()
          setOpen(true)
        }}
      >
        {el.buttonLabel}
      </button>
    )
  }

  return (
    <div className="reveal-content">
      {el.content.map((child, i) => (
        <ElementRenderer key={i} el={child} screenId={screenId} />
      ))}
    </div>
  )
}
