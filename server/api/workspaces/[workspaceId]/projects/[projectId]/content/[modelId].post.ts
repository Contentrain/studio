/**
 * Save content for a model.
 * Uses Content Engine: validate → serialize → branch → commit → diff.
 *
 * Body: { locale, data, publish_at?, expire_at? }
 * - Collection: data = { entryId: { fields } } or full object-map
 * - Singleton: data = { field: value }
 * - Dictionary: data = { key: value }
 * - publish_at / expire_at: scheduling, meta only, beside data; null clears,
 *   absent leaves unchanged. Never changes status.
 * - mode?: 'create' | 'update' — stated intent (see `entry-mode.ts`). The
 *   editor's New entry sends 'create', so an id or slug that already exists is
 *   refused instead of being merged into. Absent keeps the legacy upsert.
 */

import { decideMerge, savedEntryIds, toolRisk, writeSignals } from '~~/server/utils/approval-gate'
import { branchWriteSignals } from '~~/server/utils/branch-approval'
import { isEntryWriteMode } from '~~/server/utils/content-engine/entry-mode'

export default defineEventHandler(async (event) => {
  const session = requireAuth(event)
  const db = useDatabaseProvider()
  const workspaceId = getRouterParam(event, 'workspaceId')
  const projectId = getRouterParam(event, 'projectId')
  const modelId = getRouterParam(event, 'modelId')
  const body = await readBody<{
    locale?: string
    data: Record<string, unknown>
    publish_at?: string | null
    expire_at?: string | null
    mode?: unknown
  }>(event)

  if (!workspaceId || !projectId || !modelId)
    throw createError({ statusCode: 400, message: errorMessage('validation.model_id_required') })

  if (!body.data)
    throw createError({ statusCode: 400, message: errorMessage('validation.data_required') })

  // Permission check: editor+ can write content
  const permissions = await resolveAgentPermissions(session.user.id, workspaceId, projectId, session.accessToken)
  if (!permissions.availableTools.includes('save_content'))
    throw createError({ statusCode: 403, message: errorMessage('content.write_forbidden') })

  // Model restriction check
  if (permissions.specificModels && !permissions.allowedModels.includes(modelId))
    throw createError({ statusCode: 403, message: errorMessage('content.model_no_access', { model: modelId }) })

  const { git, contentRoot, workspace } = await resolveProjectContext(workspaceId, projectId)

  const schedule: { publish_at?: string | null, expire_at?: string | null } = {}
  if (body.publish_at !== undefined) schedule.publish_at = body.publish_at
  if (body.expire_at !== undefined) schedule.expire_at = body.expire_at

  const engine = createContentEngine({ git, contentRoot, projectId })
  const result = await engine.saveContent(modelId, body.locale ?? 'en', body.data, session.user.email ?? '', {
    ...(Object.keys(schedule).length > 0 ? { schedule } : {}),
    ...(isEntryWriteMode(body.mode) ? { mode: body.mode } : {}),
    source: 'human',
  })

  if (!result.validation.valid) {
    return result
  }

  // Workflow-aware auto-merge — the same gate the chat handler uses, and it has
  // to be: an owner whose editor save merged while the same save asked for
  // through the agent was held would be reading two different products.
  const plan = event.context.billing?.effectivePlan ?? getWorkspacePlan(workspace)
  const brain = await getOrBuildBrainCache(git, contentRoot, projectId)
  const configWorkflow = brain.config?.workflow ?? 'auto-merge'
  const workflow = hasFeature(plan, 'workflow.review') ? configWorkflow : 'auto-merge'
  const kind = brain.models.get(modelId)?.kind
  const scope = { models: [modelId], locales: [body.locale ?? 'en'], entries: savedEntryIds({ data: body.data }, { id: modelId, kind }) }
  const payloadSignals = writeSignals('save_content', { data: body.data }, kind)
  // Whether the save empties a field or drops list items is read off the branch it just wrote —
  // the same review the merge will be judged by — and only when it could
  // still change the answer.
  const signals = workflow === 'review' && result.branch && toolRisk('save_content', scope, payloadSignals) === 'low_risk_content'
    ? { ...payloadSignals, ...await branchWriteSignals({ git, contentRoot, projectId, branch: result.branch }) }
    : payloadSignals
  const gate = await decideMerge({
    workflow,
    tool: 'save_content',
    scope,
    signals,
    policy: brain.approvalPolicy,
    commitSha: result.commit?.sha,
  })

  let merged = false
  let pullRequestUrl: string | null = null
  if (gate.allowed && result.branch) {
    const mergeResult = await engine.mergeBranch(result.branch)
    merged = mergeResult.merged
    pullRequestUrl = mergeResult.pullRequestUrl
    invalidateBrainCache(projectId, { afterWrite: mergeResult.merged })
  }

  // Track media usage (non-blocking, non-fatal)
  try {
    const mediaProvider = useMediaProvider()
    if (mediaProvider) {
      // A media value lands in every locale of an i18n model (see
      // `planLocaleFanOut`), so usage is recorded for each locale written.
      const writtenLocales = [body.locale ?? 'en', ...(result.sharedAcrossLocales?.locales ?? [])]
      // Scan saved data for media paths and track usage
      for (const [entryId, entry] of Object.entries(body.data)) {
        if (typeof entry !== 'object' || !entry) continue
        for (const [fieldId, value] of Object.entries(entry as Record<string, unknown>)) {
          // Match both a bare `media/...` path and an absolute delivery URL, so
          // tracking still resolves the asset after media is normalized to URLs.
          const mediaPath = extractMediaStoragePath(value)
          if (mediaPath) {
            // Resolve by storage path. The old filename `search` never matched:
            // the path's uuid names the FILE, while `filename`/`alt` (all
            // `search` covers) hold the original upload name — so UI-path
            // usage tracking silently recorded nothing.
            const asset = await mediaProvider.getAssetByPath?.(projectId, mediaPath)
            if (asset) {
              for (const locale of writtenLocales) {
                await db.trackMediaUsage({
                  asset_id: asset.id,
                  project_id: projectId,
                  model_id: modelId,
                  entry_id: entryId,
                  field_id: fieldId,
                  locale,
                })
              }
            }
          }
        }
      }
    }
  }
  catch {
    // Usage tracking failure is non-fatal
  }

  // Emit webhook event (fire-and-forget)
  emitWebhookEvent(projectId, workspaceId, 'content.saved', {
    models: [modelId],
    locale: body.locale ?? 'en',
    source: 'api',
    merged,
  }).catch(() => {})

  // A held save reports why, in the same shape the chat tool result uses, so
  // the editor can say "waiting for review" instead of just naming a branch.
  return { ...result, merged, workflow, pullRequestUrl, ...(merged ? {} : gate.review) }
})
