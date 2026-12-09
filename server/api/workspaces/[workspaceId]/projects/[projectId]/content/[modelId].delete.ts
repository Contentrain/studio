/**
 * Delete entries (collection ids or document slugs) of a model — the editor's
 * Delete button, without a chat turn.
 *
 * Body: { entryIds: string[], locale?: string }
 *
 * Same rules as the agent's `delete_content` tool: `delete_content`
 * permission + model access, an i18n entry is deleted in every configured
 * locale (#284), a delete that other content still references is refused with
 * the list (409, #293), and the merge goes through the same approval gate a
 * manual save does. The response has the shape the save route returns.
 */

import { decideMerge } from '~~/server/utils/approval-gate'
import { describeInboundEntryRefs, inboundEntryRefs } from '~~/server/utils/delete-guards'

export default defineEventHandler(async (event) => {
  const session = requireAuth(event)
  const workspaceId = getRouterParam(event, 'workspaceId')
  const projectId = getRouterParam(event, 'projectId')
  const modelId = getRouterParam(event, 'modelId')
  const body = await readBody<{ entryIds?: unknown, locale?: unknown }>(event)

  if (!workspaceId || !projectId || !modelId)
    throw createError({ statusCode: 400, message: errorMessage('validation.model_id_required') })

  const entryIds = Array.isArray(body?.entryIds)
    ? [...new Set(body.entryIds.filter((id): id is string => typeof id === 'string' && id.length > 0))]
    : []
  if (entryIds.length === 0)
    throw createError({ statusCode: 400, message: errorMessage('validation.entry_ids_required') })

  const permissions = await resolveAgentPermissions(session.user.id, workspaceId, projectId, session.accessToken)
  if (!permissions.availableTools.includes('delete_content'))
    throw createError({ statusCode: 403, message: errorMessage('content.delete_forbidden') })

  if (permissions.specificModels && !permissions.allowedModels.includes(modelId))
    throw createError({ statusCode: 403, message: errorMessage('content.model_no_access', { model: modelId }) })

  const { git, contentRoot, workspace } = await resolveProjectContext(workspaceId, projectId)
  const brain = await getOrBuildBrainCache(git, contentRoot, projectId)
  const model = brain.models.get(modelId)
  if (!model)
    throw createError({ statusCode: 404, message: errorMessage('model.not_found') })
  // Dictionary keys have their own route (keys.patch.ts): rename, per-locale removal.
  if (model.kind === 'singleton' || model.kind === 'dictionary')
    throw createError({ statusCode: 400, message: errorMessage('content.delete_entries_only') })

  const { inbound } = inboundEntryRefs(brain, modelId, entryIds)
  if (inbound.length > 0)
    throw createError({ statusCode: 409, message: `${errorMessage('content.entry_in_use')}: ${describeInboundEntryRefs(inbound)}`, data: { referencedBy: inbound } })

  const locale = typeof body?.locale === 'string' && body.locale ? body.locale : (brain.config?.locales?.default ?? 'en')
  const engine = createContentEngine({ git, contentRoot, projectId })
  const result = await engine.deleteContent(modelId, locale, entryIds, session.user.email ?? '')
  if (!result.validation.valid || !result.branch) return result

  const touchedLocales = result.touchedLocales ?? [locale]
  const plan = event.context.billing?.effectivePlan ?? getWorkspacePlan(workspace)
  const workflow = hasFeature(plan, 'workflow.review') ? (brain.config?.workflow ?? 'auto-merge') : 'auto-merge'
  const gate = await decideMerge({
    workflow,
    tool: 'delete_content',
    scope: { models: [modelId], locales: touchedLocales, entries: entryIds },
    signals: {},
    policy: brain.approvalPolicy,
    commitSha: result.commit?.sha,
  })

  let merged = false
  let pullRequestUrl: string | null = null
  if (gate.allowed) {
    const mergeResult = await engine.mergeBranch(result.branch)
    merged = mergeResult.merged
    pullRequestUrl = mergeResult.pullRequestUrl
  }
  invalidateBrainCache(projectId, { afterWrite: merged })

  emitWebhookEvent(projectId, workspaceId, 'content.deleted', {
    models: [modelId],
    locale,
    locales: touchedLocales,
    entryIds,
    source: 'api',
  }).catch(() => {})

  return { ...result, merged, workflow, pullRequestUrl, ...(merged ? {} : gate.review) }
})
