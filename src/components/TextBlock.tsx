import { Fragment } from 'react'
import type { SlideText, TextElement } from '../content/types'

export type BodyBlock = { type: 'p'; text: string } | { type: 'ul'; items: string[] }

/** Each line is a paragraph; consecutive lines starting with "- " form a bullet list. */
export function parseBody(body: string): BodyBlock[] {
  const blocks: BodyBlock[] = []
  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.trim()
    if (!line) continue
    const bullet = /^[-*•]\s+(.+)$/.exec(line)
    if (bullet) {
      const last = blocks[blocks.length - 1]
      if (last && last.type === 'ul') last.items.push(bullet[1])
      else blocks.push({ type: 'ul', items: [bullet[1]] })
    } else {
      blocks.push({ type: 'p', text: line })
    }
  }
  return blocks
}

export type InlinePart = { text: string; lilac: boolean; bold: boolean }

/** Splits text on a pattern; `pick` returns the shown text of a match. */
function split(text: string, pattern: RegExp, pick: (m: RegExpMatchArray) => string) {
  const pieces: { text: string; hit: boolean }[] = []
  let at = 0
  for (const match of text.matchAll(pattern)) {
    const start = match.index ?? 0
    if (start > at) pieces.push({ text: text.slice(at, start), hit: false })
    pieces.push({ text: pick(match), hit: true })
    at = start + match[0].length
  }
  if (at < text.length) pieces.push({ text: text.slice(at), hit: false })
  return pieces
}

/**
 * **text** is bold. Quotes ("…", “…”, ”…”) keep their marks and turn lilac;
 * ==text== turns lilac without the marks. Both work inside bold.
 */
export function parseInline(text: string): InlinePart[] {
  return split(text, /\*\*(.+?)\*\*/g, (m) => m[1]).flatMap((outer) =>
    split(outer.text, /==(.+?)==|("[^"]+"|“[^”]+”|”[^”]+”)/g, (m) => m[1] ?? m[2]).map((inner) => ({
      text: inner.text,
      lilac: inner.hit,
      bold: outer.hit,
    })),
  )
}

export function Inline({ text }: { text: string }) {
  return (
    <>
      {parseInline(text).map((part, i) => {
        const shown = part.lilac ? <span className="lilac">{part.text}</span> : part.text
        return part.bold ? <strong key={i}>{shown}</strong> : <Fragment key={i}>{shown}</Fragment>
      })}
    </>
  )
}

export function Body({ body }: { body: string }) {
  return (
    <>
      {parseBody(body).map((block, i) =>
        block.type === 'p' ? (
          <p key={i}>
            <Inline text={block.text} />
          </p>
        ) : (
          <ul key={i}>
            {block.items.map((item, j) => (
              <li key={j}>
                <Inline text={item} />
              </li>
            ))}
          </ul>
        ),
      )}
    </>
  )
}

/** A `text` element inside a slide's extras or a reveal. */
export function TextBlock({ el }: { el: TextElement }) {
  return (
    <div className="text-block">
      {el.heading && (
        <h2>
          <Inline text={el.heading} />
        </h2>
      )}
      {el.body && <Body body={el.body} />}
    </div>
  )
}

/** The text region of a slide layout, with the size / bold / alignment options. */
export function SlideTextBlock({ text }: { text: SlideText }) {
  return (
    <div
      className={`slide-text text-block${text.bold ? ' bold' : ''}`}
      data-size={text.size ?? 'm'}
      data-align={text.align ?? 'left'}
    >
      {text.heading && (
        <h2>
          <Inline text={text.heading} />
        </h2>
      )}
      {text.body && <Body body={text.body} />}
    </div>
  )
}
