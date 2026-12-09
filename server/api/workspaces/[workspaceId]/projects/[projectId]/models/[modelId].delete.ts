/**
 * Delete a model definition and all its content — the editor's Delete model
 * button, without a chat turn.
 *
 * Same rules as the agent's `delete_model` tool: owner/admin (the tool's
 * roles), model access, refused (409) while other models still reference its
 * entries, and the merge goes through the same approval gate.
 */

import { decideMerge } from '~~/server/utils/approval-gate'
import { describeInboundModelRefs, inboundModelRefs } from '~~/server/utils/delete-guards'

export default defineEventHandler(async (event) => {
  const session = requireAuth(event)
  const workspaceId = getRouterParam(event, 'workspaceId')
  const projectId = getRouterParam(event, 'projectId')
  const modelId = getRouterParam(event, 'modelId')

  if (!workspaceId || !projectId || !modelId)
    throw createError({ statusCode: 400, message: errorMessage('validation.model_id_required') })

  const permissions = await resolveAgentPermissions(session.user.id, workspaceId, projectId, session.accessToken)
  if (!permissions.availableTools.includes('delete_model'))
    throw createError({ statusCode: 403, message: errorMessage('model.delete_forbidden') })

  if (permissions.specificModels && !permissions.allowedModels.includes(modelId))
    throw createError({ statusCode: 403, message: errorMessage('content.model_no_access', { model: modelId }) })

  const { git, contentRoot, workspace } = await resolveProjectContext(workspaceId, projectId)
  const brain = await getOrBuildBrainCache(git, contentRoot, projectId)
  if (!brain.models.has(modelId))
    throw createError({ statusCode: 404, message: errorMessage('model.not_found') })

  const { inbound } = inboundModelRefs(brain, modelId)
  if (inbound.length > 0)
    throw createError({ statusCode: 409, message: `${errorMessage('content.model_in_use')}: ${describeInboundModelRefs(inbound)}`, data: { referencedBy: inbound } })

  const engine = createContentEngine({ git, contentRoot, projectId })
  const result = await engine.deleteModel(modelId, session.user.email ?? '')
  if (!result.validation.valid || !result.branch) return result

  const plan = event.context.billing?.effectivePlan ?? getWorkspacePlan(workspace)
  const workflow = hasFeature(plan, 'workflow.review') ? (brain.config?.workflow ?? 'auto-merge') : 'auto-merge'
  const gate = await decideMerge({
    workflow,
    tool: 'delete_model',
    scope: { models: [modelId] },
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
  invalidateBrainCache(projectId)

  return { ...result, merged, workflow, pullRequestUrl, ...(merged ? {} : gate.review) }
})
