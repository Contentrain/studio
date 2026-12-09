<script setup lang="ts">
import type { RelationLabelMap } from '~/composables/useRelationLabels'
import type { ScheduleWindow } from '~~/shared/utils/entry-schedule'
import { marked } from 'marked'
import { activeModelMetaKey, getFieldTypeKey, getModelFieldsKey, getFieldLabelKey, getNestedFieldLabelsKey, getUserFieldIdsKey, relationLabelsKey } from '~/utils/injection-keys'

const props = defineProps<{
  entries: Array<{ slug: string, frontmatter: Record<string, unknown>, body: string }>
  // Slug-keyed status map (`meta[slug].status`), symmetric with the collection
  // view's id-keyed map. Populated by the brain's per-slug document meta read.
  meta?: Record<string, unknown> | null
  workspaceId?: string
  projectId?: string
  modelId?: string
  locale?: string
  editable?: boolean
}>()

const emit = defineEmits<{
  saved: []
}>()

// Resolve a document's status from the slug-keyed meta map; the badge + PATCH
// live in the shared MoleculesEntryStatusPicker (also used by collections).
function getEntryStatus(slug: string): string | null {
  if (!props.meta) return null
  return (props.meta[slug] as { status?: string } | undefined)?.status ?? null
}

const { t } = useContent()
const { sanitize } = useSanitize()
const getFieldType = inject(getFieldTypeKey, () => 'string')
const getUserFieldIds = inject(getUserFieldIdsKey, () => [])
const getFieldLabel = inject(getFieldLabelKey, (fieldId: string) => fieldId)
const getNestedFieldLabels = inject(getNestedFieldLabelsKey, () => undefined)
const modelMeta = inject(activeModelMetaKey, computed(() => null))
const getModelFields = inject(getModelFieldsKey, () => ({}))
const relationLabels = inject(relationLabelsKey, ref<RelationLabelMap>({}))

const { toggle, isPinned, startDrag, endDrag } = useChatContext()

// A pin button is a toggle, so the label has to name the direction it will go —
// tooltip and `aria-label` both read from here so the two can never drift.
function pinLabel(kind: 'entry' | 'field', slug: string, fieldId?: string) {
  if (isPinned(kind, props.modelId ?? '', slug, fieldId)) return t('content.unpin')
  return kind === 'entry' ? t('content.pin_entry') : t('content.pin_field')
}

function renderMarkdown(md: string): string {
  return sanitize(marked.parse(md, { async: false }) as string)
}

// Context pin helpers
function pinEntry(e: Event, doc: { slug: string, frontmatter: Record<string, unknown>, body: string }) {
  e.stopPropagation()
  const meta = modelMeta.value
  if (!meta) return
  toggle({
    type: 'entry',
    label: (doc.frontmatter.title as string) || doc.slug,
    sublabel: meta.name,
    modelId: meta.id,
    modelName: meta.name,
    entryId: doc.slug,
    data: { ...doc.frontmatter, body: doc.body },
  })
}

function pinField(e: Event, slug: string, fieldId: string, value: unknown) {
  e.stopPropagation()
  const meta = modelMeta.value
  if (!meta) return
  toggle({
    type: 'field',
    label: getFieldLabel(fieldId),
    sublabel: typeof value === 'string' ? value.substring(0, 40) : String(value),
    modelId: meta.id,
    modelName: meta.name,
    entryId: slug,
    fieldId,
    data: value,
  })
}

function onEntryDragStart(e: DragEvent, doc: { slug: string, frontmatter: Record<string, unknown>, body: string }) {
  const meta = modelMeta.value
  if (!meta) return
  startDrag(e, {
    type: 'entry',
    label: (doc.frontmatter.title as string) || doc.slug,
    sublabel: meta.name,
    modelId: meta.id,
    modelName: meta.name,
    entryId: doc.slug,
    data: { ...doc.frontmatter, body: doc.body },
  })
}

function onFieldDragStart(e: DragEvent, slug: string, fieldId: string, value: unknown) {
  e.stopPropagation()
  const meta = modelMeta.value
  if (!meta) return
  startDrag(e, {
    type: 'field',
    label: getFieldLabel(fieldId),
    sublabel: typeof value === 'string' ? value.substring(0, 40) : String(value),
    modelId: meta.id,
    modelName: meta.name,
    entryId: slug,
    fieldId,
    data: value,
  })
}

// Delete goes through the content route behind a confirm — not a chat prompt,
// so it costs no AI credits and keeps working when they have run out. A
// document is deleted in every locale together (the engine's rule).
const brain = useContentBrain()
const { deleteEntries, saving: deleting } = useContentEditor()
const deleteTarget = ref<{ slug: string, title: string } | null>(null)
const deleteConfirmOpen = ref(false)

function deleteEntry(doc: { slug: string, frontmatter: Record<string, unknown> }) {
  deleteTarget.value = { slug: doc.slug, title: (doc.frontmatter.title as string) || doc.slug }
  deleteConfirmOpen.value = true
}

async function confirmDeleteEntry() {
  const target = deleteTarget.value
  if (!target || !props.workspaceId || !props.projectId || !props.modelId) return
  const ok = await deleteEntries(props.workspaceId, props.projectId, props.modelId, props.locale ?? 'en', [target.slug])
  if (!ok) return
  deleteConfirmOpen.value = false
  deleteTarget.value = null
  await brain.invalidate(props.projectId)
  await brain.sync(props.workspaceId, props.projectId)
}

// Modal edit state
const editModalOpen = ref(false)
const editModalEntryId = ref<string | null>(null)
const editModalEntryData = ref<Record<string, unknown>>({})
const editModalEntryTitle = ref<string | undefined>()

function openEditModal(doc: { slug: string, frontmatter: Record<string, unknown>, body: string }) {
  editModalEntryId.value = doc.slug
  editModalEntryData.value = { ...doc.frontmatter, body: doc.body }
  editModalEntryTitle.value = (doc.frontmatter.title as string) || doc.slug
  editModalOpen.value = true
}

function handleModalSaved() {
  emit('saved')
}
</script>

<template>
  <div>
    <div class="divide-y divide-secondary-100 dark:divide-secondary-800">
      <details
        v-for="doc in entries"
        :key="doc.slug"
        class="group/entry"
        draggable="true"
        @dragstart="onEntryDragStart($event, doc)"
        @dragend="endDrag"
      >
        <summary class="flex items-center gap-3 px-5 py-3 text-sm transition-colors hover:bg-secondary-50 dark:hover:bg-secondary-900">
          <span class="icon-[annon--chevron-right] size-3.5 shrink-0 text-muted transition-transform group-open/entry:rotate-90" aria-hidden="true" />
          <span class="icon-[annon--file-text] size-4 shrink-0 text-muted" aria-hidden="true" />
          <span class="min-w-0 flex-1 truncate font-medium text-heading dark:text-secondary-100">
            {{ (doc.frontmatter.title as string) || doc.slug }}
          </span>
          <!-- Edit entry (modal) -->
          <AtomsTooltip v-if="editable" :text="t('content.edit_entry')">
            <button
              type="button"
              class="reveal-on-hover shrink-0 rounded-md p-0.5 text-muted transition-[color,opacity] hover:text-primary-500 hover:opacity-100 group-hover/entry:opacity-60 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50"
              :aria-label="t('content.edit_entry')"
              @click.prevent="openEditModal(doc)"
            >
              <span class="icon-[annon--edit-2] size-3" aria-hidden="true" />
            </button>
          </AtomsTooltip>
          <!-- Delete entry -->
          <AtomsTooltip v-if="editable" :text="t('content.delete_entry')">
            <button
              type="button"
              :aria-label="t('content.delete_entry')"
              class="reveal-on-hover shrink-0 rounded-md p-0.5 text-muted transition-[color,opacity] hover:text-danger-500 hover:opacity-100 group-hover/entry:opacity-60 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50"
              @click.prevent="deleteEntry(doc)"
            >
              <span class="icon-[annon--trash] size-3" aria-hidden="true" />
            </button>
          </AtomsTooltip>
          <!-- Pin entry -->
          <AtomsTooltip :text="pinLabel('entry', doc.slug)">
            <button
              type="button"
              :aria-label="pinLabel('entry', doc.slug)"
              :aria-pressed="isPinned('entry', modelId ?? '', doc.slug)"
              class="reveal-on-hover shrink-0 rounded-md p-0.5 transition-[color,opacity] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50"
              :class="isPinned('entry', modelId ?? '', doc.slug)
                ? 'text-primary-500 opacity-100'
                : 'text-muted hover:opacity-100 group-hover/entry:opacity-60'"
              @click="pinEntry($event, doc)"
            >
              <span class="icon-[annon--pin] size-3" aria-hidden="true" />
            </button>
          </AtomsTooltip>
          <!-- Status badge + picker (shared with the collection view) -->
          <MoleculesEntryStatusPicker
            :status="getEntryStatus(doc.slug)"
            :schedule="(meta?.[doc.slug] as ScheduleWindow | undefined)"
            :entry-id="doc.slug"
            :workspace-id="workspaceId" :project-id="projectId" :model-id="modelId"
            :locale="locale" :editable="editable" @saved="emit('saved')"
          />
        </summary>
        <div class="space-y-3 px-5 pb-4 pt-1">
          <!-- Schema fields first -->
          <template v-for="fieldId in getUserFieldIds()" :key="fieldId">
            <div
              v-if="fieldId in doc.frontmatter"
              class="group/field"
              draggable="true"
              @dragstart="onFieldDragStart($event, doc.slug, fieldId, doc.frontmatter[fieldId])"
              @dragend="endDrag"
            >
              <div class="flex items-center gap-1">
                <AtomsSectionLabel :label="getFieldLabel(fieldId)" class="flex-1 px-0 py-0" />
                <!-- Pin field -->
                <AtomsTooltip :text="pinLabel('field', doc.slug, fieldId)">
                  <button
                    type="button"
                    :aria-label="pinLabel('field', doc.slug, fieldId)"
                    :aria-pressed="isPinned('field', modelId ?? '', doc.slug, fieldId)"
                    class="reveal-on-hover shrink-0 rounded-md p-0.5 transition-[color,opacity] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50"
                    :class="isPinned('field', modelId ?? '', doc.slug, fieldId)
                      ? 'text-info-500 opacity-100'
                      : 'text-muted hover:opacity-100 group-hover/field:opacity-60'"
                    @click="pinField($event, doc.slug, fieldId, doc.frontmatter[fieldId])"
                  >
                    <span class="icon-[annon--pin] size-2.5" aria-hidden="true" />
                  </button>
                </AtomsTooltip>
              </div>
              <div class="mt-0.5">
                <AtomsContentFieldDisplay :type="getFieldType(fieldId)" :value="doc.frontmatter[fieldId]" :field-id="fieldId" :relation-labels="relationLabels[fieldId]" :sub-labels="getNestedFieldLabels(fieldId)" />
              </div>
            </div>
          </template>
          <!-- Extra frontmatter fields not in schema -->
          <template v-for="(value, key) in doc.frontmatter" :key="'extra-' + String(key)">
            <div
              v-if="!getUserFieldIds().includes(String(key))"
              class="group/field"
              draggable="true"
              @dragstart="onFieldDragStart($event, doc.slug, String(key), value)"
              @dragend="endDrag"
            >
              <div class="flex items-center gap-1">
                <AtomsSectionLabel :label="String(key)" class="flex-1 px-0 py-0" />
                <AtomsTooltip :text="pinLabel('field', doc.slug, String(key))">
                  <button
                    type="button"
                    :aria-label="pinLabel('field', doc.slug, String(key))"
                    :aria-pressed="isPinned('field', modelId ?? '', doc.slug, String(key))"
                    class="reveal-on-hover shrink-0 rounded-md p-0.5 transition-[color,opacity] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50"
                    :class="isPinned('field', modelId ?? '', doc.slug, String(key))
                      ? 'text-info-500 opacity-100'
                      : 'text-muted hover:opacity-100 group-hover/field:opacity-60'"
                    @click="pinField($event, doc.slug, String(key), value)"
                  >
                    <span class="icon-[annon--pin] size-2.5" aria-hidden="true" />
                  </button>
                </AtomsTooltip>
              </div>
              <div class="mt-0.5">
                <AtomsContentFieldDisplay type="string" :value="value" :field-id="String(key)" />
              </div>
            </div>
          </template>
          <!-- Rendered markdown body -->
          <div
            v-if="doc.body"
            class="group/field"
            draggable="true"
            @dragstart="onFieldDragStart($event, doc.slug, 'body', doc.body)"
            @dragend="endDrag"
          >
            <div class="flex items-center gap-1">
              <AtomsSectionLabel label="body" class="flex-1 px-0 py-0" />
              <AtomsTooltip :text="pinLabel('field', doc.slug, 'body')">
                <button
                  type="button"
                  :aria-label="pinLabel('field', doc.slug, 'body')"
                  :aria-pressed="isPinned('field', modelId ?? '', doc.slug, 'body')"
                  class="reveal-on-hover shrink-0 rounded-md p-0.5 transition-[color,opacity] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50"
                  :class="isPinned('field', modelId ?? '', doc.slug, 'body')
                    ? 'text-info-500 opacity-100'
                    : 'text-muted hover:opacity-100 group-hover/field:opacity-60'"
                  @click="pinField($event, doc.slug, 'body', doc.body)"
                >
                  <span class="icon-[annon--pin] size-2.5" aria-hidden="true" />
                </button>
              </AtomsTooltip>
            </div>
            <div
              class="prose prose-sm prose-secondary mt-1 max-w-none rounded-lg bg-secondary-50 p-4 dark:prose-invert dark:bg-secondary-900"
              v-html="renderMarkdown(doc.body)"
            />
          </div>
        </div>
      </details>
    </div>
    <div class="border-t border-secondary-200 px-5 py-3 dark:border-secondary-800">
      <span class="text-xs text-muted">{{ entries.length }} documents</span>
    </div>

    <!-- Edit modal -->
    <!-- Delete confirm -->
    <MoleculesConfirmDeleteDialog
      v-if="editable"
      v-model:open="deleteConfirmOpen"
      :title="t('content.delete_entry')"
      :description="t('content.delete_document_description', { title: deleteTarget?.title ?? '' })"
      :confirm-text="t('content.delete_confirm_word')"
      :confirm-label="t('content.delete_entry_confirm_label')"
      :delete-label="t('content.delete_entry')"
      :deleting="deleting"
      @confirm="confirmDeleteEntry"
    />

    <OrganismsContentEditModal
      v-if="editable && editModalEntryId"
      v-model:open="editModalOpen"
      :model-name="modelMeta?.name ?? ''"
      model-kind="document"
      :fields="(getModelFields() as Record<string, any>)"
      :entry-id="editModalEntryId"
      :entry-data="editModalEntryData"
      :entry-title="editModalEntryTitle"
      :workspace-id="workspaceId ?? ''"
      :project-id="projectId ?? ''"
      :model-id="modelId ?? ''"
      :locale="locale ?? 'en'"
      @saved="handleModalSaved"
    />
  </div>
</template>
