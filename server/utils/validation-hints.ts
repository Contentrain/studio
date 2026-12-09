/**
 * What to do about a refused `save_content`, said to the agent next to the
 * errors themselves.
 *
 * Sentry CONTENTRAIN-STUDIO-12: 35 `save_content` refusals on one `articles`
 * model — a slug that already existed ("yeni-haber", "yeni-haber-2"), a
 * summary of 303/334 characters on a `max: 280` field, a missing required
 * `published_at`, an "update" of an entry that did not exist in `tr`. Each
 * one cost a retry turn, and several turns ended with nothing written. The
 * messages said what was wrong but not what would be right; these hints do,
 * so the model can fix the payload and save again in the same turn.
 *
 * Pure: the caller hands in the model's fields and the values already taken.
 */

import type { FieldDef } from '@contentrain/types'
import { uniqueSlug } from '~~/shared/utils/new-entry'
import type { LocatedValidationError } from './validation-format'

export interface ValidationHintContext {
  fields: Record<string, FieldDef> | undefined
  /** Every entry of the model in the written locale, by id — used to find a free value for a unique field. */
  entries?: Map<string, Record<string, unknown>> | Record<string, Record<string, unknown>>
  locale: string
  today?: Date
}

const UNIQUE_RE = /must be unique — "(.*)" already exists/
const LENGTH_RE = /String length (\d+) is above maximum (\d+)/
const REQUIRED_RE = /required/i
const MISSING_ENTRY_RE = /No entry with this id exists/
const EXISTING_ENTRY_RE = /already exists in \S+\. To change it/

function entryValues(entries: ValidationHintContext['entries']): Array<[string, Record<string, unknown>]> {
  if (!entries) return []
  return entries instanceof Map ? [...entries.entries()] : Object.entries(entries)
}

function hintFor(error: LocatedValidationError, ctx: ValidationHintContext): string | null {
  const field = error.field
  const def = field ? ctx.fields?.[field] : undefined
  const where = [error.entry ?? error.slug, field].filter(Boolean).join('.')

  const unique = UNIQUE_RE.exec(error.message)
  if (unique && field) {
    const taken = entryValues(ctx.entries)
      .filter(([id]) => id !== error.entry)
      .map(([, entry]) => entry[field])
      .filter((v): v is string => typeof v === 'string')
    if (def?.type === 'slug') {
      const free = uniqueSlug(unique[1] ?? '', taken)
      return `${where}: "${unique[1]}" is taken. Derive the slug from this entry's own title; if that is taken too, "${free}" is free.`
    }
    return `${where}: "${unique[1]}" is taken — choose a value no other entry in ${ctx.locale} uses.`
  }

  const length = LENGTH_RE.exec(error.message)
  if (length) {
    return `${where}: ${length[1]} characters, the limit is ${length[2]}. Shorten it to ${length[2]} characters or fewer (count them) and save again.`
  }

  if (MISSING_ENTRY_RE.test(error.message)) {
    return `${where || 'entry'}: not in ${ctx.locale} yet. To add this entry's ${ctx.locale} version, save with mode "create" and the SAME id; to change an existing entry, read its id with brain_query first.`
  }

  if (EXISTING_ENTRY_RE.test(error.message)) {
    return `${where || 'entry'}: that id is already used in ${ctx.locale}. For a new entry pick a fresh 12-char hex id; to change this one, save with mode "update".`
  }

  if (field && def?.required && REQUIRED_RE.test(error.message)) {
    const today = (ctx.today ?? new Date()).toISOString().slice(0, 10)
    if (def.type === 'date') return `${where}: required — send a date as YYYY-MM-DD (today is ${today}).`
    if (def.type === 'datetime') return `${where}: required — send an ISO 8601 date-time (today is ${today}).`
    if (def.type === 'slug') return `${where}: required — send a slug derived from the title (lowercase, hyphens).`
    if (def.options?.length) return `${where}: required — one of ${def.options.join(', ')}.`
    return `${where}: required (${def.type}) — every required field must be in a "create".`
  }

  return null
}

/**
 * One line per error that has a known fix, de-duplicated; empty when none do.
 * The caller appends it to the refusal it already returns.
 */
export function validationFixHints(errors: LocatedValidationError[], ctx: ValidationHintContext): string[] {
  const out: string[] = []
  for (const error of errors) {
    const hint = hintFor(error, ctx)
    if (hint && !out.includes(hint)) out.push(hint)
  }
  return out
}
