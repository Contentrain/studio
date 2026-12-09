import { marked } from 'marked'
import { describe, expect, it } from 'vitest'
import {
  applyTextEdit,
  blockEdit,
  linkEdit,
  prefixLinesEdit,
  wrapSelection,
} from '../../app/utils/markdown-format'

/** Select `needle` in `value` and wrap it; returns the new value + selection text. */
function wrapNeedle(value: string, needle: string, marker = '**') {
  const s = value.indexOf(needle)
  if (s < 0) throw new Error(`needle not found: ${needle}`)
  const edit = wrapSelection(value, s, s + needle.length, marker)
  const next = applyTextEdit(value, edit)
  return { next, edit, selected: next.slice(edit.selStart, edit.selEnd) }
}

/** marked follows the same CommonMark flanking rules as markdown-it on the live site. */
const render = (src: string) => marked.parseInline(src, { async: false }) as string
const renderBlock = (src: string) => marked.parse(src, { async: false }) as string

describe('wrapSelection', () => {
  it('wraps a plain selection and keeps it selected', () => {
    const { next, selected } = wrapNeedle('make this bold now', 'this bold')
    expect(next).toBe('make **this bold** now')
    expect(selected).toBe('this bold')
  })

  it('moves a trailing space outside the markers', () => {
    const { next } = wrapNeedle('Merhaba Dünya bugün', 'Merhaba Dünya ')
    expect(next).toBe('**Merhaba Dünya** bugün')
    expect(render(next)).toContain('<strong>Merhaba Dünya</strong>')
  })

  it('moves leading and trailing whitespace outside (prod case "**… başlattı. **")', () => {
    const value = 'Şirket yeni projeyi başlattı. Sonra devam etti.'
    const { next } = wrapNeedle(value, ' yeni projeyi başlattı. ')
    expect(next).toBe('Şirket **yeni projeyi başlattı.** Sonra devam etti.')
    expect(render(next)).toContain('<strong>yeni projeyi başlattı.</strong>')
  })

  it('moves punctuation out when a word follows (prod case "Geri Dönüt:**")', () => {
    const { next } = wrapNeedle('Geri Dönüt:metin burada', 'Geri Dönüt:')
    expect(next).toBe('**Geri Dönüt**:metin burada')
    expect(render(next)).toContain('<strong>Geri Dönüt</strong>')
  })

  it('keeps ending punctuation inside when followed by a space', () => {
    const { next } = wrapNeedle('Not: bunu oku', 'Not:')
    expect(next).toBe('**Not:** bunu oku')
    expect(render(next)).toContain('<strong>Not:</strong>')
  })

  it('moves leading punctuation out when a word precedes it', () => {
    const { next } = wrapNeedle('abc(def) ghi', '(def)')
    expect(render(next)).toContain('<strong>')
  })

  it('wraps a selection across paragraphs per paragraph', () => {
    const value = 'First paragraph here.\n\nSecond one.'
    const edit = wrapSelection(value, 0, value.length, '**')
    const next = applyTextEdit(value, edit)
    expect(next).toBe('**First paragraph here.**\n\n**Second one.**')
    const html = renderBlock(next)
    expect(html).not.toContain('**')
    expect(html.match(/<strong>/g)).toHaveLength(2)
  })

  it('keeps list and heading prefixes outside the markers', () => {
    const value = '- one\n- two \n## Title'
    const edit = wrapSelection(value, 0, value.length, '**')
    expect(applyTextEdit(value, edit)).toBe('- **one**\n- **two** \n## **Title**')
  })

  it('inserts an empty pair with the caret between them', () => {
    const value = 'abc'
    const edit = wrapSelection(value, 1, 1, '**')
    expect(applyTextEdit(value, edit)).toBe('a****bc')
    expect(edit.selStart).toBe(3)
    expect(edit.selEnd).toBe(3)
  })

  it('treats a whitespace-only selection as empty', () => {
    const value = 'a   b'
    const edit = wrapSelection(value, 1, 4, '*')
    expect(applyTextEdit(value, edit)).toBe('a   **b')
    expect(edit.selStart).toBe(edit.selEnd)
  })

  it('unwraps when the markers surround the selection (toggle)', () => {
    const value = 'make **bold** now'
    const s = value.indexOf('bold')
    const edit = wrapSelection(value, s, s + 4, '**')
    const next = applyTextEdit(value, edit)
    expect(next).toBe('make bold now')
    expect(next.slice(edit.selStart, edit.selEnd)).toBe('bold')
  })

  it('unwraps when the markers are inside the selection', () => {
    const { next } = wrapNeedle('make **bold** now', '**bold**')
    expect(next).toBe('make bold now')
  })

  it('italic inside bold adds italic instead of stripping bold', () => {
    const value = 'make **bold** now'
    const s = value.indexOf('bold')
    expect(applyTextEdit(value, wrapSelection(value, s, s + 4, '*'))).toBe('make ***bold*** now')
  })

  it('italic toggles off inside bold+italic', () => {
    const value = 'make ***bold*** now'
    const s = value.indexOf('bold')
    expect(applyTextEdit(value, wrapSelection(value, s, s + 4, '*'))).toBe('make **bold** now')
  })

  it('applies the same trimming to italic and strikethrough', () => {
    expect(wrapNeedle('a word here', 'word ', '*').next).toBe('a *word* here')
    expect(wrapNeedle('a word here', ' word', '~~').next).toBe('a ~~word~~ here')
  })

  it('does not move punctuation out of an inline code span', () => {
    expect(wrapNeedle('call fn() now', 'fn()', '`').next).toBe('call `fn()` now')
  })

  it('never leaves literal asterisks for edge-whitespace selections', () => {
    const cases: Array<[string, string]> = [
      ['Merhaba Dünya bugün', ' Dünya '],
      ['Bitti. Yeni cümle.', 'Bitti. '],
      ['Başlık:devamı', 'Başlık:'],
      ['tab\there', 'tab\t'],
    ]
    for (const [value, needle] of cases) {
      const { next } = wrapNeedle(value, needle)
      expect(render(next), `${value} / ${JSON.stringify(needle)}`).not.toContain('**')
    }
  })
})

describe('line and insert edits', () => {
  it('prefixes every touched line', () => {
    const value = 'a\nb\nc'
    const edit = prefixLinesEdit(value, 2, 3, '- ')
    expect(applyTextEdit(value, edit)).toBe('a\n- b\nc')
  })

  it('builds a link and selects the url placeholder', () => {
    const value = 'see docs'
    const edit = linkEdit(value, 4, 8)
    const next = applyTextEdit(value, edit)
    expect(next).toBe('see [docs](url)')
    expect(next.slice(edit.selStart, edit.selEnd)).toBe('url')
  })

  it('builds an image with alt placeholder', () => {
    const edit = linkEdit('', 0, 0, true)
    const next = applyTextEdit('', edit)
    expect(next).toBe('![alt](url)')
    expect(next.slice(edit.selStart, edit.selEnd)).toBe('url')
  })

  it('puts a block on its own line', () => {
    const edit = blockEdit('text', 4, '```\n\n```\n', 4)
    expect(applyTextEdit('text', edit)).toBe('text\n```\n\n```\n')
    expect(edit.selStart).toBe(9)
  })
})
