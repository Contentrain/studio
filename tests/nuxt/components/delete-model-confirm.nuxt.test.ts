import { afterEach, describe, expect, it, vi } from 'vitest'
import { flushPromises } from '@vue/test-utils'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import ContentModelList from '../../../app/components/organisms/ContentModelList.vue'
import { sendChatPromptKey } from '../../../app/utils/injection-keys'

const brainInvalidate = vi.fn().mockResolvedValue(undefined)
const brainSync = vi.fn().mockResolvedValue(undefined)

mockNuxtImport('useContentBrain', () => () => ({ invalidate: brainInvalidate, sync: brainSync }))

afterEach(() => {
  document.body.innerHTML = ''
})

describe('delete model', () => {
  it('deletes nothing on one click; only the armed second click calls the model route, never the chat', async () => {
    // One stray click on the trash icon used to take the model and all its
    // content with it. And the delete used to be a chat prompt — an AI turn
    // that spent credits and stopped working when they ran out.
    const send = vi.fn()
    const fetchMock = vi.fn().mockResolvedValue({ branch: 'cr/model/faq/1', merged: true, validation: { valid: true, errors: [] } })
    vi.stubGlobal('$fetch', fetchMock)
    const wrapper = await mountSuspended(ContentModelList, {
      props: {
        models: [{ id: 'faq', name: 'FAQ', kind: 'collection', type: 'collection', fields: {}, domain: 'marketing', i18n: true }],
        content: {},
        canDelete: true,
        workspaceId: 'workspace-1',
        projectId: 'project-1',
      },
      global: { provide: { [sendChatPromptKey as symbol]: send } },
      attachTo: document.body,
    })

    await wrapper.find('button[aria-label="Delete model"]').trigger('click')
    expect(fetchMock).not.toHaveBeenCalled()

    // Escape disarms: the trash icon is back and still deletes nothing.
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }))
    await nextTick()
    expect(wrapper.find('[data-testid="delete-model-confirm"]').exists()).toBe(false)

    await wrapper.find('button[aria-label="Delete model"]').trigger('click')
    await wrapper.find('[data-testid="delete-model-confirm"]').trigger('click')
    await flushPromises()
    expect(fetchMock).toHaveBeenCalledOnce()
    expect(fetchMock).toHaveBeenCalledWith('/api/workspaces/workspace-1/projects/project-1/models/faq', { method: 'DELETE' })
    expect(send).not.toHaveBeenCalled()
    expect(brainSync).toHaveBeenCalledWith('workspace-1', 'project-1')
    wrapper.unmount()
  })
})
