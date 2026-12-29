import type { Screen } from '../content/types'
import { ElementRenderer } from './ElementRenderer'
import { Logo } from './Logo'
import { SlideTextBlock } from './TextBlock'

/**
 * Renders one slide: the layout (text + image), the interactive extras
 * underneath and the optional logo. Used by the presentation and, for the
 * live preview, by the editor.
 */
export function Slide({ screen }: { screen: Screen }) {
  const text = screen.text
  const hasText = Boolean(text && (text.heading || text.body))
  const wantsImage = screen.layout !== 'text'
  const image = wantsImage ? screen.image : undefined
  const extras = screen.extras ?? []

  return (
    <div className={`slide${screen.logo ? ' has-logo' : ''}`}>
      {(hasText || wantsImage) && (
        <div className={`slide-stage${hasText ? '' : ' no-text'}`} data-layout={screen.layout}>
          {hasText && text && <SlideTextBlock text={text} />}
          {wantsImage &&
            (image?.src ? (
              <img className="slide-image" src={image.src} alt={image.alt} />
            ) : (
              <div className="slide-image-placeholder">Kuva puuttuu</div>
            ))}
        </div>
      )}
      {extras.length > 0 && (
        <div className="slide-extras">
          {extras.map((el, i) => (
            <ElementRenderer key={i} el={el} screenId={screen.id} />
          ))}
        </div>
      )}
      {screen.logo && <Logo />}
    </div>
  )
}
