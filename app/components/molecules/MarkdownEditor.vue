<script setup lang="ts">
import { marked } from 'marked'
import type { TextEdit } from '~/utils/markdown-format'
import { applyTextEdit, blockEdit, linkEdit, prefixLinesEdit, wrapSelection } from '~/utils/markdown-format'

/**
 * Source-mode Markdown editor — toolbar + live preview over a plain
 * textarea. Deliberately NOT a WYSIWYG: the raw markdown the user (or the
 * chat agent) writes is preserved byte-for-byte, so round-trips never
 * reformat content. Preview reuses the same `marked` + DOMPurify pipeline
 * as the rest of the app.
 */
const {
  modelValue,
  placeholder = '',
  disabled = false,
  minRows = 12,
} = defineProps<{
  modelValue: string
  placeholder?: string
  disabled?: boolean
  minRows?: number
}>()

const emit = defineEmits<{ 'update:modelValue': [value: string] }>()

const { t } = useContent()
const { sanitize } = useSanitize()

type View = 'edit' | 'preview' | 'split'
const view = ref<View>('edit')
const textareaRef = ref<HTMLTextAreaElement>()

const rendered = computed(() =>
  modelValue.trim() ? sanitize(marked.parse(modelValue, { async: false }) as string) : '',
)

/**
 * Apply a toolbar edit IN PLACE on the textarea instead of re-rendering a
 * rebuilt `modelValue`: assigning `textarea.value` moves the caret to the
 * end, resets the scroll and wipes the undo stack. `execCommand('insertText')`
 * keeps native undo; `setRangeText` is the fallback where it is unsupported.
 */
function applyEdit(edit: TextEdit) {
  const ta = textareaRef.value
  if (!ta || disabled) return
  const scrollTop = ta.scrollTop
  const expected = applyTextEdit(ta.value, edit)
  ta.focus()
  ta.setSelectionRange(edit.start, edit.end)
  let inserted = false
  try {
    inserted = document.execCommand('insertText', false, edit.text)
  }
  catch {
    inserted = false
  }
  if (!inserted) ta.setRangeText(edit.text, edit.start, edit.end, 'end')
  else if (ta.value !== expected) ta.value = expected
  ta.setSelectionRange(edit.selStart, edit.selEnd)
  ta.scrollTop = scrollTop
  emit('update:modelValue', ta.value)
}

function selection() {
  const ta = textareaRef.value
  return ta ? { value: ta.value, s: ta.selectionStart, e: ta.selectionEnd } : null
}

/** Wrap the selection in `marker`; see `wrapSelection` for the rendering rules. */
function wrap(marker: string) {
  const sel = selection()
  if (sel) applyEdit(wrapSelection(sel.value, sel.s, sel.e, marker))
}

/** Prefix every line touched by the selection (headings, lists, quote). */
function prefixLines(prefix: string) {
  const sel = selection()
  if (sel) applyEdit(prefixLinesEdit(sel.value, sel.s, sel.e, prefix))
}

/** Insert `[text](url)` / `![alt](url)`, selecting the `url` placeholder. */
function insertLink(image = false) {
  const sel = selection()
  if (sel) applyEdit(linkEdit(sel.value, sel.s, sel.e, image))
}

/** Insert a block on its own line, placing the cursor at `cursorOffset`. */
function insertBlock(text: string, cursorOffset: number) {
  const sel = selection()
  if (sel) applyEdit(blockEdit(sel.value, sel.s, text, cursorOffset))
}

/** Cmd/Ctrl+B bold, Cmd/Ctrl+I italic. */
function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && fullscreen.value) {
    fullscreen.value = false
    return
  }
  if (!(event.metaKey || event.ctrlKey) || event.altKey || event.shiftKey) return
  const key = event.key.toLowerCase()
  if (key === 'b' || key === 'i') {
    event.preventDefault()
    wrap(key === 'b' ? '**' : '*')
  }
}

const CODE_BLOCK = '```\n\n```\n'
const TABLE = '| Column | Column |\n| --- | --- |\n| Cell | Cell |\n'

const VIEWS: Array<{ id: View, label: string }> = [
  { id: 'edit', label: 'editor.view_edit' },
  { id: 'preview', label: 'editor.view_preview' },
  { id: 'split', label: 'editor.view_split' },
]

const TOOL_CLASS = 'flex h-7 min-w-7 items-center justify-center rounded text-muted transition-colors hover:bg-secondary-200 hover:text-heading focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:hover:bg-secondary-700 dark:hover:text-secondary-100'

const fullscreen = ref(false)

/**
 * Paste from Word / Google Docs: convert the clipboard HTML to markdown
 * (`htmlToMarkdown`) so headings, bold, lists and links survive. Plain
 * text, code-editor HTML and structure-less HTML keep the browser's own
 * plain-text paste. Inserted with `execCommand('insertText')` so Cmd+Z
 * undoes the paste; `setRangeText` where that is unsupported.
 */
function onPaste(event: ClipboardEvent) {
  const ta = textareaRef.value
  if (!ta || disabled || event.target !== ta) return
  const html = event.clipboardData?.getData('text/html') ?? ''
  if (!shouldConvertHtml(html)) return
  const converted = htmlToMarkdown(html)
  if (!converted) return
  const markdown = padBlockPaste(converted, ta.value.slice(0, ta.selectionStart), ta.value.slice(ta.selectionEnd))
  event.preventDefault()
  let inserted = false
  try {
    inserted = document.execCommand('insertText', false, markdown)
  }
  catch {
    inserted = false
  }
  if (!inserted) ta.setRangeText(markdown, ta.selectionStart, ta.selectionEnd, 'end')
  emit('update:modelValue', ta.value)
}
</script>

<template>
  <div
    class="flex flex-col overflow-hidden rounded-lg border border-secondary-200 dark:border-secondary-800"
    :class="fullscreen ? 'fixed inset-0 z-50 rounded-none border-0 bg-white dark:bg-secondary-950' : ''"
  >
    <!-- Toolbar -->
    <div
      class="flex flex-wrap items-center gap-0.5 border-b border-secondary-200 bg-secondary-50 px-1.5 py-1 dark:border-secondary-800 dark:bg-secondary-900"
    >
      <template v-if="view !== 'preview' && !disabled">
        <button type="button" :title="t('editor.bold')" :class="TOOL_CLASS" @mousedown.prevent @click="wrap('**')">
          <span class="icon-[annon--text-bold] size-4" aria-hidden="true" />
        </button>
        <button type="button" :title="t('editor.italic')" :class="TOOL_CLASS" @mousedown.prevent @click="wrap('*')">
          <span class="icon-[annon--text-italic] size-4" aria-hidden="true" />
        </button>
        <button type="button" :title="t('editor.strikethrough')" :class="TOOL_CLASS" @mousedown.prevent @click="wrap('~~')">
          <span class="icon-[annon--text-strikethrough] size-4" aria-hidden="true" />
        </button>
        <button type="button" :title="t('editor.inline_code')" :class="TOOL_CLASS" @mousedown.prevent @click="wrap('`')">
          <span class="icon-[annon--code] size-4" aria-hidden="true" />
        </button>

        <span class="mx-1 h-4 w-px bg-secondary-200 dark:bg-secondary-700" aria-hidden="true" />

        <button
          type="button" :title="t('editor.heading_1')" :class="[TOOL_CLASS, 'px-1.5 text-xs font-semibold']"
          @mousedown.prevent @click="prefixLines('# ')"
        >
          H1
        </button>
        <button
          type="button" :title="t('editor.heading_2')" :class="[TOOL_CLASS, 'px-1.5 text-xs font-semibold']"
          @mousedown.prevent @click="prefixLines('## ')"
        >
          H2
        </button>
        <button
          type="button" :title="t('editor.heading_3')" :class="[TOOL_CLASS, 'px-1.5 text-xs font-semibold']"
          @mousedown.prevent @click="prefixLines('### ')"
        >
          H3
        </button>

        <span class="mx-1 h-4 w-px bg-secondary-200 dark:bg-secondary-700" aria-hidden="true" />

        <button type="button" :title="t('editor.bullet_list')" :class="TOOL_CLASS" @mousedown.prevent @click="prefixLines('- ')">
          <span class="icon-[annon--list-unordered] size-4" aria-hidden="true" />
        </button>
        <button type="button" :title="t('editor.numbered_list')" :class="TOOL_CLASS" @mousedown.prevent @click="prefixLines('1. ')">
          <span class="icon-[annon--list-ordered] size-4" aria-hidden="true" />
        </button>
        <button type="button" :title="t('editor.quote')" :class="TOOL_CLASS" @mousedown.prevent @click="prefixLines('> ')">
          <span class="icon-[annon--quotes] size-4" aria-hidden="true" />
        </button>
        <button type="button" :title="t('editor.code_block')" :class="TOOL_CLASS" @mousedown.prevent @click="insertBlock(CODE_BLOCK, 4)">
          <span class="icon-[annon--terminal] size-4" aria-hidden="true" />
        </button>

        <span class="mx-1 h-4 w-px bg-secondary-200 dark:bg-secondary-700" aria-hidden="true" />

        <button type="button" :title="t('editor.link')" :class="TOOL_CLASS" @mousedown.prevent @click="insertLink(false)">
          <span class="icon-[annon--link-1] size-4" aria-hidden="true" />
        </button>
        <button type="button" :title="t('editor.image')" :class="TOOL_CLASS" @mousedown.prevent @click="insertLink(true)">
          <span class="icon-[annon--image] size-4" aria-hidden="true" />
        </button>
        <button
          type="button" :title="t('editor.table')" :class="[TOOL_CLASS, 'px-1.5 text-xs font-medium']"
          @mousedown.prevent @click="insertBlock(TABLE, TABLE.length)"
        >
          {{ t('editor.table') }}
        </button>
      </template>

      <div class="flex-1" />

      <!-- View toggle -->
      <div class="flex items-center gap-0.5 rounded-md bg-secondary-100 p-0.5 dark:bg-secondary-800">
        <button
          v-for="v in VIEWS" :key="v.id" type="button"
          class="rounded px-2 py-0.5 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50"
          :class="view === v.id
            ? 'bg-white text-heading shadow-sm dark:bg-secondary-950 dark:text-secondary-100'
            : 'text-muted hover:text-heading dark:hover:text-secondary-100'" @click="view = v.id"
        >
          {{ t(v.label) }}
        </button>
      </div>

      <button
        type="button" :title="fullscreen ? t('editor.exit_fullscreen') : t('editor.fullscreen')"
        :class="[TOOL_CLASS, 'ml-1']" @click="fullscreen = !fullscreen"
      >
        <span :class="fullscreen ? 'icon-[annon--minimize]' : 'icon-[annon--maximize]'" class="size-4" aria-hidden="true" />
      </button>
    </div>

    <!-- Body -->
    <div
      class="flex min-h-0"
      :class="[fullscreen ? 'flex-1' : '', view === 'split' ? 'divide-x divide-secondary-200 dark:divide-secondary-800' : '']"
      @paste="onPaste"
    >
      <textarea
        v-if="view !== 'preview'" ref="textareaRef" :value="modelValue" :placeholder="placeholder"
        :disabled="disabled" :rows="minRows"
        class="w-full resize-y bg-white px-3 py-2 font-mono text-[13px] leading-relaxed text-secondary-900 placeholder:text-muted focus:outline-none disabled:cursor-not-allowed disabled:opacity-50 dark:bg-secondary-950 dark:text-secondary-100"
        :class="[view === 'split' ? 'w-1/2' : '', fullscreen ? 'h-full resize-none' : '']"
        @input="emit('update:modelValue', ($event.target as HTMLTextAreaElement).value)"
        @keydown="onKeydown"
      />
      <div
        v-if="view !== 'edit'"
        class="prose prose-sm prose-secondary max-w-none overflow-y-auto bg-white px-3 py-2 dark:prose-invert dark:bg-secondary-950"
        :class="[view === 'split' ? 'w-1/2' : 'w-full', fullscreen ? 'h-full' : '']"
      >
        <div v-if="rendered" v-html="rendered" />
        <p v-else class="text-sm text-muted">
          {{ t('editor.preview_empty') }}
        </p>
      </div>
    </div>
  </div>
</template>
