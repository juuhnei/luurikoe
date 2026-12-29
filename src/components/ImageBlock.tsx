import type { ImageElement } from '../content/types'

export function ImageBlock({ el }: { el: ImageElement }) {
  return <img className="image-block" src={el.src} alt={el.alt} />
}
