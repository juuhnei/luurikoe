import type { DeckElement } from '../content/types'
import { TextBlock } from './TextBlock'
import { ImageBlock } from './ImageBlock'
import { Reveal } from './Reveal'
import { ExternalLink } from './ExternalLink'
import { ChoiceQuestion } from './ChoiceQuestion'
import { TextQuestion } from './TextQuestion'
import { SummaryView } from './SummaryView'

export function ElementRenderer({ el, screenId }: { el: DeckElement; screenId: string }) {
  switch (el.type) {
    case 'text':
      return <TextBlock el={el} />
    case 'image':
      return <ImageBlock el={el} />
    case 'reveal':
      return <Reveal el={el} screenId={screenId} />
    case 'link':
      return <ExternalLink el={el} />
    case 'choice-question':
      return <ChoiceQuestion el={el} screenId={screenId} />
    case 'text-question':
      return <TextQuestion el={el} screenId={screenId} />
    case 'summary':
      return <SummaryView el={el} />
  }
}
