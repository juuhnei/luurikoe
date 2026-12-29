import { describe, expect, it } from 'vitest'
import { parseBody, parseInline } from './TextBlock'

describe('parseBody', () => {
  it('turns lines into paragraphs and "- " lines into one bullet list', () => {
    expect(parseBody('Eka\n\n- yksi\n- kaksi\r\n* kolme\nToka')).toEqual([
      { type: 'p', text: 'Eka' },
      { type: 'ul', items: ['yksi', 'kaksi', 'kolme'] },
      { type: 'p', text: 'Toka' },
    ])
  })

  it('ignores blank lines and keeps a lone dash as text', () => {
    expect(parseBody('  \n-\n')).toEqual([{ type: 'p', text: '-' }])
    expect(parseBody('')).toEqual([])
  })
})

describe('parseInline', () => {
  const plain = (text: string) => ({ text, lilac: false, bold: false })

  it('colours quotes with their marks and ==text== without the marks', () => {
    expect(parseInline('Hän sanoi "moi" ja ==tärkeä== asia')).toEqual([
      plain('Hän sanoi '),
      { text: '"moi"', lilac: true, bold: false },
      plain(' ja '),
      { text: 'tärkeä', lilac: true, bold: false },
      plain(' asia'),
    ])
    expect(parseInline('”Vertailu on ilon varas.”')).toEqual([
      { text: '”Vertailu on ilon varas.”', lilac: true, bold: false },
    ])
  })

  it('makes **text** bold, also around a lilac quote', () => {
    expect(parseInline('Tämä on **tärkeää "nyt"** ok')).toEqual([
      plain('Tämä on '),
      { text: 'tärkeää ', lilac: false, bold: true },
      { text: '"nyt"', lilac: true, bold: true },
      plain(' ok'),
    ])
  })

  it('leaves plain text, an unclosed quote and lone ** alone', () => {
    expect(parseInline('Tavallinen "teksti')).toEqual([plain('Tavallinen "teksti')])
    expect(parseInline('2 ** 3')).toEqual([plain('2 ** 3')])
    expect(parseInline('')).toEqual([])
  })
})
