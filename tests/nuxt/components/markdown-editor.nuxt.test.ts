import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import MarkdownEditor from '../../../app/components/molecules/MarkdownEditor.vue'

async function mountEditor(modelValue: string) {
  const wrapper = await mountSuspended(MarkdownEditor, {
    props: { modelValue },
    attachTo: document.body,
  })
  const ta = wrapper.find('textarea').element as HTMLTextAreaElement
  return { wrapper, ta }
}

describe('MarkdownEditor toolbar formatting', () => {
  it('bolds the selection in place and keeps the selection there, not at the end', async () => {
    const value = `start ${'long paragraph text. '.repeat(50)}end`
    const { wrapper, ta } = await mountEditor(value)
    ta.focus()
    ta.setSelectionRange(0, 6) // "start "

    const bold = wrapper.find('button[title="Bold"]')
    await bold.trigger('mousedown')
    await bold.trigger('click')

    const emitted = wrapper.emitted('update:modelValue')!
    const next = emitted[emitted.length - 1]![0] as string
    expect(next.startsWith('**start** long')).toBe(true)
    expect(ta.value).toBe(next)
    expect(ta.value.slice(ta.selectionStart, ta.selectionEnd)).toBe('start')
    expect(ta.selectionEnd).toBeLessThan(ta.value.length)
    expect(document.activeElement).toBe(ta)
  })

  it('keeps focus in the textarea when a toolbar button is pressed', async () => {
    const { wrapper } = await mountEditor('x')
    const event = new MouseEvent('mousedown', { bubbles: true, cancelable: true })
    wrapper.find('button[title="Bold"]').element.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(true)
  })

  it('supports Cmd/Ctrl+B and Cmd/Ctrl+I', async () => {
    const { wrapper, ta } = await mountEditor('one two')
    ta.focus()
    ta.setSelectionRange(0, 3)
    await wrapper.find('textarea').trigger('keydown', { key: 'b', metaKey: true })
    expect(ta.value).toBe('**one** two')

    ta.setSelectionRange(8, 11)
    await wrapper.find('textarea').trigger('keydown', { key: 'i', ctrlKey: true })
    expect(ta.value).toBe('**one** *two*')
  })
})
