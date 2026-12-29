import type { LinkElement } from '../content/types'

export function ExternalLink({ el }: { el: LinkElement }) {
  return (
    <a
      className="btn btn-link"
      href={el.url}
      target="_blank"
      rel="noopener noreferrer"
      onClick={(e) => e.stopPropagation()}
    >
      {el.label} ↗
    </a>
  )
}
