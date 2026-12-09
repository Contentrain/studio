/**
 * Clipboard HTML → Markdown for the Markdown editor's paste handler.
 *
 * Built for what Word (desktop / Mac / online) and Google Docs put on the
 * clipboard, not as a general HTML converter:
 * - `h1`–`h6`, Word `p.MsoTitle` / `p.MsoHeadingN` / `mso-style-name: Heading N`
 *   (also the localized "Başlık N") → `#` … `######`
 * - `b` / `strong` / `font-weight: bold|600–900` → `**`, `i` / `em` /
 *   `font-style: italic` → `*`; Google Docs' `<b style="font-weight:normal">`
 *   wrapper is NOT bold. Whitespace and flanking-breaking punctuation stay
 *   outside the markers so the result always renders.
 * - `ul` / `ol` and Word's `mso-list` paragraphs → `-` / `1.` with nesting
 * - links kept, `<br>` → hard break, tables → GFM tables, `hr` → `---`
 * - Word junk (`o:p`, comments, `<!--[if …]>` conditionals, `<style>`, `<xml>`)
 *   is dropped; images are dropped (clipboard images are local file paths).
 * - Blocks are separated by a blank line.
 *
 * Heading heuristic (documented): Word users often make subheadings by
 * bolding a short line instead of applying a Heading style. When the paste
 * has more than one block, a paragraph that is entirely bold, at most
 * {@link BOLD_HEADING_MAX_CHARS} characters and does not end in sentence
 * punctuation becomes a `##` heading.
 *
 * A one-paragraph paste comes back as inline markdown (no trailing blank
 * line), so pasting a bold phrase mid-sentence stays mid-sentence.
 */

export const BOLD_HEADING_MAX_CHARS = 80

interface Style {
  bold: boolean
  italic: boolean
  href: string | null
}

interface Run extends Style {
  text: string
}

const BLOCK_TAGS = new Set([
  'ADDRESS', 'ARTICLE', 'ASIDE', 'BLOCKQUOTE', 'BODY', 'DD', 'DIV', 'DL', 'DT', 'FIGURE', 'FOOTER',
  'H1', 'H2', 'H3', 'H4', 'H5', 'H6', 'HEADER', 'HR', 'LI', 'MAIN', 'NAV', 'OL', 'P', 'PRE',
  'SECTION', 'TABLE', 'UL',
])
const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'XML', 'META', 'LINK', 'TITLE', 'HEAD', 'IMG', 'svg', 'SVG', 'O:P', 'TEMPLATE'])

const WHITESPACE = /\s/u
const PUNCTUATION = /[\p{P}\p{S}]/u
const isSpace = (ch: string | undefined) => ch === undefined || WHITESPACE.test(ch)
const isPunct = (ch: string | undefined) => ch !== undefined && PUNCTUATION.test(ch)
const isWordChar = (ch: string | undefined) => !isSpace(ch) && !isPunct(ch)

/** Word/Google signals that make the HTML worth converting at all. */
const RICH_HTML = /<(?:h[1-6]|b|strong|i|em|ul|ol|li|a\s|table|blockquote)\b|mso-|class="?Mso|docs-internal-guid|font-weight\s*:\s*(?:bold|[6-9]00)|font-style\s*:\s*italic/i

/**
 * Whether a paste should be converted. Plain markup from code editors
 * (VS Code puts `white-space: pre` divs on the clipboard) and HTML without
 * any structure fall back to the plain-text paste.
 */
export function shouldConvertHtml(html: string) {
  if (!html.trim()) return false
  if (/white-space\s*:\s*pre/i.test(html) && !/mso-|docs-internal-guid/i.test(html)) return false
  return RICH_HTML.test(html)
}

/** Remove Word/Office junk before parsing. */
function cleanWordHtml(html: string) {
  return html
    // Word list bullets live in downlevel-revealed conditionals: keep their text in a marker span.
    .replace(/<!\[if !supportLists\]>([\s\S]*?)<!\[endif\]>/gi, '<span data-cr-list-marker="">$1</span>')
    .replace(/<!--\[if[\s\S]*?<!\[endif\]-->/gi, '')
    .replace(/<!\[if[\s\S]*?<!\[endif\]>/gi, '')
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<\/?o:p[^>]*>/gi, '')
    .replace(/<\/?[vw]:[^>]*>/gi, '')
}

function styleOf(el: Element) {
  return (el.getAttribute('style') ?? '').toLowerCase()
}

function boldFrom(el: Element, inherited: boolean) {
  const style = styleOf(el)
  const weight = /font-weight\s*:\s*([a-z0-9]+)/.exec(style)?.[1]
  if (weight) return weight === 'bold' || weight === 'bolder' || Number(weight) >= 600
  if (el.tagName === 'B' || el.tagName === 'STRONG') return true
  if (/^H[1-6]$/.test(el.tagName)) return false
  return inherited
}

function italicFrom(el: Element, inherited: boolean) {
  const style = styleOf(el)
  const fontStyle = /font-style\s*:\s*([a-z]+)/.exec(style)?.[1]
  if (fontStyle) return fontStyle === 'italic' || fontStyle === 'oblique'
  if (el.tagName === 'I' || el.tagName === 'EM') return true
  return inherited
}

/** Flatten an element's inline content into styled runs. */
function collectRuns(node: Node, style: Style, runs: Run[]) {
  if (node.nodeType === 3) {
    const text = (node.nodeValue ?? '').replace(/\s+/g, ' ')
    if (text) runs.push({ ...style, text })
    return
  }
  if (node.nodeType !== 1) return
  const el = node as Element
  const tag = el.tagName.toUpperCase()
  if (SKIP_TAGS.has(tag) || el.hasAttribute('data-cr-list-marker')) return
  if (/display\s*:\s*none|mso-hide\s*:\s*all/.test(styleOf(el))) return
  if (tag === 'BR') {
    runs.push({ ...style, bold: false, italic: false, href: null, text: '\n' })
    return
  }
  const href = tag === 'A' ? safeHref(el.getAttribute('href')) : style.href
  const next: Style = {
    bold: boldFrom(el, style.bold),
    italic: italicFrom(el, style.italic),
    href,
  }
  for (const child of Array.from(el.childNodes)) collectRuns(child, next, runs)
}

function safeHref(href: string | null) {
  if (!href) return null
  const trimmed = href.trim()
  if (/^(?:https?:|mailto:|tel:|\/|#)/i.test(trimmed)) return trimmed
  return null
}

function escapeText(text: string) {
  return text
    .replace(/\\/g, '\\\\')
    .replace(/([*`[\]<])/g, '\\$1')
    .replace(/(^|[^\p{L}\p{N}])_|_(?=[^\p{L}\p{N}]|$)/gu, m => m.replace('_', '\\_'))
}

/**
 * Wrap `inner` in `marker`, keeping whitespace and (where it would break
 * CommonMark flanking) punctuation outside. `before`/`after` are the
 * characters that will surround the result.
 */
function wrapInline(inner: string, marker: string, before: string | undefined, after: string | undefined) {
  let s = 0
  let e = inner.length
  while (s < e && isSpace(inner[s])) s++
  while (e > s && isSpace(inner[e - 1])) e--
  if (s >= e) return inner
  const lastAfter = e < inner.length ? inner[e] : after
  if (isPunct(inner[e - 1]) && isWordChar(lastAfter)) {
    let ne = e
    while (ne > s && isPunct(inner[ne - 1]) && inner[ne - 2] !== '\\') ne--
    if (ne > s) e = ne
  }
  const firstBefore = s > 0 ? inner[s - 1] : before
  if (isPunct(inner[s]) && inner[s] !== '\\' && isWordChar(firstBefore)) {
    let ns = s
    while (ns < e && isPunct(inner[ns]) && inner[ns] !== '\\') ns++
    if (ns < e) s = ns
  }
  return inner.slice(0, s) + marker + inner.slice(s, e) + marker + inner.slice(e)
}

/** Group consecutive runs by `key`, preserving order. */
function groupBy<T>(items: T[], key: (item: T) => string | boolean | null) {
  const groups: Array<{ key: string | boolean | null, items: T[] }> = []
  for (const item of items) {
    const k = key(item)
    const last = groups[groups.length - 1]
    if (last && last.key === k) last.items.push(item)
    else groups.push({ key: k, items: [item] })
  }
  return groups
}

function serializeItalic(runs: Run[]) {
  const parts = groupBy(runs, r => r.italic).map(g => ({
    italic: g.key === true,
    text: escapeText(g.items.map(r => r.text).join('')),
  }))
  return parts.map((p, i) => {
    if (!p.italic) return p.text
    return wrapInline(p.text, '*', parts[i - 1]?.text.at(-1), parts[i + 1]?.text[0])
  }).join('')
}

function serializeBold(runs: Run[]) {
  const parts = groupBy(runs, r => r.bold).map(g => ({ bold: g.key === true, text: serializeItalic(g.items) }))
  return parts.map((p, i) => {
    if (!p.bold) return p.text
    return wrapInline(p.text, '**', parts[i - 1]?.text.at(-1), parts[i + 1]?.text[0])
  }).join('')
}

/** Serialize one line of runs (no `\n` inside). */
function serializeLine(runs: Run[]) {
  return groupBy(runs, r => r.href).map((g) => {
    const inner = serializeBold(g.items)
    if (!g.key || !inner.trim()) return inner
    const lead = /^\s*/.exec(inner)![0]
    const trail = /\s*$/.exec(inner)![0]
    return `${lead}[${inner.trim()}](${String(g.key).replace(/[()\s]/g, encodeURIComponent)})${trail}`
  }).join('')
}

/** Runs → inline markdown; `<br>` becomes a backslash hard break. */
function serializeRuns(runs: Run[], hardBreak = '\\\n') {
  const lines: Run[][] = [[]]
  for (const run of runs) {
    const pieces = run.text.split('\n')
    pieces.forEach((piece, i) => {
      if (i > 0) lines.push([])
      if (piece) lines[lines.length - 1]!.push({ ...run, text: piece })
    })
  }
  return lines
    .map(line => serializeLine(line).replace(/ {2,}/g, ' ').trim())
    .filter(Boolean)
    .join(hardBreak)
}

function inlineOf(el: Element, base: Partial<Style> = {}) {
  const runs: Run[] = []
  const style: Style = {
    bold: boldFrom(el, base.bold ?? false),
    italic: italicFrom(el, base.italic ?? false),
    href: null,
  }
  for (const child of Array.from(el.childNodes)) collectRuns(child, style, runs)
  return runs
}

const plainText = (runs: Run[]) => runs.map(r => r.text).join('').replace(/\s+/g, ' ').trim()
const allBold = (runs: Run[]) => runs.some(r => r.text.trim()) && runs.every(r => !r.text.trim() || r.bold)

/** Escape characters that would turn a paragraph's start into block syntax. */
function guardBlockStart(text: string) {
  return text
    .replace(/^(#{1,6})(\s)/, '\\$1$2')
    .replace(/^>/, '\\>')
    .replace(/^([-+])(\s)/, '\\$1$2')
    .replace(/^(\d+)([.)])(\s)/, '$1\\$2$3')
}

type Block
  = | { kind: 'paragraph', text: string, boldOnly: boolean, plain: string }
    | { kind: 'heading', level: number, text: string }
    | { kind: 'list', lines: string[] }
    | { kind: 'raw', text: string }

function headingLevelOf(el: Element): number | null {
  const tag = el.tagName.toUpperCase()
  const h = /^H([1-6])$/.exec(tag)
  if (h) return Number(h[1])
  const cls = el.getAttribute('class') ?? ''
  if (/\bMsoTitle\b/i.test(cls)) return 1
  if (/\bMsoSubtitle\b/i.test(cls)) return 2
  const clsHeading = /\bMsoHeading(\d)\b/i.exec(cls)
  if (clsHeading) return Math.min(Number(clsHeading[1]), 6)
  const styleName = /mso-style-name\s*:\s*["']?([^;"']+)/i.exec(el.getAttribute('style') ?? '')?.[1]
  const named = styleName && /(?:heading|başlık|baslik|überschrift|titre|título|titolo|kop)\s*(\d)/i.exec(styleName)
  if (named) return Math.min(Number(named[1]), 6)
  return null
}

/** Word list paragraph: `style="mso-list:l0 level2 lfo1"`. */
function wordListInfo(el: Element): { level: number, ordered: boolean } | null {
  const style = el.getAttribute('style') ?? ''
  const cls = el.getAttribute('class') ?? ''
  const mso = /mso-list\s*:\s*l\d+\s+level(\d+)/i.exec(style)
  if (!mso && !/\bMsoListParagraph/i.test(cls)) return null
  if (!mso && !el.querySelector('[data-cr-list-marker]')) return null
  const level = mso ? Number(mso[1]) : 1
  const marker = el.querySelector('[data-cr-list-marker]')?.textContent?.replace(/\s+/g, ' ').trim() ?? ''
  const ordered = /^(?:\d+|[a-z]|[ivxlc]+)[.)]$/i.test(marker)
  return { level: Math.max(1, level), ordered }
}

function listLines(list: Element, depth: number): string[] {
  const ordered = list.tagName.toUpperCase() === 'OL'
  const start = Number(list.getAttribute('start') ?? '1') || 1
  const lines: string[] = []
  let n = start
  for (const item of Array.from(list.children)) {
    if (item.tagName.toUpperCase() !== 'LI') {
      if (/^(?:UL|OL)$/i.test(item.tagName)) lines.push(...listLines(item, depth + 1))
      continue
    }
    const marker = ordered ? `${n++}.` : '-'
    const indent = '  '.repeat(depth) + (depth > 0 && ordered ? ' ' : '')
    const inlineRuns: Run[] = []
    const nested: Element[] = []
    const style: Style = { bold: boldFrom(item, false), italic: italicFrom(item, false), href: null }
    for (const child of Array.from(item.childNodes)) {
      if (child.nodeType === 1 && /^(?:UL|OL)$/i.test((child as Element).tagName)) nested.push(child as Element)
      else if (child.nodeType === 1 && /^P$/i.test((child as Element).tagName)) {
        for (const c of Array.from(child.childNodes)) collectRuns(c, { ...style, bold: boldFrom(child as Element, style.bold) }, inlineRuns)
      }
      else collectRuns(child, style, inlineRuns)
    }
    const text = serializeRuns(inlineRuns, ' ')
    if (text) lines.push(`${indent}${marker} ${text}`)
    for (const sub of nested) lines.push(...listLines(sub, depth + 1))
  }
  return lines
}

function tableMarkdown(table: Element) {
  const rows = Array.from(table.querySelectorAll('tr'))
    .map(tr => Array.from(tr.children)
      .filter(c => /^T[DH]$/i.test(c.tagName))
      .map(cell => serializeRuns(inlineOf(cell), ' ').replace(/\|/g, '\\|') || ' '))
    .filter(r => r.length > 0)
  if (rows.length === 0) return ''
  const width = Math.max(...rows.map(r => r.length))
  const pad = (r: string[]) => [...r, ...Array.from({ length: width - r.length }, () => ' ')]
  const line = (r: string[]) => `| ${pad(r).join(' | ')} |`
  const [head, ...body] = rows
  return [line(head!), `| ${Array.from({ length: width }, () => '---').join(' | ')} |`, ...body.map(line)].join('\n')
}

function hasBlockChild(el: Element) {
  return Array.from(el.children).some(c => BLOCK_TAGS.has(c.tagName.toUpperCase()))
}

/** Walk the body and collect blocks. Word list paragraphs are merged into one list. */
function collectBlocks(root: Element, blocks: Block[]) {
  let wordList: { lines: string[], counters: number[] } | null = null
  const flushWordList = () => {
    if (wordList && wordList.lines.length) blocks.push({ kind: 'list', lines: wordList.lines })
    wordList = null
  }
  let pendingInline: Run[] = []
  const flushInline = () => {
    const text = serializeRuns(pendingInline)
    if (text) {
      blocks.push({ kind: 'paragraph', text: guardBlockStart(text), boldOnly: allBold(pendingInline), plain: plainText(pendingInline) })
    }
    pendingInline = []
  }

  for (const node of Array.from(root.childNodes)) {
    if (node.nodeType !== 1) {
      if (node.nodeType === 3) collectRuns(node, { bold: false, italic: false, href: null }, pendingInline)
      continue
    }
    const el = node as Element
    const tag = el.tagName.toUpperCase()
    if (SKIP_TAGS.has(tag)) continue

    if (!BLOCK_TAGS.has(tag) && !hasBlockChild(el)) {
      collectRuns(el, { bold: false, italic: false, href: null }, pendingInline)
      continue
    }
    flushInline()

    const listInfo = tag === 'P' ? wordListInfo(el) : null
    if (listInfo) {
      wordList ??= { lines: [], counters: [] }
      const { level, ordered } = listInfo
      wordList.counters.length = level
      wordList.counters[level - 1] = (wordList.counters[level - 1] ?? 0) + 1
      const marker = ordered ? `${wordList.counters[level - 1]}.` : '-'
      const indent = '  '.repeat(level - 1) + (level > 1 && ordered ? ' ' : '')
      const text = serializeRuns(inlineOf(el), ' ')
      if (text) wordList.lines.push(`${indent}${marker} ${text}`)
      continue
    }
    flushWordList()

    const level = headingLevelOf(el)
    if (level) {
      const text = serializeRuns(inlineOf(el), ' ')
      if (text) blocks.push({ kind: 'heading', level, text })
      continue
    }

    switch (tag) {
      case 'UL':
      case 'OL': {
        const lines = listLines(el, 0)
        if (lines.length) blocks.push({ kind: 'list', lines })
        break
      }
      case 'TABLE': {
        const text = tableMarkdown(el)
        if (text) blocks.push({ kind: 'raw', text })
        break
      }
      case 'HR':
        blocks.push({ kind: 'raw', text: '---' })
        break
      case 'PRE': {
        const code = (el.textContent ?? '').replace(/\n$/, '')
        if (code.trim()) blocks.push({ kind: 'raw', text: `\`\`\`\n${code}\n\`\`\`` })
        break
      }
      case 'BLOCKQUOTE': {
        const inner: Block[] = []
        collectBlocks(el, inner)
        const text = renderBlocks(inner, false)
        if (text) blocks.push({ kind: 'raw', text: text.split('\n').map(l => (l ? `> ${l}` : '>')).join('\n') })
        break
      }
      default:
        if (hasBlockChild(el)) {
          collectBlocks(el, blocks)
        }
        else {
          const runs = inlineOf(el)
          const text = serializeRuns(runs)
          if (text) blocks.push({ kind: 'paragraph', text: guardBlockStart(text), boldOnly: allBold(runs), plain: plainText(runs) })
        }
    }
  }
  flushInline()
  flushWordList()
}

const SENTENCE_END = /[.!?:;,…。]$/u

/** The documented bold-line → `##` heading heuristic. */
function looksLikeBoldHeading(block: Extract<Block, { kind: 'paragraph' }>) {
  return block.boldOnly
    && !block.text.includes('\\\n')
    && block.plain.length > 0
    && block.plain.length <= BOLD_HEADING_MAX_CHARS
    && !SENTENCE_END.test(block.plain)
}

function renderBlocks(blocks: Block[], headingHeuristic: boolean) {
  return blocks.map((b) => {
    switch (b.kind) {
      case 'heading': return `${'#'.repeat(b.level)} ${b.text.replace(/\\\n/g, ' ')}`
      case 'list': return b.lines.join('\n')
      case 'raw': return b.text
      case 'paragraph':
        if (headingHeuristic && looksLikeBoldHeading(b)) return `## ${escapeText(b.plain)}`
        return b.text
    }
    return ''
  }).filter(Boolean).join('\n\n')
}

/**
 * Convert clipboard HTML to markdown. Returns '' when nothing usable is
 * left (the caller then falls back to the plain-text paste).
 */
export function htmlToMarkdown(html: string, parser: DOMParser = new DOMParser()): string {
  const doc = parser.parseFromString(cleanWordHtml(html), 'text/html')
  const blocks: Block[] = []
  collectBlocks(doc.body, blocks)
  if (blocks.length === 0) return ''
  // One paragraph = an inline paste: no heading heuristic, no block syntax.
  if (blocks.length === 1 && blocks[0]!.kind === 'paragraph') return blocks[0]!.text
  return renderBlocks(blocks, true)
}

/**
 * Pad a multi-block paste with the newlines it needs to stay separate
 * blocks from the text around the caret (`before` / `after`). An inline
 * paste (one paragraph) is returned unchanged.
 */
export function padBlockPaste(markdown: string, before: string, after: string) {
  const isBlock = markdown.includes('\n') || /^(?:#{1,6} |- |\d+\. |\| |> |---$)/.test(markdown)
  if (!isBlock) return markdown
  const need = (edge: string) => (edge.endsWith('\n\n') ? 0 : edge.endsWith('\n') ? 1 : 2)
  const lead = before.length === 0 ? '' : '\n'.repeat(need(before))
  const afterReversed = [...after.slice(0, 2)].reverse().join('')
  const trail = after.length === 0 ? '' : '\n'.repeat(need(afterReversed))
  return lead + markdown + trail
}
