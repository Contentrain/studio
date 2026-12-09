// @vitest-environment jsdom
//
// DOMParser is needed; the converter has no Nuxt runtime dependencies.
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { marked } from 'marked'
import { describe, expect, it } from 'vitest'
import { BOLD_HEADING_MAX_CHARS, htmlToMarkdown, padBlockPaste, shouldConvertHtml } from '../../app/utils/html-to-markdown'

const fixture = (name: string) =>
  readFileSync(join(process.cwd(), 'tests/fixtures/clipboard', name), 'utf8')

const render = (md: string) => marked.parse(md, { async: false }) as string

describe('htmlToMarkdown — Word desktop clipboard', () => {
  const html = fixture('word-desktop.html')
  const md = htmlToMarkdown(html)

  it('is recognised as convertible', () => {
    expect(shouldConvertHtml(html)).toBe(true)
  })

  it('produces the expected markdown', () => {
    expect(md).toBe([
      '# Yeni Ürün Lansmanı',
      'Şirketimiz bu yıl **yeni bir proje** başlattı. Detaylar için [duyuruyu okuyun](https://example.com/duyuru).',
      '## Neden Önemli?',
      '**Geri Dönüt**:müşterilerden gelen yorumlar *çok olumlu*.',
      '- Daha hızlı teslimat\n  - Aynı gün kargo\n- Daha düşük fiyat',
      '## Sonraki Adımlar',
      '1. Planı onayla\n2. Ekibi bilgilendir',
      'Bu cümle **kalın değil** ama bitiyor.',
    ].join('\n\n'))
  })

  it('leaves no Word junk behind', () => {
    expect(md).not.toMatch(/o:p|mso-|StartFragment|&nbsp;|·|Calibri/)
  })

  it('renders without literal asterisks', () => {
    const out = render(md)
    expect(out).not.toContain('**')
    expect(out).toContain('<strong>Geri Dönüt</strong>')
    expect(out).toContain('<strong>yeni bir proje</strong>')
    expect(out).toContain('<h2>Sonraki Adımlar</h2>')
    expect(out).toContain('<ol>')
  })
})

describe('htmlToMarkdown — Word for Mac, localized style names', () => {
  const md = htmlToMarkdown(fixture('word-mac-localized.html'))

  it('maps MsoTitle and "Başlık N" styles to headings and trims bold', () => {
    expect(md).toBe([
      '# Yıllık Rapor',
      '### Özet Bölümü',
      '**Merhaba Dünya** bugün güzel.',
      'İkinci paragraf.',
    ].join('\n\n'))
  })
})

describe('htmlToMarkdown — Google Docs clipboard', () => {
  const html = fixture('google-docs.html')
  const md = htmlToMarkdown(html)

  it('converts despite white-space:pre spans (docs-internal-guid wins)', () => {
    expect(shouldConvertHtml(html)).toBe(true)
  })

  it('does not treat the font-weight:normal <b> wrapper as bold', () => {
    expect(md).toBe([
      '# Blog Başlığı',
      'Bu bir **önemli** cümle ve [bir bağlantı](https://contentrain.io).',
      '## Alt Başlık Gibi Kalın Satır',
      '- Birinci madde\n- **İkinci** madde',
      '1. Adım bir\n2. Adım iki',
    ].join('\n\n'))
  })
})

describe('htmlToMarkdown — rules', () => {
  it('keeps a one-paragraph paste inline (no heading heuristic)', () => {
    expect(htmlToMarkdown('<p><b>Kısa kalın</b></p>')).toBe('**Kısa kalın**')
    expect(htmlToMarkdown('<span>bir <strong>kelime</strong></span>')).toBe('bir **kelime**')
  })

  it('applies the bold-line heading heuristic only to short lines without ending punctuation', () => {
    const long = 'A'.repeat(BOLD_HEADING_MAX_CHARS + 1)
    const md = htmlToMarkdown(`<p><b>Başlık</b></p><p><b>Bitti.</b></p><p><b>${long}</b></p><p>metin</p>`)
    expect(md).toBe(`## Başlık\n\n**Bitti.**\n\n**${long}**\n\nmetin`)
  })

  it('does not apply the heuristic to a partly bold paragraph', () => {
    expect(htmlToMarkdown('<p><b>Kalın</b> değil</p><p>x</p>')).toBe('**Kalın** değil\n\nx')
  })

  it('maps h1–h3 and nested HTML lists', () => {
    const md = htmlToMarkdown('<h1>A</h1><h2>B</h2><h3>C</h3><ul><li>x<ul><li>y</li></ul></li></ul><ol start="3"><li>z</li></ol>')
    expect(md).toBe('# A\n\n## B\n\n### C\n\n- x\n  - y\n\n3. z')
  })

  it('escapes markdown characters in plain text and guards block starts', () => {
    expect(htmlToMarkdown('<p>2 * 3 = [6]</p><p># not a heading</p><p>1. not a list</p>'))
      .toBe('2 \\* 3 = \\[6\\]\n\n\\# not a heading\n\n1\\. not a list')
  })

  it('drops unsafe links but keeps their text', () => {
    expect(htmlToMarkdown('<p><a href="javascript:alert(1)">tıkla</a></p>')).toBe('tıkla')
  })

  it('turns <br> into a hard break inside a paragraph', () => {
    expect(htmlToMarkdown('<p>satır bir<br>satır iki</p><p>x</p>')).toBe('satır bir\\\nsatır iki\n\nx')
  })

  it('converts a simple table', () => {
    expect(htmlToMarkdown('<table><tr><td><b>Ad</b></td><td>Fiyat</td></tr><tr><td>A</td><td>$5</td></tr></table>'))
      .toBe('| **Ad** | Fiyat |\n| --- | --- |\n| A | $5 |')
  })

  it('returns empty for HTML without text', () => {
    expect(htmlToMarkdown('<p><o:p>&nbsp;</o:p></p><!-- x -->')).toBe('')
  })
})

describe('shouldConvertHtml', () => {
  it('skips code-editor HTML (VS Code) so raw markdown pastes stay raw', () => {
    const vscode = '<meta charset="utf-8"><div style="color: #d4d4d4;font-family: Menlo;white-space: pre;"><div><span style="color: #569cd6;">## Title</span></div><div><span>**bold**</span></div></div>'
    expect(shouldConvertHtml(vscode)).toBe(false)
  })

  it('skips HTML without any structure', () => {
    expect(shouldConvertHtml('<meta charset="utf-8"><span>plain words</span>')).toBe(false)
    expect(shouldConvertHtml('')).toBe(false)
  })
})

describe('padBlockPaste', () => {
  it('separates a multi-block paste from the surrounding text', () => {
    expect(padBlockPaste('# A\n\nb', 'text', 'more')).toBe('\n\n# A\n\nb\n\n')
    expect(padBlockPaste('# A\n\nb', 'text\n', '\nmore')).toBe('\n# A\n\nb\n')
    expect(padBlockPaste('# A\n\nb', 'text\n\n', '\n\nmore')).toBe('# A\n\nb')
    expect(padBlockPaste('# A\n\nb', '', '')).toBe('# A\n\nb')
  })

  it('leaves an inline paste alone', () => {
    expect(padBlockPaste('**bold**', 'a ', ' b')).toBe('**bold**')
  })

  it('pads a single heading or list', () => {
    expect(padBlockPaste('## H', 'a', '')).toBe('\n\n## H')
    expect(padBlockPaste('- x', 'a\n\n', 'b')).toBe('- x\n\n')
  })
})
