import { describe, expect, it } from 'vitest'
import { mountSuspended } from '@nuxt/test-utils/runtime'
import MarkdownEditor from '../../../app/components/molecules/MarkdownEditor.vue'

function pasteEvent(data: Record<string, string>) {
  const event = new Event('paste', { bubbles: true, cancelable: true })
  Object.defineProperty(event, 'clipboardData', {
    value: { getData: (type: string) => data[type] ?? '' },
  })
  return event
}

async function mountEditor(modelValue: string) {
  const wrapper = await mountSuspended(MarkdownEditor, { props: { modelValue }, attachTo: document.body })
  const ta = wrapper.find('textarea').element as HTMLTextAreaElement
  ta.focus()
  return { wrapper, ta }
}

describe('MarkdownEditor paste', () => {
  it('converts Word HTML to markdown at the caret', async () => {
    const { wrapper, ta } = await mountEditor('Önce\n\nSonra')
    ta.setSelectionRange(6, 6)
    const event = pasteEvent({
      'text/html': '<p class=MsoNormal><b>Alt Başlık<o:p></o:p></b></p><p class=MsoNormal>Metin <b>kalın </b>burada.<o:p></o:p></p>',
      'text/plain': 'Alt Başlık\nMetin kalın burada.',
    })
    ta.dispatchEvent(event)

    expect(event.defaultPrevented).toBe(true)
    expect(ta.value).toBe('Önce\n\n## Alt Başlık\n\nMetin **kalın** burada.\n\nSonra')
    const emitted = wrapper.emitted('update:modelValue')!
    expect(emitted[emitted.length - 1]).toEqual([ta.value])
  })

  it('leaves a plain-text paste to the browser', async () => {
    const { wrapper, ta } = await mountEditor('x')
    const event = pasteEvent({ 'text/plain': '## already markdown' })
    ta.dispatchEvent(event)
    expect(event.defaultPrevented).toBe(false)
    expect(wrapper.emitted('update:modelValue')).toBeUndefined()
  })
})
