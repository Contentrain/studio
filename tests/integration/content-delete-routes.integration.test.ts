import { describe, expect, it, vi } from 'vitest'
import { withTestServer } from '../helpers/http'

/**
 * The editor's Delete entry / Delete model buttons used to be chat prompts, so
 * each click was a full AI turn — and when the credits ran out they stopped
 * working. They are direct routes now, under the same rules as the agent's
 * `delete_content` / `delete_model`: permission, model access, inbound
 * references, and the approval gate.
 */

async function loadEntryDelete() {
  return (await import('../../server/api/workspaces/[workspaceId]/projects/[projectId]/content/[modelId].delete')).default
}

async function loadModelDelete() {
  return (await import('../../server/api/workspaces/[workspaceId]/projects/[projectId]/models/[modelId].delete')).default
}

const MODELS = new Map<string, unknown>([
  ['posts', { id: 'posts', kind: 'collection', i18n: true, fields: { title: { type: 'string' } } }],
  ['slides', { id: 'slides', kind: 'collection', i18n: false, fields: { article: { type: 'relation', model: 'posts' } } }],
  ['site', { id: 'site', kind: 'singleton', fields: { title: { type: 'string' } } }],
])

function brain(opts: { workflow?: string, referenced?: boolean } = {}) {
  return {
    config: { workflow: opts.workflow ?? 'auto-merge', locales: { default: 'en', supported: ['en', 'tr'] } },
    approvalPolicy: undefined,
    models: MODELS,
    content: new Map<string, unknown>([
      ['posts:en', { p1: { title: 'One' }, p2: { title: 'Two' } }],
      ['slides:en', opts.referenced ? { s1: { article: 'p1' } } : {}],
    ]),
  }
}

function stubCommon(opts: {
  modelId: string
  tools: string[]
  workflow?: string
  referenced?: boolean
  review?: boolean
  engine: Record<string, unknown>
}) {
  vi.stubGlobal('getRouterParam', vi.fn((_: unknown, key: string) => ({ workspaceId: 'workspace-1', projectId: 'project-1', modelId: opts.modelId })[key]))
  vi.stubGlobal('requireAuth', vi.fn().mockReturnValue({ user: { id: 'user-1', email: 'user@example.com' }, accessToken: 'token-1' }))
  vi.stubGlobal('resolveAgentPermissions', vi.fn().mockResolvedValue({ workspaceRole: 'member', availableTools: opts.tools, specificModels: false, allowedModels: [], allowedLocales: [] }))
  vi.stubGlobal('resolveProjectContext', vi.fn().mockResolvedValue({ git: {}, contentRoot: '', workspace: { plan: 'pro' } }))
  vi.stubGlobal('getWorkspacePlan', vi.fn().mockReturnValue('pro'))
  vi.stubGlobal('hasFeature', vi.fn().mockReturnValue(opts.review ?? false))
  vi.stubGlobal('getOrBuildBrainCache', vi.fn().mockResolvedValue(brain({ workflow: opts.workflow, referenced: opts.referenced })))
  vi.stubGlobal('invalidateBrainCache', vi.fn())
  vi.stubGlobal('emitWebhookEvent', vi.fn().mockResolvedValue(undefined))
  vi.stubGlobal('createContentEngine', vi.fn().mockReturnValue(opts.engine))
}

async function call(handler: unknown, path: string, body?: unknown) {
  return withTestServer({ routes: [{ path, handler: handler as never }] }, async ({ request }) => {
    const response = await request(path, {
      method: 'DELETE',
      headers: { 'content-type': 'application/json' },
      ...(body === undefined ? {} : { body: JSON.stringify(body) }),
    })
    return { status: response.status, payload: await response.json() }
  })
}

const ENTRY_PATH = (model: string) => `/api/workspaces/workspace-1/projects/project-1/content/${model}`
const MODEL_PATH = (model: string) => `/api/workspaces/workspace-1/projects/project-1/models/${model}`

describe('DELETE content entries', () => {
  it('deletes and merges on an auto-merge project, in every locale the engine touched', async () => {
    const deleteContent = vi.fn().mockResolvedValue({ branch: 'cr/content/posts/en/1', commit: { sha: 'd1' }, diff: [], validation: { valid: true, errors: [] }, touchedLocales: ['en', 'tr'] })
    const mergeBranch = vi.fn().mockResolvedValue({ merged: true, pullRequestUrl: null })
    stubCommon({ modelId: 'posts', tools: ['save_content', 'delete_content'], engine: { deleteContent, mergeBranch } })

    const { status, payload } = await call(await loadEntryDelete(), ENTRY_PATH('posts'), { entryIds: ['p2'], locale: 'en' })

    expect(status).toBe(200)
    // No `locales` → the engine's own rule: an i18n entry goes from every locale.
    expect(deleteContent).toHaveBeenCalledWith('posts', 'en', ['p2'], 'user@example.com')
    expect(mergeBranch).toHaveBeenCalledWith('cr/content/posts/en/1')
    expect(payload.merged).toBe(true)
    expect(payload.workflow).toBe('auto-merge')
  })

  it('holds the delete on a review project instead of merging past the policy', async () => {
    const deleteContent = vi.fn().mockResolvedValue({ branch: 'cr/content/posts/en/2', commit: { sha: 'd2' }, diff: [], validation: { valid: true, errors: [] }, touchedLocales: ['en', 'tr'] })
    const mergeBranch = vi.fn()
    stubCommon({ modelId: 'posts', tools: ['save_content', 'delete_content'], workflow: 'review', review: true, engine: { deleteContent, mergeBranch } })

    const { status, payload } = await call(await loadEntryDelete(), ENTRY_PATH('posts'), { entryIds: ['p2'] })

    expect(status).toBe(200)
    expect(mergeBranch).not.toHaveBeenCalled()
    expect(payload.merged).toBe(false)
    expect(payload.workflow).toBe('review')
    expect(payload.approval).toBeTruthy()
  })

  it('refuses an entry other content still references, naming the reference (409)', async () => {
    const deleteContent = vi.fn()
    stubCommon({ modelId: 'posts', tools: ['delete_content'], referenced: true, engine: { deleteContent } })

    const { status, payload } = await call(await loadEntryDelete(), ENTRY_PATH('posts'), { entryIds: ['p1'] })

    expect(status).toBe(409)
    // The message names the references too; the test server only carries `data`.
    expect(payload.data.referencedBy).toEqual([expect.objectContaining({ model: 'slides', ref: 's1', field: 'article', target: 'p1' })])
    expect(deleteContent).not.toHaveBeenCalled()
  })

  it('refuses without delete_content, without entry ids, and on a singleton', async () => {
    const deleteContent = vi.fn()
    stubCommon({ modelId: 'posts', tools: ['save_content'], engine: { deleteContent } })
    const handler = await loadEntryDelete()
    expect((await call(handler, ENTRY_PATH('posts'), { entryIds: ['p2'] })).status).toBe(403)

    stubCommon({ modelId: 'posts', tools: ['delete_content'], engine: { deleteContent } })
    expect((await call(handler, ENTRY_PATH('posts'), { entryIds: [] })).status).toBe(400)

    stubCommon({ modelId: 'site', tools: ['delete_content'], engine: { deleteContent } })
    expect((await call(handler, ENTRY_PATH('site'), { entryIds: ['x'] })).status).toBe(400)

    expect(deleteContent).not.toHaveBeenCalled()
  })
})

describe('DELETE model', () => {
  it('lets an owner/admin delete and merge an unreferenced model', async () => {
    const deleteModel = vi.fn().mockResolvedValue({ branch: 'cr/model/slides/1', commit: { sha: 'm1' }, diff: [], validation: { valid: true, errors: [] } })
    const mergeBranch = vi.fn().mockResolvedValue({ merged: true, pullRequestUrl: null })
    stubCommon({ modelId: 'slides', tools: ['delete_model'], engine: { deleteModel, mergeBranch } })

    const { status, payload } = await call(await loadModelDelete(), MODEL_PATH('slides'))

    expect(status).toBe(200)
    expect(deleteModel).toHaveBeenCalledWith('slides', 'user@example.com')
    expect(payload.merged).toBe(true)
  })

  it('refuses a model other content references (409), and anyone without delete_model (403)', async () => {
    const deleteModel = vi.fn()
    stubCommon({ modelId: 'posts', tools: ['delete_model'], referenced: true, engine: { deleteModel } })
    const handler = await loadModelDelete()
    const referenced = await call(handler, MODEL_PATH('posts'))
    expect(referenced.status).toBe(409)
    expect(referenced.payload.data.referencedBy).toEqual([{ model: 'slides', ref: 's1', field: 'article' }])

    stubCommon({ modelId: 'slides', tools: ['save_content', 'delete_content'], engine: { deleteModel } })
    expect((await call(handler, MODEL_PATH('slides'))).status).toBe(403)

    expect(deleteModel).not.toHaveBeenCalled()
  })

  it('holds a model delete on a review project', async () => {
    const deleteModel = vi.fn().mockResolvedValue({ branch: 'cr/model/slides/2', commit: { sha: 'm2' }, diff: [], validation: { valid: true, errors: [] } })
    const mergeBranch = vi.fn()
    stubCommon({ modelId: 'slides', tools: ['delete_model'], workflow: 'review', review: true, engine: { deleteModel, mergeBranch } })

    const { payload } = await call(await loadModelDelete(), MODEL_PATH('slides'))

    expect(mergeBranch).not.toHaveBeenCalled()
    expect(payload.merged).toBe(false)
  })
})
