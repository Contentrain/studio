<script setup lang="ts">
import type { DeepReadonly } from 'vue'
import type { FieldDef } from '@contentrain/types'
import { PopoverContent, PopoverPortal, PopoverRoot, PopoverTrigger } from 'radix-vue'
import type { BranchReview } from '~~/shared/utils/branch-review'
import type { BranchRawDiff } from '~/composables/useBranches'
import { canSaveContent } from '~~/shared/utils/content-access'
import { entryDraftDefaults, newEntryId as generateNewEntryId } from '~~/shared/utils/new-entry'
import { fieldLabel, nestedFieldLabels, orderedFieldIds } from '~~/shared/utils/field-label'
import { activeModelMetaKey, getEntryTitleKey, getFieldLabelKey, getFieldTypeKey, getModelFieldsKey, getNestedFieldLabelsKey, getUserFieldIdsKey, relationLabelsKey, sendChatPromptKey } from '~/utils/injection-keys'

interface SnapshotModel {
  readonly id: string
  readonly name: string
  readonly kind: string
  readonly type: string
  readonly fields: Record<string, unknown> | Readonly<Record<string, unknown>>
  readonly domain: string
  readonly i18n: boolean
  readonly title_field?: string
}

// Accept both mutable and DeepReadonly variants from useSnapshot
type SnapshotData = {
  exists: boolean
  config: unknown
  models: readonly SnapshotModel[]
  content: Record<string, { count: number, locales: readonly string[] }>
  vocabulary?: Record<string, Record<string, string>> | null
  contentContext?: { lastOperation?: { tool?: string, model?: string, locale?: string, timestamp?: string }, stats?: { models?: number, entries?: number, locales?: string[] } } | null
}

const props = defineProps<{
  snapshot: DeepReadonly<SnapshotData> | SnapshotData | null
  snapshotLoading: boolean
  modelContent: unknown
  modelContentKind: string
  modelContentMeta?: Record<string, unknown> | null
  modelContentLoading: boolean
  activeModelId: string | null
  activeBranch?: string | null
  activeVocabulary?: boolean
  activeCdn?: boolean
  activeAssets?: boolean
  activeHealth?: boolean
  activeReceipts?: boolean
  branchReview?: DeepReadonly<BranchReview> | BranchReview | null
  branchReviewLoading?: boolean
  branchRaw?: DeepReadonly<BranchRawDiff> | BranchRawDiff | null
  branchRawLoading?: boolean
  branchMerging?: boolean
  workspaceId?: string
  projectId?: string
}>()

const emit = defineEmits<{
  'selectModel': [modelId: string]
  'back': []
  'update:locale': [locale: string]
  'sendChatPrompt': [text: string]
  'branchMerge': []
  'branchReject': []
  'branchRequestChanges': [comment: string]
  'branchResolveRequest': []
  'branchApprove': []
  'branchWithdrawApproval': []
  'branchLoadRaw': []
  'vocabularySave': [terms: Record<string, Record<string, string> | null>]
}>()

const { t } = useContent()
const { healthScore, hasIssues, criticalCount, errorCount, warningCount } = useProjectHealth()
const brain = useContentBrain()
const { isOwnerOrAdmin } = useWorkspaceRole()

// Write controls follow the caller's role, from the same check the routes make
// (they stay the authority). A viewer or reviewer used to see Edit everywhere
// and only learn at save time.
/** Content of the open model: `save_content`, within `allowedModels`. */
const editable = computed(() => canSaveContent(brain.access.value, props.activeModelId))
/**
 * Whether `access` is known yet. `editable` is false both while it loads and
 * when the role has no write rights; the rows show the difference instead of
 * silently dropping their actions, which read as "the editor locked".
 */
const accessState = computed(() => brain.accessState.value)
function retryAccess() {
  void brain.retrySync()
}
/** Vocabulary: `save_content`, project-wide. */
const vocabularyEditable = computed(() => canSaveContent(brain.access.value))
/** Model shape (add, delete, title field, form and comment settings) and moderation: owner/admin, as their routes and agent tools require. */
const managesModels = computed(() => isOwnerOrAdmin.value)

// Check if active model has form enabled (form config is on raw model definition)
const isFormEnabled = computed(() => {
  if (!props.activeModelId) return false
  const rawModel = brain.models.value.find(m => m.id === props.activeModelId)
  if (!rawModel) return false
  const form = (rawModel as unknown as { form?: { enabled?: boolean } }).form
  return form?.enabled === true
})

// Check if active model is a collection (only collections can have forms)
const isCollection = computed(() => {
  if (!activeModel.value) return false
  return activeModel.value.kind === 'collection' || activeModel.value.type === 'collection'
})

// Comments config lives next to `form` on the raw model definition
const isCommentsEnabled = computed(() => {
  if (!props.activeModelId) return false
  const rawModel = brain.models.value.find(m => m.id === props.activeModelId)
  if (!rawModel) return false
  const comments = (rawModel as unknown as { comments?: { enabled?: boolean } }).comments
  return comments?.enabled === true
})

// Collections and documents carry entries, so they can carry threads
const supportsComments = computed(() => {
  if (!activeModel.value) return false
  const kind = activeModel.value.kind ?? activeModel.value.type
  return kind === 'collection' || kind === 'document'
})

const modelSubTab = ref<'content' | 'submissions' | 'form' | 'comments' | 'comment-settings'>('content')

// Reset sub-tab when model changes
watch(() => props.activeModelId, () => {
  modelSubTab.value = 'content'
})

// Locale from config
const supportedLocales = computed(() => {
  const config = props.snapshot?.config as { locales?: { supported?: string[], default?: string } } | null
  return config?.locales?.supported ?? ['en']
})

const currentLocale = defineModel<string>('locale', { default: 'en' })

const activeModel = computed(() =>
  props.snapshot?.models.find(m => m.id === props.activeModelId) ?? null,
)

// One load per model/locale for every surface beneath: the collection rows,
// the singleton and document views, the filter axes. Before this the
// collection view loaded them for its filters alone and the read views
// printed relation refs raw.
const { relationLabels } = useRelationLabels(activeModel, currentLocale)

/** Approvals only exist on a review project; so does anything that records them. */
const reviewWorkflow = computed(() => (props.snapshot?.config as { workflow?: string } | null)?.workflow === 'review')

const panelState = computed(() => {
  if (props.activeBranch) return 'branch'
  if (props.activeVocabulary) return 'vocabulary'
  if (props.activeCdn) return 'cdn'
  if (props.activeAssets) return 'assets'
  if (props.activeHealth) return 'health'
  if (props.activeReceipts) return 'receipts'
  if (props.activeModelId) return 'model'
  return 'overview'
})

// Project stats from context.json or computed from snapshot
const stats = computed(() => {
  if (!props.snapshot?.exists) return null
  const ctx = props.snapshot.contentContext?.stats
  return {
    models: ctx?.models ?? props.snapshot.models.length,
    entries: ctx?.entries ?? Object.values(props.snapshot.content).reduce((sum, c) => sum + c.count, 0),
    locales: ctx?.locales ?? [],
  }
})

// Vocabulary terms
const vocabularyTerms = computed(() => {
  const vocab = props.snapshot?.vocabulary
  if (!vocab) return []
  return Object.entries(vocab)
})

// Schema-aware field utilities
function getFieldType(fieldId: string): string {
  if (!activeModel.value?.fields) return 'string'
  const fields = activeModel.value.fields as Record<string, FieldDef>
  return fields[fieldId]?.type ?? 'string'
}

// ── Title field picker ─────────────────────────────────────
// Written through a direct PATCH rather than the chat agent, unlike the other
// actions in this header. An MCP write takes ~18s; a radio button that stays
// unconfirmed that long reads as broken. The chat path still works — the agent
// calls `contentrain_model_save` — so nothing is lost by not routing through it.
const titleFieldOpen = ref(false)
const titleFieldSaving = ref(false)
const titleFieldError = ref('')

const titleFieldChoices = computed(() => titleFieldOptions(activeModel.value))
const currentTitleField = computed(() => resolveTitleFieldId(activeModel.value))

async function setTitleField(field: string) {
  if (!props.workspaceId || !props.projectId || !props.activeModelId) return
  if (field === activeModel.value?.title_field) {
    titleFieldOpen.value = false
    return
  }

  titleFieldSaving.value = true
  titleFieldError.value = ''
  try {
    await $fetch(`/api/workspaces/${props.workspaceId}/projects/${props.projectId}/models/${props.activeModelId}`, {
      method: 'PATCH',
      body: { titleField: field },
    })
    // The list titles read from the brain, so it has to be re-synced before the
    // change is visible. The endpoint invalidates the server cache; this drops
    // the client's copy and pulls the new definition back down — the same pair
    // the project page uses after a merge.
    await brain.invalidate(props.projectId)
    await brain.sync(props.workspaceId, props.projectId)
    titleFieldOpen.value = false
  }
  catch {
    titleFieldError.value = t('content.title_field_error')
  }
  finally {
    titleFieldSaving.value = false
  }
}

// The model now declares which field titles its entries. The old guess ranked
// `slug` alongside `string`, which is why articles listed by slug; it lives on
// as a fallback in shared/utils/entry-title.ts, shared with relation labels so
// one entry cannot be titled two different ways in two places.
function getEntryTitle(entry: Record<string, unknown>, fallback: string): string {
  return resolveEntryTitle(entry, activeModel.value, fallback)
}

function getUserFieldIds(): string[] {
  return orderedFieldIds(activeModel.value?.fields as Record<string, unknown> | undefined)
}

/**
 * What a field is called. Models have carried `FieldDef.label` since types 1.x;
 * until now every surface showed the raw id, which is why an editor saw
 * `is_category_hero` on a checkbox. A dictionary's ids are keys, not names, so
 * they are left exactly as they are.
 */
function getFieldLabel(fieldId: string): string {
  const fields = (activeModel.value?.fields ?? {}) as Record<string, FieldDef>
  return fieldLabel(fieldId, fields[fieldId], {
    locale: currentLocale.value,
    humanize: activeModel.value?.kind !== 'dictionary',
  })
}

/** The same rule, one level down: `image.alt`, `actions[].newTab`. */
function getNestedFieldLabels(fieldId: string): Record<string, string> | undefined {
  const fields = (activeModel.value?.fields ?? {}) as Record<string, FieldDef>
  return nestedFieldLabels(fields[fieldId], { locale: currentLocale.value })
}

// Provide utilities to child components
function arrayToObjectMap(arr: Record<string, unknown>[]): Record<string, Record<string, unknown>> {
  const map: Record<string, Record<string, unknown>> = {}
  arr.forEach((entry, idx) => {
    const id = (entry.id as string) ?? (entry.ID as string) ?? `entry-${idx}`
    map[id] = entry
  })
  return map
}

// Model metadata for context chips
const activeModelMeta = computed(() => activeModel.value
  ? { id: activeModel.value.id, name: activeModel.value.name, kind: activeModel.value.kind }
  : null,
)

function getModelFields(): Record<string, unknown> {
  return (activeModel.value?.fields ?? {}) as Record<string, unknown>
}

function sendChatPrompt(text: string) {
  emit('sendChatPrompt', text)
}

// A status change or an entry save in a list re-syncs in place, as the
// dictionary does: the user stays on the list and sees the change on it.
// Sending them back to the overview left the list on the pre-write copy.
const { refreshAfterWrite } = useContentRefresh()
function refreshEntries() {
  void refreshAfterWrite(props.workspaceId, props.projectId)
}

// ── New entry / delete model: direct, not through chat ─────
// Both used to be chat prompts, so each click was a whole AI turn that
// reserved credits — and once the credits ran out, the chat input locked and
// took creating and deleting with it. They now go through the content routes,
// under the same permission and review rules as a manual save.
const { deleteModel: deleteModelRequest } = useContentEditor()

const newEntryOpen = ref(false)
const newEntryId = ref('')
const newEntryDraft = ref<Record<string, unknown>>({})

const activeKind = computed(() => activeModel.value?.kind ?? activeModel.value?.type ?? '')

/** Slugs this model already uses in this locale: document slugs, or a collection's `slug` field values. */
const existingSlugs = computed(() => {
  const content = props.modelContent
  if (activeKind.value === 'document' && Array.isArray(content))
    return (content as Array<{ slug?: unknown }>).map(d => d?.slug).filter((s): s is string => typeof s === 'string')
  const fields = (activeModel.value?.fields ?? {}) as Record<string, FieldDef>
  const slugField = Object.entries(fields).find(([, def]) => def?.type === 'slug')?.[0]
  if (!slugField || !content || typeof content !== 'object') return []
  const entries = Array.isArray(content) ? content : Object.values(content as Record<string, unknown>)
  return entries
    .map(e => (e && typeof e === 'object' ? (e as Record<string, unknown>)[slugField] : undefined))
    .filter((s): s is string => typeof s === 'string' && s.length > 0)
})

function addEntry() {
  if (!activeModel.value) return
  newEntryId.value = activeKind.value === 'collection' ? generateNewEntryId() : ''
  newEntryDraft.value = entryDraftDefaults(activeModel.value.fields as Record<string, FieldDef>)
  newEntryOpen.value = true
}

// The model view stays open after a new entry, like the dictionary view after a
// save: the brain is re-synced so the list reads the merged file again.
async function refreshContent() {
  if (!props.workspaceId || !props.projectId) return
  await brain.invalidate(props.projectId)
  await brain.sync(props.workspaceId, props.projectId)
}

async function deleteModel() {
  if (!activeModel.value || !props.workspaceId || !props.projectId) return
  const ok = await deleteModelRequest(props.workspaceId, props.projectId, activeModel.value.id)
  if (!ok) return
  emit('back')
  await refreshContent()
}

// Defining a model is a conversation (the agent asks what to manage), so it
// stays in chat — and the button says it uses AI credits.
function addModel() {
  sendChatPrompt('Create a new content model. Ask me what kind of content I want to manage.')
}

provide(getFieldTypeKey, getFieldType)
provide(getEntryTitleKey, getEntryTitle)
provide(getUserFieldIdsKey, getUserFieldIds)
provide(getFieldLabelKey, getFieldLabel)
provide(getNestedFieldLabelsKey, getNestedFieldLabels)
provide(activeModelMetaKey, activeModelMeta)
provide(getModelFieldsKey, getModelFields)
provide(relationLabelsKey, relationLabels)
provide(sendChatPromptKey, sendChatPrompt)
</script>

<template>
  <div class="flex h-full flex-col">
    <!-- Header -->
    <div class="flex h-14 shrink-0 items-center gap-2 border-b border-secondary-200 px-5 dark:border-secondary-800">
      <AtomsIconButton
        v-if="panelState === 'model' || panelState === 'branch' || panelState === 'vocabulary' || panelState === 'cdn' || panelState === 'assets' || panelState === 'health' || panelState === 'receipts'" icon="icon-[annon--arrow-left]" :label="t('common.back')"
        @click="emit('back')"
      />
      <AtomsHeadingText :level="3" size="xs" truncate class="flex-1">
        <template v-if="panelState === 'branch'">
          {{ branchReview?.info.modelName ?? t('review.title') }}
        </template>
        <template v-else-if="panelState === 'cdn'">
          {{ t('cdn.title') }}
        </template>
        <template v-else-if="panelState === 'assets'">
          {{ t('media.title') }}
        </template>
        <template v-else-if="panelState === 'health'">
          {{ t('health.title') }}
        </template>
        <template v-else-if="panelState === 'receipts'">
          {{ t('receipts.title') }}
        </template>
        <template v-else-if="panelState === 'vocabulary'">
          {{ t('content.vocabulary') }}
        </template>
        <template v-else-if="panelState === 'model' && activeModel">
          {{ activeModel.name }}
        </template>
        <template v-else>
          {{ t('content.title') }}
        </template>
      </AtomsHeadingText>
      <!-- Vocabulary header: locale + count -->
      <template v-if="panelState === 'vocabulary'">
        <AtomsBadge variant="secondary" size="sm" class="ml-auto">
          {{ vocabularyTerms.length }}
        </AtomsBadge>
        <AtomsFormSelect
          v-if="supportedLocales.length > 1"
          :model-value="currentLocale"
          :options="supportedLocales.map(l => ({ value: l, label: l.toUpperCase() }))"
          size="sm"
          @update:model-value="currentLocale = $event"
        />
      </template>
      <!-- Health score in header -->
      <AtomsHealthScoreBadge v-if="panelState === 'health' && healthScore !== null" :score="healthScore" size="sm" class="ml-auto" />
      <!-- Branch badge -->
      <AtomsBadge v-if="panelState === 'branch'" variant="warning" size="sm" class="ml-auto">
        <span class="icon-[annon--arrow-swap] mr-1 size-3" aria-hidden="true" />
        review
      </AtomsBadge>
      <!-- Overview actions -->
      <div v-if="panelState === 'overview' && managesModels && snapshot?.exists" class="ml-auto">
        <AtomsIconButton
          icon="icon-[annon--plus]"
          :label="t('content.add_model_ai')"
          size="sm"
          @click="addModel"
        />
      </div>
      <div v-if="panelState === 'model'" class="ml-auto flex shrink-0 items-center gap-2">
        <!-- Add entry (collection / document) -->
        <AtomsIconButton
          v-if="editable && activeModel && (activeModel.kind === 'collection' || activeModel.type === 'collection' || activeModel.kind === 'document' || activeModel.type === 'document')"
          icon="icon-[annon--plus]"
          :label="t('content.add_entry')"
          size="sm"
          @click="addEntry"
        />
        <!-- Delete model: two clicks, keyed so a model switch disarms it -->
        <MoleculesDeleteModelConfirm
          v-if="managesModels && activeModel"
          :key="activeModel.id"
          v-slot="{ arm }"
          @confirm="deleteModel"
        >
          <AtomsIconButton
            icon="icon-[annon--trash]"
            :label="t('content.delete_model')"
            size="sm"
            @click="arm"
          />
        </MoleculesDeleteModelConfirm>
        <!-- Title field. Not behind the forms gate: which field titles an entry
             is part of the model contract, not a forms feature. -->
        <PopoverRoot v-if="managesModels && activeModel && activeModel.kind !== 'dictionary'" v-model:open="titleFieldOpen">
          <PopoverTrigger as-child>
            <AtomsIconButton
              icon="icon-[annon--text]"
              :label="t('content.title_field')"
              size="sm"
            />
          </PopoverTrigger>
          <PopoverPortal>
            <PopoverContent
              side="bottom"
              align="end"
              :side-offset="6"
              :collision-padding="8"
              class="z-50 w-64 rounded-lg border border-secondary-200 bg-white p-3 shadow-lg dark:border-secondary-700 dark:bg-secondary-900"
            >
              <p class="text-xs font-medium text-heading dark:text-secondary-100">
                {{ t('content.title_field') }}
              </p>
              <p class="mt-0.5 text-[11px] leading-relaxed text-muted">
                {{ t('content.title_field_description') }}
              </p>

              <p v-if="titleFieldChoices.length === 0" class="mt-2 text-[11px] text-muted">
                {{ t('content.title_field_none') }}
              </p>
              <div v-else class="mt-2 max-h-56 space-y-0.5 overflow-y-auto">
                <button
                  v-for="field in titleFieldChoices"
                  :key="field"
                  type="button"
                  :disabled="titleFieldSaving"
                  :aria-pressed="field === currentTitleField"
                  class="flex w-full items-center gap-2 rounded-md px-2 py-1.5 text-left text-xs transition-colors hover:bg-secondary-50 disabled:cursor-not-allowed disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:hover:bg-secondary-800"
                  :class="field === currentTitleField ? 'text-heading dark:text-secondary-100' : 'text-body dark:text-secondary-300'"
                  @click="setTitleField(field)"
                >
                  <span
                    class="size-3.5 shrink-0"
                    :class="field === currentTitleField ? 'icon-[annon--check-circle] text-primary-500' : 'icon-[annon--radio] text-disabled'"
                    aria-hidden="true"
                  />
                  <span class="min-w-0 flex-1 truncate font-mono">{{ field }}</span>
                </button>
              </div>

              <p v-if="titleFieldError" class="mt-2 text-[11px] text-danger-500">
                {{ titleFieldError }}
              </p>
            </PopoverContent>
          </PopoverPortal>
        </PopoverRoot>
        <!-- Locale switcher -->
        <AtomsFormSelect
          v-if="supportedLocales.length > 1" :model-value="currentLocale"
          :options="supportedLocales.map(l => ({ value: l, label: l.toUpperCase() }))" size="sm"
          @update:model-value="currentLocale = $event"
        />
        <AtomsBadge v-if="activeModel" variant="secondary" size="sm">
          {{ activeModel.kind ?? activeModel.type }}
        </AtomsBadge>
      </div>
    </div>

    <!-- Body -->
    <div class="flex-1 overflow-y-auto">
      <!-- BRANCH DIFF -->
      <template v-if="panelState === 'branch'">
        <div v-if="branchReviewLoading" class="space-y-3 p-5">
          <AtomsSkeleton v-for="i in 4" :key="i" variant="custom" class="h-12 w-full rounded-lg" />
        </div>
        <OrganismsBranchReviewView
          v-else-if="branchReview"
          :review="(branchReview as BranchReview)"
          :raw="(branchRaw as BranchRawDiff | null)"
          :raw-loading="branchRawLoading"
          :merging="branchMerging"
          @merge="emit('branchMerge')"
          @reject="emit('branchReject')"
          @request-changes="emit('branchRequestChanges', $event)"
          @resolve-request="emit('branchResolveRequest')"
          @approve="emit('branchApprove')"
          @withdraw-approval="emit('branchWithdrawApproval')"
          @load-raw="emit('branchLoadRaw')"
        />
        <div v-else class="p-5">
          <AtomsEmptyState icon="icon-[annon--arrow-swap]" :title="t('branch.no_changes')" />
        </div>
      </template>

      <!-- CDN -->
      <template v-else-if="panelState === 'cdn'">
        <OrganismsCDNPanel
          v-if="workspaceId && projectId"
          :workspace-id="workspaceId"
          :project-id="projectId"
        />
        <OrganismsDeployHookPanel
          v-if="workspaceId && projectId"
          :workspace-id="workspaceId"
          :project-id="projectId"
        />
      </template>

      <!-- ASSETS -->
      <template v-else-if="panelState === 'assets'">
        <OrganismsAssetManager
          v-if="workspaceId && projectId"
          :workspace-id="workspaceId"
          :project-id="projectId"
          editable
        />
      </template>

      <!-- VOCABULARY -->
      <template v-else-if="panelState === 'vocabulary'">
        <OrganismsContentVocabularyView
          :terms="vocabularyTerms"
          :locale="currentLocale"
          :editable="vocabularyEditable"
          @save="emit('vocabularySave', $event)"
        />
      </template>

      <!-- HEALTH DASHBOARD -->
      <template v-else-if="panelState === 'receipts'">
        <OrganismsExecutionReceiptsPanel
          v-if="workspaceId && projectId"
          :workspace-id="workspaceId"
          :project-id="projectId"
        />
      </template>

      <template v-else-if="panelState === 'health'">
        <OrganismsProjectHealthDashboard
          v-if="workspaceId && projectId"
          :workspace-id="workspaceId"
          :project-id="projectId"
          @back="emit('back')"
          @send-chat-prompt="emit('sendChatPrompt', $event)"
        />
      </template>

      <!-- OVERVIEW -->
      <template v-else-if="panelState === 'overview'">
        <div v-if="snapshotLoading || !snapshot" class="space-y-2 p-5">
          <AtomsSkeleton variant="custom" class="h-8 w-full rounded-lg" />
          <AtomsSkeleton v-for="i in 4" :key="i" variant="custom" class="h-14 w-full rounded-lg" />
        </div>
        <div v-else-if="!snapshot.exists" class="p-5">
          <AtomsEmptyState
            illustration="/illustrations/initialize-project.webp"
            :title="t('content.not_found_title')"
            :description="t('content.not_found_description')"
          />
        </div>
        <template v-else-if="snapshot && snapshot.models.length > 0">
          <!-- Migration setup (only renders when the repo came from Contentrain Migrate) -->
          <OrganismsMigrationSetupSummary
            v-if="workspaceId && projectId"
            :workspace-id="workspaceId"
            :project-id="projectId"
            :models="snapshot.models"
            :content="snapshot.content"
            :review-workflow="reviewWorkflow"
          />
          <!-- Project stats bar -->
          <MoleculesContentStatsBar
            v-if="stats"
            :model-count="stats.models"
            :entry-count="stats.entries"
            :locales="stats.locales"
            :health-score="healthScore ?? 0"
            @view-health="emit('selectModel', '__health__')"
          />

          <!-- Schema warning banner -->
          <MoleculesSchemaWarningBanner
            v-if="hasIssues"
            :critical-count="criticalCount"
            :error-count="errorCount"
            :warning-count="warningCount"
            @view-details="emit('selectModel', '__health__')"
            @dismiss="() => {}"
          />

          <!-- What has been run under an approval. Only where approvals exist:
               an auto-merge project records nothing and would read an empty
               list as a broken feature. -->
          <button
            v-if="reviewWorkflow"
            type="button"
            class="mx-4 mb-2 flex w-[calc(100%-2rem)] items-center gap-2 rounded-lg border border-secondary-200 px-3 py-2 text-left text-sm text-body transition-colors hover:bg-secondary-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50 dark:border-secondary-800 dark:text-secondary-300 dark:hover:bg-secondary-900"
            @click="emit('selectModel', '__receipts__')"
          >
            <span class="icon-[annon--file-text] size-4 shrink-0 text-muted" aria-hidden="true" />
            {{ t('receipts.view') }}
            <span class="icon-[annon--chevron-right] ml-auto size-4 shrink-0 text-muted" aria-hidden="true" />
          </button>

          <!-- Model list -->
          <OrganismsContentModelList
            :models="snapshot.models"
            :content="snapshot.content" :can-delete="managesModels"
            :workspace-id="workspaceId" :project-id="projectId"
            @select="emit('selectModel', $event)"
          />
        </template>
        <div v-else class="p-5">
          <AtomsEmptyState
            icon="icon-[annon--box]" :title="t('content.no_models_title')"
            :description="t('content.no_models_description')"
          />
        </div>
      </template>

      <!-- MODEL CONTENT -->
      <template v-else-if="panelState === 'model'">
        <!-- Tab switcher: Content + Form (collections) + Submissions (form enabled) -->
        <AtomsTabBar
          v-if="isCollection || supportsComments"
          v-model="modelSubTab"
          :tabs="[
            { value: 'content', label: t('forms.tab_content') },
            ...(isFormEnabled ? [{ value: 'submissions' as const, label: t('forms.tab_submissions') }] : []),
            ...(isCollection ? [{ value: 'form' as const, label: t('forms.tab_form_settings') }] : []),
            ...(isCommentsEnabled ? [{ value: 'comments' as const, label: t('comments.tab_comments') }] : []),
            ...(supportsComments ? [{ value: 'comment-settings' as const, label: t('comments.tab_settings') }] : []),
          ]"
        />

        <!-- Submissions tab -->
        <OrganismsSubmissionListView
          v-if="isFormEnabled && modelSubTab === 'submissions' && workspaceId && projectId && activeModelId"
          :workspace-id="workspaceId"
          :project-id="projectId"
          :model-id="activeModelId"
          :editable="managesModels"
        />

        <!-- Form settings tab -->
        <OrganismsFormConfigSection
          v-else-if="modelSubTab === 'form' && workspaceId && projectId && activeModelId"
          :workspace-id="workspaceId"
          :project-id="projectId"
          :model-id="activeModelId"
          :editable="managesModels"
        />

        <!-- Comments moderation tab -->
        <OrganismsCommentModerationView
          v-else-if="isCommentsEnabled && modelSubTab === 'comments' && workspaceId && projectId && activeModelId"
          :workspace-id="workspaceId"
          :project-id="projectId"
          :model-id="activeModelId"
          :editable="managesModels"
        />

        <!-- Comment settings tab -->
        <OrganismsCommentsConfigSection
          v-else-if="modelSubTab === 'comment-settings' && workspaceId && projectId && activeModelId"
          :workspace-id="workspaceId"
          :project-id="projectId"
          :model-id="activeModelId"
          :editable="managesModels"
        />

        <!-- Content tab (default) -->
        <template v-else-if="modelSubTab === 'content' || !isCollection">
          <!-- Sync failed before write access was known: say so and offer a
               retry, rather than leave the rows looking locked. -->
          <div
            v-if="accessState === 'failed'" role="alert" data-testid="content-access-error"
            class="mx-5 mt-4 flex items-center gap-3 rounded-lg border border-danger-200 bg-danger-50 px-3 py-2 text-sm text-danger-700 dark:border-danger-900 dark:bg-danger-950 dark:text-danger-300"
          >
            <span class="icon-[annon--alert-triangle] size-4 shrink-0" aria-hidden="true" />
            <span class="min-w-0 flex-1">{{ t('content.access_load_error') }}</span>
            <AtomsBaseButton size="sm" @click="retryAccess">
              {{ t('chat.retry') }}
            </AtomsBaseButton>
          </div>
          <div v-if="modelContentLoading" class="space-y-3 p-5">
            <AtomsSkeleton v-for="i in 6" :key="i" variant="custom" class="h-12 w-full rounded-lg" />
          </div>
          <div v-else-if="!modelContent" class="p-5">
            <AtomsEmptyState
              icon="icon-[annon--file]" :title="t('content.no_content_title')"
              :description="t('content.no_content_description')"
            />
          </div>
          <template v-else>
            <!-- Dictionary -->
            <!-- Saves re-sync in place: the editor stays on the key table. -->
            <OrganismsContentDictionaryView
              v-if="modelContentKind === 'dictionary' && typeof modelContent === 'object' && !Array.isArray(modelContent)"
              :content="(modelContent as Record<string, unknown>)" :meta="modelContentMeta"
              :workspace-id="workspaceId" :project-id="projectId" :model-id="activeModelId ?? undefined"
              :locale="currentLocale" :editable="editable"
            />
            <!-- Document -->
            <OrganismsContentDocumentView
              v-else-if="modelContentKind === 'document' && Array.isArray(modelContent)"
              :entries="(modelContent as Array<{ slug: string, frontmatter: Record<string, unknown>, body: string }>)"
              :meta="modelContentMeta"
              :workspace-id="workspaceId" :project-id="projectId" :model-id="activeModelId ?? undefined"
              :locale="currentLocale" :editable="editable" @saved="refreshEntries"
            />
            <!-- Collection (object-map) -->
            <OrganismsContentCollectionView
              v-else-if="modelContentKind === 'collection' && typeof modelContent === 'object' && !Array.isArray(modelContent)"
              :content="(modelContent as Record<string, Record<string, unknown>>)" :meta="modelContentMeta"
              :workspace-id="workspaceId" :project-id="projectId" :model-id="activeModelId ?? undefined"
              :locale="currentLocale" :editable="editable" :access-state="accessState"
              @saved="refreshEntries" @retry-access="retryAccess"
            />
            <!-- Collection (array) -->
            <OrganismsContentCollectionView
              v-else-if="Array.isArray(modelContent)"
              :content="arrayToObjectMap(modelContent as Record<string, unknown>[])" :workspace-id="workspaceId"
              :project-id="projectId" :model-id="activeModelId ?? undefined" :locale="currentLocale" :editable="editable"
              :access-state="accessState" @saved="refreshEntries" @retry-access="retryAccess"
            />
            <!-- Singleton -->
            <OrganismsContentSingletonView
              v-else-if="typeof modelContent === 'object'"
              :content="(modelContent as Record<string, unknown>)" :workspace-id="workspaceId" :project-id="projectId"
              :model-id="activeModelId ?? undefined" :locale="currentLocale" :editable="editable" @saved="emit('back')"
            />
          </template>
        </template>
      </template>
    </div>

    <!-- New entry: a draft in the edit form, written only on submit -->
    <OrganismsContentEditModal
      v-if="editable && activeModel && workspaceId && projectId && (activeKind === 'collection' || activeKind === 'document')"
      v-model:open="newEntryOpen"
      create
      :model-name="activeModel.name" :model-kind="(activeKind as 'collection' | 'document')"
      :fields="(getModelFields() as Record<string, any>)"
      :entry-id="newEntryId || undefined" :entry-data="newEntryDraft" :existing-slugs="existingSlugs"
      :workspace-id="workspaceId" :project-id="projectId" :model-id="activeModel.id" :locale="currentLocale"
      @saved="refreshContent"
    />
  </div>
</template>
