import { describe, expect, it } from 'vitest'
import type { FieldDef } from '@contentrain/types'
import { validationFixHints } from '../../server/utils/validation-hints'

/** The refusals from Sentry CONTENTRAIN-STUDIO-12, each with a fix the agent can apply in the same turn. */
const FIELDS: Record<string, FieldDef> = {
  title: { type: 'string', required: true },
  slug: { type: 'slug', required: true, unique: true },
  summary: { type: 'text', max: 280 },
  published_at: { type: 'date', required: true },
  category: { type: 'select', required: true, options: ['news', 'blog'] },
}

const ENTRIES = new Map<string, Record<string, unknown>>([
  ['a1', { slug: 'yeni-haber' }],
  ['a2', { slug: 'yeni-haber-2' }],
])

const ctx = { fields: FIELDS, entries: ENTRIES, locale: 'tr', today: new Date('2026-12-09T00:00:00Z') }

describe('validationFixHints', () => {
  it('names a free slug when the one sent is taken', () => {
    const hints = validationFixHints([{ entry: 'n1', field: 'slug', message: 'slug must be unique — "yeni-haber" already exists in entry a1' }], ctx)
    expect(hints).toHaveLength(1)
    expect(hints[0]).toContain('"yeni-haber-3" is free')
    expect(hints[0]).toContain('title')
  })

  it('says how long a text may be and how long it is', () => {
    const [hint] = validationFixHints([{ entry: 'n1', field: 'summary', message: 'String length 303 is above maximum 280' }], ctx)
    expect(hint).toBe('n1.summary: 303 characters, the limit is 280. Shorten it to 280 characters or fewer (count them) and save again.')
  })

  it('says what a missing required field needs', () => {
    const hints = validationFixHints([
      { entry: 'n1', field: 'published_at', message: 'Required field is missing or empty' },
      { entry: 'n1', field: 'category', message: 'Required field is missing or empty' },
    ], ctx)
    expect(hints[0]).toContain('YYYY-MM-DD (today is 2026-12-09)')
    expect(hints[1]).toContain('one of news, blog')
  })

  it('turns a missing-in-this-locale update into a create with the same id', () => {
    const [hint] = validationFixHints([{ entry: 'a1', message: 'No entry with this id exists in tr. Read the entry\'s id first, or save with mode "create" to add it.' }], ctx)
    expect(hint).toContain('mode "create" and the SAME id')
  })

  it('returns nothing for errors it has no fix for, and no duplicates', () => {
    expect(validationFixHints([{ field: 'x', message: 'Type mismatch: expected string, got number' }], ctx)).toEqual([])
    const twice = { entry: 'n1', field: 'summary', message: 'String length 303 is above maximum 280' }
    expect(validationFixHints([twice, twice], ctx)).toHaveLength(1)
  })
})
