/**
 * Draft values for a new entry, created from the editor without a chat turn.
 *
 * "New entry" used to be a chat prompt ("Create a new entry … with default
 * values"), so every click was a full AI turn that reserved credits — and once
 * the credits ran out, nobody could add an entry at all. The editor now opens
 * the edit form on a draft built here and saves it through the content route
 * with `mode: 'create'`. Nothing is written until the form is submitted, so a
 * required field that cannot be defaulted validly (a slug, a unique value) is
 * simply left for the person to fill in; the form's required check and the
 * server's validation are the same ones a manual edit goes through.
 */

import slugifyLib from 'slugify'

interface DraftFieldDef {
  type: string
  required?: boolean
  default?: unknown
}

/** A 12-hex entry id, the shape `@contentrain/types` `generateEntryId` makes. */
export function newEntryId(): string {
  const bytes = new Uint8Array(6)
  globalThis.crypto.getRandomValues(bytes)
  return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('')
}

/**
 * The schema's own defaults, plus the few values that are valid without a
 * choice: today for a required date, now for a required date-time, `false`
 * for a required boolean. Everything else stays empty.
 */
export function entryDraftDefaults(fields: Record<string, DraftFieldDef> | undefined, now: Date = new Date()): Record<string, unknown> {
  const draft: Record<string, unknown> = {}
  for (const [fieldId, def] of Object.entries(fields ?? {})) {
    if (!def || typeof def !== 'object') continue
    if (def.default !== undefined) {
      draft[fieldId] = typeof def.default === 'object' && def.default !== null
        ? JSON.parse(JSON.stringify(def.default))
        : def.default
      continue
    }
    if (!def.required) continue
    if (def.type === 'date') draft[fieldId] = now.toISOString().slice(0, 10)
    else if (def.type === 'datetime') draft[fieldId] = now.toISOString()
    else if (def.type === 'boolean') draft[fieldId] = false
  }
  return draft
}

export function slugifyTitle(input: string): string {
  return slugifyLib(input, { lower: true, strict: true, trim: true })
}

/**
 * A slug from `title` that none of `taken` uses: `title`, then `title-2`,
 * `title-3`, … Empty when the title has nothing to slug.
 */
export function uniqueSlug(title: string, taken: Iterable<string>): string {
  const base = slugifyTitle(title)
  if (!base) return ''
  const used = new Set(taken)
  if (!used.has(base)) return base
  for (let n = 2; ; n++) {
    const candidate = `${base}-${n}`
    if (!used.has(candidate)) return candidate
  }
}

/** Same pattern as `@contentrain/types` `SLUG_PATTERN`: lowercase words joined by single hyphens. */
const SLUG_RE = /^[\p{Ll}\p{Lo}\p{Lm}\p{N}\p{M}]+(?:-[\p{Ll}\p{Lo}\p{Lm}\p{N}\p{M}]+)*$/u

export function isValidEntrySlug(slug: string): boolean {
  return SLUG_RE.test(slug)
}
