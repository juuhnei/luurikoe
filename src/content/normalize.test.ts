import { describe, expect, it } from 'vitest'
import { normalizeDeck, normalizeScreen, normalizeSection } from './normalize'

describe('normalizeScreen', () => {
  it('orders keys, trims strings and fills in the text defaults', () => {
    const out = normalizeScreen({
      extras: [],
      image: { src: ' /images/k.png ', alt: ' Kuva ' },
      text: { body: '  Moi  ', heading: '' },
      logo: true,
      advance: 'button',
      layout: 'image-left',
      id: ' dia ',
    })
    expect(JSON.stringify(out)).toBe(
      JSON.stringify({
        id: 'dia',
        layout: 'image-left',
        advance: 'button',
        logo: true,
        text: { body: 'Moi', size: 'm', bold: false, align: 'left' },
        image: { src: '/images/k.png', alt: 'Kuva' },
      }),
    )
  })

  it('drops empty text, false logo and the image of a text-only layout', () => {
    expect(
      normalizeScreen({
        id: 'a',
        layout: 'text',
        advance: 'button',
        logo: false,
        text: { heading: '  ', body: '' },
        image: { src: '/images/k.png', alt: '' },
      }),
    ).toEqual({ id: 'a', layout: 'text', advance: 'button' })
  })

  it('keeps extras untouched', () => {
    const extras = [{ type: 'summary' as const }]
    const out = normalizeScreen({ id: 'a', layout: 'text', advance: 'button', extras })
    expect(out.extras).toBe(extras)
  })
})

describe('normalizeSection / normalizeDeck', () => {
  it('trims, drops empty optional fields and keeps a stable key order', () => {
    const section = normalizeSection({
      screens: [{ id: 'x', layout: 'text', advance: 'button' }],
      icon: ' ',
      description: ' Kuvaus ',
      title: ' Aika ',
      id: ' aika ',
    })
    expect(JSON.stringify(section)).toBe(
      JSON.stringify({
        id: 'aika',
        title: 'Aika',
        kind: 'study',
        description: 'Kuvaus',
        screens: [{ id: 'x', layout: 'text', advance: 'button' }],
      }),
    )
    expect(JSON.stringify(normalizeDeck({ title: ' Luurikoe ', intro: '  ', sections: [] }))).toBe(
      JSON.stringify({ title: 'Luurikoe', sections: [] }),
    )
    expect(normalizeDeck({ title: 'L', intro: ' Hei ', sections: [] }).intro).toBe('Hei')
    expect(normalizeSection({ id: 'k', title: 'Koe', kind: 'exam', screens: [] }).kind).toBe('exam')
  })
})
