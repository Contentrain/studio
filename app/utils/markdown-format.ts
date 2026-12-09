/**
 * Pure text edits behind the Markdown editor toolbar.
 *
 * Every helper returns a {@link TextEdit}: replace `value.slice(start, end)`
 * with `text`, then select `selStart … selEnd` (offsets in the NEW value).
 * The component applies the edit in place on the textarea, so the caret,
 * the scroll position and the browser undo stack all survive.
 */
export interface TextEdit {
  start: number
  end: number
  text: string
  selStart: number
  selEnd: number
}

/** Block-level prefixes that must stay outside inline markers. */
const BLOCK_PREFIX = /^(?:[ \t]*(?:[-*+][ \t]+|\d+[.)][ \t]+|#{1,6}[ \t]+|>[ \t]?))*/

const WHITESPACE = /\s/u
/** CommonMark "punctuation": ASCII punctuation plus Unicode P and S classes. */
const PUNCTUATION = /[\p{P}\p{S}]/u

const isSpace = (ch: string | undefined) => ch === undefined || WHITESPACE.test(ch)
const isPunct = (ch: string | undefined) => ch !== undefined && PUNCTUATION.test(ch)
/** A character that is neither whitespace nor punctuation (letter, digit…). */
const isWordChar = (ch: string | undefined) => !isSpace(ch) && !isPunct(ch)

/** Length of the run of `ch` ending right before `pos`. */
function runBefore(value: string, pos: number, ch: string) {
  let n = 0
  while (pos - n - 1 >= 0 && value[pos - n - 1] === ch) n++
  return n
}

/** Length of the run of `ch` starting at `pos`. */
function runAfter(value: string, pos: number, ch: string) {
  let n = 0
  while (value[pos + n] === ch) n++
  return n
}

/**
 * Whether a run of `run` copies of the marker's character carries `marker`.
 * `*` and `**` share a character: a run of 2 is bold only, 3 is both.
 */
function runHasMarker(run: number, marker: string) {
  if (marker === '*') return run === 1 || run >= 3
  return run >= marker.length
}

/** Whether markers are allowed to move punctuation out (not for code spans). */
const isEmphasis = (marker: string) => marker !== '`'

interface Segment {
  /** Core text bounds (absolute offsets in the old value). */
  start: number
  end: number
}

/**
 * Shrink `[start, end)` to the part that can be wrapped so CommonMark /
 * markdown-it still parse the markers as emphasis:
 * - leading block prefixes (`- `, `1. `, `## `, `> `) stay outside,
 * - leading/trailing whitespace stays outside (`** text **` is literal),
 * - punctuation moves outside when it would sit between the marker and a
 *   word character (`**Note:**text` is literal, `**Note**:text` is bold).
 * Returns null when nothing wrappable is left.
 */
function coreOf(value: string, start: number, end: number, atLineStart: boolean, marker: string): Segment | null {
  let s = start
  let e = end
  if (atLineStart) {
    const prefix = BLOCK_PREFIX.exec(value.slice(s, e))
    if (prefix) s += prefix[0].length
  }
  while (s < e && isSpace(value[s])) s++
  while (e > s && isSpace(value[e - 1])) e--
  if (s >= e) return null

  if (isEmphasis(marker)) {
    // Closing marker: preceded by punctuation AND followed by a word char → not right-flanking.
    if (isPunct(value[e - 1]) && isWordChar(value[e])) {
      let ne = e
      while (ne > s && isPunct(value[ne - 1])) ne--
      if (ne > s) e = ne
    }
    // Opening marker: followed by punctuation AND preceded by a word char → not left-flanking.
    if (isPunct(value[s]) && isWordChar(value[s - 1])) {
      let ns = s
      while (ns < e && isPunct(value[ns])) ns++
      if (ns < e) s = ns
    }
  }
  return { start: s, end: e }
}

/** Split `[start, end)` into per-line wrappable cores. */
function segmentsOf(value: string, start: number, end: number, marker: string): Segment[] {
  const out: Segment[] = []
  let lineStart = start
  while (lineStart <= end) {
    const nl = value.indexOf('\n', lineStart)
    const lineEnd = nl === -1 || nl > end ? end : nl
    const atLineStart = lineStart === 0 || value[lineStart - 1] === '\n'
    const core = coreOf(value, lineStart, lineEnd, atLineStart, marker)
    if (core) out.push(core)
    if (lineEnd === end) break
    lineStart = lineEnd + 1
  }
  return out
}

/** Edit that removes `marker` from around (or inside the ends of) one segment, or null. */
function unwrapEdit(value: string, seg: Segment, marker: string): TextEdit | null {
  const ch = marker[0]!
  const m = marker.length
  // Markers sit just outside the selection: **|bold|**
  if (
    runHasMarker(runBefore(value, seg.start, ch), marker)
    && runHasMarker(runAfter(value, seg.end, ch), marker)
  ) {
    const inner = value.slice(seg.start, seg.end)
    return {
      start: seg.start - m,
      end: seg.end + m,
      text: inner,
      selStart: seg.start - m,
      selEnd: seg.start - m + inner.length,
    }
  }
  // Markers are part of the selection: |**bold**|
  const core = value.slice(seg.start, seg.end)
  if (
    core.length > 2 * m
    && runHasMarker(runAfter(core, 0, ch), marker)
    && runHasMarker(runBefore(core, core.length, ch), marker)
  ) {
    const inner = core.slice(m, core.length - m)
    return {
      start: seg.start,
      end: seg.end,
      text: inner,
      selStart: seg.start,
      selEnd: seg.start + inner.length,
    }
  }
  return null
}

/**
 * Wrap the selection in `marker` (bold `**`, italic `*`, strike `~~`,
 * code `` ` ``) so the result always renders:
 * - empty selection → `marker marker` with the caret between them,
 * - whitespace / punctuation at the edges stays outside the markers,
 * - a selection over several lines or paragraphs is wrapped per line,
 *   keeping list / heading / quote prefixes outside,
 * - an already wrapped single-line selection is unwrapped (toggle).
 */
export function wrapSelection(value: string, selStart: number, selEnd: number, marker: string, suffix = marker): TextEdit {
  const s = Math.min(selStart, selEnd)
  const e = Math.max(selStart, selEnd)
  const segments = s === e ? [] : segmentsOf(value, s, e, marker)

  if (segments.length === 0) {
    // Nothing wrappable selected: insert an empty pair at the caret.
    const caret = s === e ? s : e
    return { start: caret, end: caret, text: marker + suffix, selStart: caret + marker.length, selEnd: caret + marker.length }
  }

  if (segments.length === 1 && suffix === marker) {
    const unwrap = unwrapEdit(value, segments[0]!, marker)
    if (unwrap) return unwrap
  }

  // Rebuild [first.start, last.end) with every core wrapped.
  const first = segments[0]!
  const last = segments[segments.length - 1]!
  let text = ''
  let cursor = first.start
  for (const seg of segments) {
    text += value.slice(cursor, seg.start) + marker + value.slice(seg.start, seg.end) + suffix
    cursor = seg.end
  }
  const newSelStart = first.start + marker.length
  const newSelEnd = first.start + text.length - suffix.length
  return { start: first.start, end: last.end, text, selStart: newSelStart, selEnd: newSelEnd }
}

/** Prefix every line touched by the selection (headings, lists, quote). */
export function prefixLinesEdit(value: string, selStart: number, selEnd: number, prefix: string): TextEdit {
  const lineStart = value.lastIndexOf('\n', selStart - 1) + 1
  const block = value.slice(lineStart, selEnd)
  const text = block.split('\n').map(l => prefix + l).join('\n')
  return { start: lineStart, end: selEnd, text, selStart: lineStart, selEnd: lineStart + text.length }
}

/** `[text](url)` / `![alt](url)` over the selection, selecting the `url` placeholder. */
export function linkEdit(value: string, selStart: number, selEnd: number, image = false): TextEdit {
  const label = value.slice(selStart, selEnd) || (image ? 'alt' : 'text')
  const text = `${image ? '!' : ''}[${label}](url)`
  const urlStart = selStart + (image ? 1 : 0) + 1 + label.length + 2
  return { start: selStart, end: selEnd, text, selStart: urlStart, selEnd: urlStart + 3 }
}

/** A block on its own line at the caret, placing the caret at `cursorOffset`. */
export function blockEdit(value: string, selStart: number, block: string, cursorOffset: number): TextEdit {
  const lead = selStart > 0 && value[selStart - 1] !== '\n' ? '\n' : ''
  const pos = selStart + lead.length + cursorOffset
  return { start: selStart, end: selStart, text: lead + block, selStart: pos, selEnd: pos }
}

/** Apply an edit to a string (what the textarea will hold afterwards). */
export function applyTextEdit(value: string, edit: TextEdit) {
  return value.slice(0, edit.start) + edit.text + value.slice(edit.end)
}
