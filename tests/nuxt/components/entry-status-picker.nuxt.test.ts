import { describe, expect, it, vi } from 'vitest'
import { mockNuxtImport, mountSuspended } from '@nuxt/test-utils/runtime'
import EntryStatusPicker from '../../../app/components/molecules/EntryStatusPicker.vue'

const ownerOrAdmin = vi.hoisted(() => ({ value: false }))
mockNuxtImport('useWorkspaceRole', () => () => ({ isOwnerOrAdmin: computed(() => ownerOrAdmin.value) }))
const refreshAfterWrite = vi.hoisted(() => vi.fn(async () => {}))
mockNuxtImport('useContentRefresh', () => () => ({ refreshAfterWrite }))

async function mount(props: { status: string | null, schedule?: Record<string, string> | null, [key: string]: unknown }, { owner = false } = {}) {
  ownerOrAdmin.value = owner
  const wrapper = await mountSuspended(EntryStatusPicker, { props: { entryId: 'e1', editable: true, ...props } })
  return wrapper.find('[data-testid=entry-status-badge]')
}

describe('EntryStatusPicker schedule', () => {
  it('a published entry whose publish_at is still ahead reads as scheduled, with the date', async () => {
    const badge = await mount({ status: 'published', schedule: { publish_at: '2030-01-05T09:00:00.000Z' } })
    expect(badge.text()).toBe('scheduled')
    expect(badge.attributes('title')).toContain('goes live')
    expect(badge.attributes('title')).toContain('2030')
  })

  it('a published entry past its expire_at reads as expired', async () => {
    const badge = await mount({ status: 'published', schedule: { expire_at: '2020-01-01T00:00:00.000Z' } })
    expect(badge.text()).toBe('expired')
    expect(badge.attributes('title')).toContain('stopped being served')
  })

  it('inside its window, a published entry reads as published', async () => {
    const badge = await mount({ status: 'published', schedule: { publish_at: '2020-01-01T00:00:00.000Z', expire_at: '2099-01-01T00:00:00.000Z' } })
    expect(badge.text()).toBe('published')
    expect(badge.attributes('title')).toBeUndefined()
  })

  it('a draft stays a draft whatever its window says', async () => {
    const badge = await mount({ status: 'draft', schedule: { publish_at: '2030-01-05T09:00:00.000Z' } })
    expect(badge.text()).toBe('draft')
  })

  it('the owner\'s picker shows the scheduled phase on its trigger too', async () => {
    const badge = await mount({ status: 'published', schedule: { publish_at: '2030-01-05T09:00:00.000Z' }, workspaceId: 'w', projectId: 'p', modelId: 'm' }, { owner: true })
    expect(badge.text()).toBe('scheduled')
    expect(badge.element.closest('button')?.getAttribute('title')).toContain('goes live')
  })
})

describe('EntryStatusPicker after a change', () => {
  async function mountOwner(status: string) {
    ownerOrAdmin.value = true
    return mountSuspended(EntryStatusPicker, {
      props: { entryId: 'e1', editable: true, status, workspaceId: 'w', projectId: 'p', modelId: 'm' },
    })
  }
  const badgeText = (w: Awaited<ReturnType<typeof mountOwner>>) => w.find('[data-testid=entry-status-badge]').text()

  it('shows the new status at once, before the list re-syncs', async () => {
    let answer!: (v: unknown) => void
    vi.stubGlobal('$fetch', vi.fn(() => new Promise((resolve) => {
      answer = resolve
    })))
    const wrapper = await mountOwner('published')

    const pending = (wrapper.vm as unknown as { setStatus: (s: string) => Promise<void> }).setStatus('draft')
    await nextTick()
    expect(badgeText(wrapper)).toBe('draft')

    refreshAfterWrite.mockClear()
    answer({ merged: true })
    await pending
    expect(refreshAfterWrite).toHaveBeenCalledWith('w', 'p')
    vi.unstubAllGlobals()
  })

  it('re-syncs the list even when the row was unmounted before the change answered', async () => {
    // Staging repro: set to draft, back to the overview within about two
    // seconds, open the model again — it said published until a full reload.
    // The PATCH was still out when the row unmounted, and Vue drops the emits
    // of an unmounted component, so the `saved` that drove the re-sync was lost.
    let answer!: (v: unknown) => void
    vi.stubGlobal('$fetch', vi.fn(() => new Promise((resolve) => {
      answer = resolve
    })))
    const wrapper = await mountOwner('published')
    refreshAfterWrite.mockClear()

    const pending = (wrapper.vm as unknown as { setStatus: (s: string) => Promise<void> }).setStatus('draft')
    wrapper.unmount()
    answer({ merged: true })
    await pending

    expect(refreshAfterWrite).toHaveBeenCalledWith('w', 'p')
    vi.unstubAllGlobals()
  })

  it('marks a change held for review as pending, not as the old status', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockResolvedValue({ merged: false, branch: 'cr/status-1', approval: { required: 1 } }))
    const wrapper = await mountOwner('published')

    await (wrapper.vm as unknown as { setStatus: (s: string) => Promise<void> }).setStatus('draft')
    await nextTick()

    expect(badgeText(wrapper)).toBe('review')
    expect(wrapper.find('button').attributes('title')).toContain('cr/status-1')
    vi.unstubAllGlobals()
  })

  it('goes back to the stored status when the change fails', async () => {
    vi.stubGlobal('$fetch', vi.fn().mockRejectedValue(new Error('500')))
    const wrapper = await mountOwner('published')

    await (wrapper.vm as unknown as { setStatus: (s: string) => Promise<void> }).setStatus('draft')
    await nextTick()

    expect(badgeText(wrapper)).toBe('published')
    vi.unstubAllGlobals()
  })
})
