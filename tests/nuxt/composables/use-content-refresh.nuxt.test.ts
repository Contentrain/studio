import { ref } from 'vue'
import { mockNuxtImport } from '@nuxt/test-utils/runtime'
import { describe, expect, it, vi } from 'vitest'
import { useContentRefresh } from '../../../app/composables/useContentRefresh'
import { useModelContent } from '../../../app/composables/useModelContent'

/**
 * Customer report: "When an entry is set to draft, the list still shows
 * published until I refresh several times." The collection and document views
 * sent the user back to the overview without touching the brain, so the list
 * was read again from the copy synced before the write.
 */
const calls = vi.hoisted(() => [] as string[])
const stored = vi.hoisted(() => ({ status: 'published' }))

mockNuxtImport('useContentBrain', () => () => ({
  treeSha: ref<string | null>('tree-1'),
  invalidate: vi.fn(async () => { calls.push('invalidate') }),
  sync: vi.fn(async () => {
    calls.push('sync')
    stored.status = 'draft'
  }),
  queryContent: vi.fn(async () => {
    calls.push('query')
    return { data: { e1: { title: 'Hello' } }, kind: 'collection', meta: { e1: { status: stored.status } } }
  }),
}))

describe('useContentRefresh', () => {
  it('invalidates, re-syncs, then reads the open model again without unmounting it', async () => {
    useState('model-content').value = null
    useState('model-content-request').value = null
    const model = useModelContent()
    await model.fetchContent('ws-1', 'project-1', 'posts', 'en')
    expect((model.meta.value as Record<string, { status: string }>).e1!.status).toBe('published')
    calls.length = 0

    const loadingSeen: boolean[] = []
    const stop = watch(model.loading, v => loadingSeen.push(v))
    await useContentRefresh().refreshAfterWrite('ws-1', 'project-1')
    stop()

    expect(calls).toEqual(['invalidate', 'sync', 'query'])
    expect((model.meta.value as Record<string, { status: string }>).e1!.status).toBe('draft')
    // The list stays on screen while it is re-read.
    expect(loadingSeen).not.toContain(true)
  })
})
