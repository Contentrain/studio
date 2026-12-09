import { describe, expect, it } from 'vitest'
import { entryDraftDefaults, isValidEntrySlug, newEntryId, uniqueSlug } from '../../shared/utils/new-entry'

describe('new entry draft', () => {
  it('makes a 12-hex id', () => {
    const id = newEntryId()
    expect(id).toMatch(/^[0-9a-f]{12}$/)
    expect(newEntryId()).not.toBe(id)
  })

  it('takes schema defaults and only the values valid without a choice', () => {
    const now = new Date('2026-12-09T10:30:00.000Z')
    const draft = entryDraftDefaults({
      title: { type: 'string', required: true },
      slug: { type: 'slug', required: true },
      category: { type: 'select', default: 'news' },
      tags: { type: 'array', default: ['a'] },
      published_at: { type: 'date', required: true },
      starts: { type: 'datetime', required: true },
      featured: { type: 'boolean', required: true },
      optional_date: { type: 'date' },
    }, now)
    expect(draft).toEqual({
      category: 'news',
      tags: ['a'],
      published_at: '2026-12-09',
      starts: '2026-12-09T10:30:00.000Z',
      featured: false,
    })
  })

  it('derives a free slug from the title', () => {
    expect(uniqueSlug('Yeni Haber', [])).toBe('yeni-haber')
    expect(uniqueSlug('Yeni Haber', ['yeni-haber', 'yeni-haber-2'])).toBe('yeni-haber-3')
    expect(uniqueSlug('Şehir İçi Ulaşım', [])).toBe('sehir-ici-ulasim')
    expect(uniqueSlug('   ', [])).toBe('')
  })

  it('checks a slug the way the engine does', () => {
    expect(isValidEntrySlug('my-first-post')).toBe(true)
    expect(isValidEntrySlug('My Post')).toBe(false)
    expect(isValidEntrySlug('double--hyphen')).toBe(false)
    expect(isValidEntrySlug('')).toBe(false)
  })
})
