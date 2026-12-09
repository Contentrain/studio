<script setup lang="ts">
const props = defineProps<{
  models: readonly { id: string, name: string, kind: string, type: string, fields: Readonly<Record<string, unknown>>, domain: string, i18n: boolean }[]
  content: Readonly<Record<string, { count: number, locales: readonly string[] }>>
  /** May delete models (owner/admin, the `delete_model` tool's roles). */
  canDelete?: boolean
  workspaceId?: string
  projectId?: string
}>()

const emit = defineEmits<{
  select: [modelId: string]
}>()

const { t } = useContent()
const { toggle, isPinned, startDrag, endDrag } = useChatContext()
// Delete goes through the model route — not a chat prompt, so it costs no AI
// credits and keeps working when they have run out.
const brain = useContentBrain()
const { deleteModel } = useContentEditor()

// A pin button is a toggle, so the label has to name the direction it will go —
// tooltip and `aria-label` both read from here so the two can never drift.
function pinLabel(modelId: string) {
  return isPinned('model', modelId) ? t('content.unpin') : t('content.pin_model')
}

async function onDelete(model: { id: string, name: string }) {
  if (!props.workspaceId || !props.projectId) return
  const ok = await deleteModel(props.workspaceId, props.projectId, model.id)
  if (!ok) return
  await brain.invalidate(props.projectId)
  await brain.sync(props.workspaceId, props.projectId)
}

function onPin(e: Event, model: { id: string, name: string, kind: string }) {
  e.stopPropagation()
  toggle({
    type: 'model',
    label: model.name,
    sublabel: model.kind,
    modelId: model.id,
    modelName: model.name,
  })
}

function onDragStart(e: DragEvent, model: { id: string, name: string, kind: string }) {
  startDrag(e, {
    type: 'model',
    label: model.name,
    sublabel: model.kind,
    modelId: model.id,
    modelName: model.name,
  })
}
</script>

<template>
  <div class="py-2">
    <div
      v-for="model in models"
      :key="model.id"
      class="group flex items-center"
    >
      <button
        type="button"
        draggable="true"
        class="flex min-w-0 flex-1 items-center gap-3 px-5 py-2.5 text-left transition-colors hover:bg-secondary-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-primary-500/50 dark:hover:bg-secondary-900"
        @click="emit('select', model.id)"
        @dragstart="onDragStart($event, model)"
        @dragend="endDrag"
      >
        <div class="flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary-100 dark:bg-secondary-800">
          <span :class="getModelKindIcon(model.kind ?? model.type)" class="size-4 text-muted" aria-hidden="true" />
        </div>
        <div class="min-w-0 flex-1">
          <div class="truncate text-sm font-medium text-heading dark:text-secondary-100">
            {{ model.name }}
          </div>
          <div class="flex items-center gap-2 text-xs text-muted">
            <span>{{ model.kind ?? model.type }}</span>
            <span v-if="content[model.id]?.locales">
              · {{ t('content.locale_count', { count: content[model.id]!.locales.length }) }}
            </span>
          </div>
        </div>
        <span class="icon-[annon--chevron-right] size-4 shrink-0 text-muted" aria-hidden="true" />
      </button>
      <!-- Delete model: two clicks -->
      <MoleculesDeleteModelConfirm v-if="canDelete" v-slot="{ arm }" @confirm="onDelete(model)">
        <AtomsTooltip :text="t('content.delete_model')">
          <button
            type="button"
            :aria-label="t('content.delete_model')"
            class="reveal-on-hover shrink-0 rounded-md p-1 text-muted transition-[color,opacity] hover:text-danger-500 hover:opacity-100 group-hover:opacity-60 focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50"
            @click="arm"
          >
            <span class="icon-[annon--trash] size-3.5" aria-hidden="true" />
          </button>
        </AtomsTooltip>
      </MoleculesDeleteModelConfirm>
      <!-- Pin to context -->
      <AtomsTooltip :text="pinLabel(model.id)">
        <button
          type="button"
          :aria-label="pinLabel(model.id)"
          :aria-pressed="isPinned('model', model.id)"
          class="reveal-on-hover mr-2 shrink-0 rounded-md p-1 transition-[color,opacity] focus-visible:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50"
          :class="isPinned('model', model.id)
            ? 'text-primary-500 opacity-100'
            : 'text-muted hover:opacity-100 group-hover:opacity-60'"
          @click="onPin($event, model)"
        >
          <span class="icon-[annon--pin] size-3.5" aria-hidden="true" />
        </button>
      </AtomsTooltip>
    </div>
  </div>
</template>
