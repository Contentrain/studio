import { beforeEach, describe, expect, it, vi } from 'vitest'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { useContentEditor } from '../../../app/composables/useContentEditor'

const success = vi.fn()
const error = vi.fn()

mockNuxtImport('useToast', () => () => ({
  success,
  error,
}))

describe('useContentEditor', () => {
  beforeEach(() => {
    success.mockReset()
    error.mockReset()
  })

  it('saves inline field edits for collection entries', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({
      branch: 'cr/content/faq/en/1234567890-abcd',
      validation: { valid: true, errors: [] },
    }))

    const editor = useContentEditor()
    editor.startEdit('title', 'Old title')

    const result = await editor.saveField(
      'workspace-1',
      'project-1',
      'faq',
      'en',
      'entry-1',
      'title',
      'New title',
    )

    expect(result).toBe(true)
    expect(success).toHaveBeenCalledWith('Saved to branch: cr/content/faq/en/1234567890-abcd')
    expect(editor.isEditing.value).toBe(false)
    expect(editor.saveError.value).toBeNull()
  })

  it('refetches the branch list when the review workflow held the save', async () => {
    // Pending changes reads the shared branch list; without this a held save
    // left it empty until a reload, so the change looked lost.
    const fetchMock = vi.fn().mockImplementation((url: string) => url.endsWith('/branches')
      ? Promise.resolve({ branches: [] })
      : Promise.resolve({ branch: 'cr/content/hero/en/1234567890-abcd', merged: false, validation: { valid: true, errors: [] } }))
    vi.stubGlobal('$fetch', fetchMock)

    const editor = useContentEditor()
    editor.startBatchEdit({ title: 'Old' })
    editor.updateBatchField('title', 'New')
    await editor.saveBatch('workspace-1', 'project-1', 'hero', 'en')

    expect(fetchMock).toHaveBeenCalledWith('/api/workspaces/workspace-1/projects/project-1/branches')
  })

  it('says which other locales a media value landed in', async () => {
    // The silent version of this is what let an editor swap a hero image in
    // `en` and wonder why the `tr` site had not changed.
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({
      branch: 'cr/content/site-settings/en/1234567890-abcd',
      validation: { valid: true, errors: [] },
      sharedAcrossLocales: { fields: ['guides_band_background'], locales: ['tr'] },
    }))

    const editor = useContentEditor()
    editor.startBatchEdit({ guides_band_background: 'old.webp', title: 'x' })
    editor.updateBatchField('guides_band_background', 'new.webp')

    const result = await editor.saveBatch('workspace-1', 'project-1', 'site-settings', 'en')

    expect(result).toBe(true)
    expect(success).toHaveBeenCalledWith('Saved to branch: cr/content/site-settings/en/1234567890-abcd')
    expect(success).toHaveBeenCalledWith('Also applied to tr: guides_band_background')
  })

  it('keeps inline editing open when server validation fails', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({
      branch: '',
      validation: { valid: false, errors: [{ message: 'Title is required' }] },
    }))

    const editor = useContentEditor()
    editor.startEdit('title', '')

    const result = await editor.saveField(
      'workspace-1',
      'project-1',
      'faq',
      'en',
      undefined,
      'title',
      '',
    )

    expect(result).toBe(false)
    expect(editor.isEditing.value).toBe(true)
    expect(editor.saveError.value).toBe('Title is required')
  })

  it('tracks dirty batch fields and submits only changed values', async () => {
    const fetchMock = vi.fn().mockResolvedValue({
      branch: 'cr/content/faq/en/1234567890-efgh',
      validation: { valid: true, errors: [] },
    })
    vi.stubGlobal('$fetch', fetchMock)

    const editor = useContentEditor()
    editor.startBatchEdit({
      title: 'Old title',
      description: 'Old description',
    })

    editor.updateBatchField('title', 'New title')
    editor.updateBatchField('description', 'Old description')

    expect(editor.hasBatchChanges.value).toBe(true)
    expect(editor.dirtyFieldCount.value).toBe(1)

    const result = await editor.saveBatch(
      'workspace-1',
      'project-1',
      'faq',
      'en',
      'entry-1',
    )

    expect(result).toBe(true)
    expect(fetchMock).toHaveBeenCalledWith(
      '/api/workspaces/workspace-1/projects/project-1/content/faq',
      {
        method: 'POST',
        body: {
          locale: 'en',
          data: {
            'entry-1': {
              title: 'New title',
            },
          },
        },
      },
    )
    expect(editor.isBatchEditing.value).toBe(false)
  })

  // New entry no longer goes through chat: the draft is saved as a create,
  // every filled field included (the draft's defaults are not "dirty").
  it('saves a new entry as a create with every filled field', async () => {
    const fetchMock = vi.fn().mockResolvedValue({ branch: 'cr/content/posts/en/1', merged: true, validation: { valid: true, errors: [] } })
    vi.stubGlobal('$fetch', fetchMock)

    const editor = useContentEditor()
    editor.startBatchEdit({ category: 'news', published_at: '2026-12-09', summary: '' })
    editor.updateBatchField('title', 'Hello')
    const ok = await editor.saveBatch('workspace-1', 'project-1', 'posts', 'en', 'abc123abc123', { mode: 'create' })

    expect(ok).toBe(true)
    expect(fetchMock).toHaveBeenCalledWith('/api/workspaces/workspace-1/projects/project-1/content/posts', {
      method: 'POST',
      body: { locale: 'en', mode: 'create', data: { abc123abc123: { category: 'news', published_at: '2026-12-09', title: 'Hello' } } },
    })
  })

  it('deletes entries through the content route and says when review holds the delete', async () => {
    const fetchMock = vi.fn().mockImplementation((url: string) => url.endsWith('/branches')
      ? Promise.resolve({ branches: [] })
      : Promise.resolve({ branch: 'cr/content/posts/en/2', merged: false, validation: { valid: true, errors: [] } }))
    vi.stubGlobal('$fetch', fetchMock)

    const ok = await useContentEditor().deleteEntries('workspace-1', 'project-1', 'posts', 'en', ['abc123abc123'])

    expect(ok).toBe(true)
    expect(fetchMock).toHaveBeenCalledWith('/api/workspaces/workspace-1/projects/project-1/content/posts', {
      method: 'DELETE',
      body: { entryIds: ['abc123abc123'], locale: 'en' },
    })
    expect(success).toHaveBeenCalledWith('Delete is waiting for review on cr/content/posts/en/2.')
    expect(fetchMock).toHaveBeenCalledWith('/api/workspaces/workspace-1/projects/project-1/branches')
  })
})
