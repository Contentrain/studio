<script setup lang="ts">
import type { ScheduleWindow } from '~~/shared/utils/entry-schedule'
import { DropdownMenuContent, DropdownMenuItem, DropdownMenuPortal, DropdownMenuRoot, DropdownMenuTrigger } from 'radix-vue'
import { parseScheduleTime, schedulePhase } from '~~/shared/utils/entry-schedule'

/**
 * Status badge + inline picker for a single content entry, shared by the
 * collection and document views so both kinds stay in sync. The parent
 * resolves the current `status` string from its own meta shape (collection:
 * id-keyed map, document: slug-keyed map) and passes it in; this component
 * owns the PATCH to `/content/{modelId}/status` and the owner/admin gate.
 */
const props = defineProps<{
  status: string | null
  /** The entry's meta, for its `publish_at` / `expire_at`. */
  schedule?: ScheduleWindow | null
  entryId: string
  workspaceId?: string
  projectId?: string
  modelId?: string
  locale?: string
  editable?: boolean
}>()

const { t } = useContent()
const toast = useToast()
const { fetchBranches } = useBranches()
const { isOwnerOrAdmin } = useWorkspaceRole()
const { refreshAfterWrite } = useContentRefresh()

// Statuses an Owner/Admin can set directly from the badge menu. Review-workflow
// states (in_review/rejected) are produced by the review flow, not set here.
const SETTABLE_STATUSES = ['draft', 'published', 'archived'] as const

const statusVariants: Record<string, { variant: 'success' | 'warning' | 'primary' | 'secondary' | 'danger', label: string }> = {
  published: { variant: 'success', label: 'published' },
  draft: { variant: 'warning', label: 'draft' },
  in_review: { variant: 'primary', label: 'review' },
  rejected: { variant: 'danger', label: 'rejected' },
  archived: { variant: 'secondary', label: 'archived' },
}

/**
 * A published entry before its `publish_at` is not live yet, and one past its
 * `expire_at` is no longer served. Scheduling never changes `status`, so the
 * badge says what a reader of the site sees instead; the picker still sets the
 * stored status.
 */
/**
 * What this row shows until the list catches up. Set the moment a status is
 * picked, so the badge changes immediately instead of after the re-sync (the
 * list used to say "published" for a draft until several reloads). A change a
 * review workflow holds on its branch shows as pending review: the live status
 * has not changed, and showing the old one reads as if nothing happened.
 * Dropped once the stored status moves.
 */
const localStatus = ref<{ status: string, pendingBranch?: string } | null>(null)
watch(() => props.status, () => {
  localStatus.value = null
})

const shownStatus = computed(() => localStatus.value?.pendingBranch ? 'in_review' : (localStatus.value?.status ?? props.status))

const badge = computed(() => {
  if (localStatus.value?.pendingBranch) {
    const known = statusVariants.in_review!
    return { variant: known.variant, label: known.label, title: t('content.saved_pending_review', { branch: localStatus.value.pendingBranch }) }
  }
  const status = shownStatus.value
  const phase = status === 'published' ? schedulePhase(props.schedule, Date.now()) : null
  if (!phase) {
    const known = status ? statusVariants[status] : undefined
    return { variant: known?.variant ?? 'secondary', label: known?.label ?? status ?? '', title: undefined }
  }
  const raw = phase === 'scheduled' ? props.schedule?.publish_at : props.schedule?.expire_at
  const date = new Date(parseScheduleTime(raw) as number).toLocaleString('en-US', { year: 'numeric', month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' })
  return phase === 'scheduled'
    ? { variant: 'info' as const, label: t('content.badge_scheduled'), title: t('content.scheduled_hint', { date }) }
    : { variant: 'secondary' as const, label: t('content.badge_expired'), title: t('content.expired_hint', { date }) }
})

const saving = ref(false)

const canEdit = computed(() => Boolean(shownStatus.value && isOwnerOrAdmin.value && props.editable))

async function setStatus(newStatus: string) {
  if (!props.workspaceId || !props.projectId || !props.modelId) return
  if (saving.value || shownStatus.value === newStatus) return

  const previous = localStatus.value
  localStatus.value = { status: newStatus }
  saving.value = true
  try {
    const res = await $fetch<{ merged: boolean, branch?: string, approval?: unknown }>(`/api/workspaces/${props.workspaceId}/projects/${props.projectId}/content/${props.modelId}/status`, {
      method: 'PATCH',
      body: { entryIds: [props.entryId], status: newStatus, locale: props.locale ?? 'en' },
    })
    // A review workflow can hold the change on its branch; say so rather than
    // reporting a status the entry does not have yet.
    if (res.approval && res.branch) {
      localStatus.value = { status: newStatus, pendingBranch: res.branch }
      toast.success(t('content.saved_pending_review', { branch: res.branch }))
      void fetchBranches(props.workspaceId, props.projectId)
    }
    else
      toast.success(t('content.status_updated'))
    // The list re-syncs from here, not through a `saved` event. The PATCH
    // takes seconds (commit, merge, advance); someone who went back to the
    // overview meanwhile has unmounted this row, and Vue drops an unmounted
    // component's emits, so the re-sync never ran and the list kept the old
    // status until a full reload.
    void refreshAfterWrite(props.workspaceId, props.projectId)
  }
  catch (e: unknown) {
    localStatus.value = previous
    toast.error(resolveApiError(e, t('content.status_error')))
  }
  finally {
    saving.value = false
  }
}
</script>

<template>
  <!-- Status picker (owner/admin) — click badge to change status -->
  <DropdownMenuRoot v-if="canEdit">
    <DropdownMenuTrigger as-child>
      <button
        type="button" :disabled="saving"
        class="shrink-0 rounded transition-opacity hover:opacity-80 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary-500/50 disabled:cursor-wait"
        :title="badge.title ?? t('content.change_status')" :aria-label="badge.title ? `${badge.title} · ${t('content.change_status')}` : t('content.change_status')"
      >
        <AtomsBadge :variant="badge.variant" size="sm" class="gap-1" data-testid="entry-status-badge">
          {{ badge.label }}
          <span v-if="saving" class="icon-[annon--loader] size-2.5 animate-spin" aria-hidden="true" />
          <span v-else class="icon-[annon--chevron-down] size-2.5 opacity-60" aria-hidden="true" />
        </AtomsBadge>
      </button>
    </DropdownMenuTrigger>
    <DropdownMenuPortal>
      <DropdownMenuContent
        align="end" :side-offset="4"
        class="z-50 min-w-36 rounded-lg border border-secondary-200 bg-white p-1 shadow-lg dark:border-secondary-800 dark:bg-secondary-950"
      >
        <DropdownMenuItem
          v-for="s in SETTABLE_STATUSES" :key="s"
          :disabled="saving"
          class="flex cursor-pointer items-center justify-between gap-3 rounded-md px-2.5 py-1.5 text-sm text-heading outline-none transition-colors data-highlighted:bg-secondary-50 data-disabled:cursor-not-allowed data-disabled:opacity-50 dark:text-secondary-100 dark:data-highlighted:bg-secondary-900"
          @select="setStatus(s)"
        >
          {{ t(`content.status_${s}`) }}
          <span v-if="shownStatus === s" class="icon-[annon--check] size-3.5 text-primary-500" aria-hidden="true" />
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenuPortal>
  </DropdownMenuRoot>
  <!-- Read-only badge (no edit rights) -->
  <AtomsBadge
    v-else-if="shownStatus"
    :variant="badge.variant" size="sm"
    class="shrink-0" :title="badge.title" data-testid="entry-status-badge"
  >
    {{ badge.label }}
  </AtomsBadge>
</template>
