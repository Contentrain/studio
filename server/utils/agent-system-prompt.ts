import type { ModelDefinition, ContentrainConfig, FieldDef } from '@contentrain/types'
import { CURRENT_CREDIT_UNIT, creditLimitsFor } from '../../shared/utils/credit-unit'
import type { CreditUnit } from '../../shared/utils/credit-unit'
import type { AISystemBlock } from '../providers/ai'
import { PROMPT_CACHE_CONTROL } from '../providers/ai'
import type { Branch } from '../providers/git'
import type { AgentPermissions } from './agent-permissions'
import type { ChatUIContext, ClassifiedIntent, ProjectPhase } from './agent-types'
import { extractMediaStoragePath } from './media-rewrite'
import type { PageResolution } from './page-resolution'
import { featuresMissingOnPlan, gatedFeaturesOnPlan, planGatedFeaturesLabel } from '../../shared/utils/license'

/**
 * Bounded Task Executor system prompt.
 *
 * Two ways to consume:
 *
 *   - `buildSystemPrompt(...)` returns a single concatenated string,
 *     preserved for callers that don't want prompt-cache markers
 *     (legacy paths, tests, alternative providers).
 *
 *   - `buildSystemPromptBlocks(...)` returns a `static` /
 *     `contentIndex` / `dynamic` split. `toSystemBlocks` turns the
 *     static body into the cached `system` block; `buildRequestContext`
 *     folds the content index and the dynamic body into the current
 *     user turn, AFTER the cached history prefix.
 *
 * Static/dynamic split rule: a section is "static" only if its
 * content is byte-identical across requests within the same project
 * (modulo brain refreshes). Anything keyed on `uiContext`, `intent`,
 * or `state` lives in the dynamic block so a single-character change
 * doesn't invalidate the cached prefix.
 */

export interface ProjectState {
  initialized: boolean
  pendingBranches: Branch[]
  projectStatus: string
  phase: ProjectPhase
  /** .contentrain/context.json — last operation, stats */
  contentContext?: Record<string, unknown> | null
  /** Rendered `## Migration` block when the project came from Contentrain Migrate (see migration-handoff.ts). */
  migrationHandoff?: string | null
}

/**
 * Static prompt body — content that does NOT vary with `uiContext`,
 * `intent`, or `state`. Safe to wrap in a cached system block.
 */
function buildStaticBody(
  config: ContentrainConfig | null,
  models: ModelDefinition[],
  permissions: AgentPermissions,
  vocabulary?: Record<string, Record<string, string>> | null,
  plan?: import('./license').Plan,
  customInstructions?: string | null,
  edition?: 'agpl' | 'ee',
  creditUnit?: CreditUnit,
): string {
  const sections: string[] = []

  // ROLE
  sections.push(agentPrompt('role.definition'))
  // Explains the <request_context> block that opens every user turn
  // (see `buildRequestContext`) so the model treats it as operator
  // context rather than as the user's words.
  sections.push(agentPrompt('role.request_context'))

  // CONTENTRAIN ARCHITECTURE
  sections.push(buildArchitectureSection())

  // CONFIG
  if (config) {
    sections.push(`## Configuration
- Stack: ${config.stack}
- Locales: ${config.locales.supported.join(', ')} (default: ${config.locales.default})
- Domains: ${config.domains.join(', ')}
- Workflow: ${config.workflow}`)
  }

  // SCHEMA — model list without active-model marker
  if (models.length > 0) {
    sections.push(buildSchemaSection(models))
  }

  // RELATION GRAPH
  const relationGraph = buildRelationGraph(models)
  if (relationGraph) {
    sections.push(relationGraph)
  }

  // VOCABULARY
  if (vocabulary && Object.keys(vocabulary).length > 0) {
    const termCount = Object.keys(vocabulary).length
    const sampleTerms = Object.entries(vocabulary).slice(0, 10)
    const termLines = sampleTerms.map(([key, translations]) => {
      const locales = Object.entries(translations).map(([l, v]) => `${l}: "${v}"`).join(', ')
      return `  - ${key}: ${locales}`
    })
    let vocabSection = `## Vocabulary (${termCount} terms)\nShared terminology from .contentrain/vocabulary.json:\n${termLines.join('\n')}`
    if (termCount > 10) {
      vocabSection += `\n  ... and ${termCount - 10} more terms`
    }
    sections.push(vocabSection)
  }

  // PERMISSIONS
  const roleDisplay = permissions.projectRole
    ? `${permissions.workspaceRole} / ${permissions.projectRole}`
    : permissions.workspaceRole

  sections.push(`## Permissions
- Role: ${roleDisplay}
- Available tools: ${permissions.availableTools.join(', ')}${
  permissions.specificModels
    ? `\n- Model access restricted to: ${permissions.allowedModels.join(', ')}`
    : ''
}`)

  // ROLE CAPABILITIES — what each role may do, so the agent sets correct
  // expectations (e.g. a Viewer) before hitting a permission wall.
  sections.push(agentPrompt('permissions.role_capabilities'))

  // BASE RULES — intent-independent
  sections.push(buildBaseRulesSection(config, permissions, plan, edition, creditUnit))

  // CUSTOM INSTRUCTIONS (per Conversation API key, stable across the key's lifetime)
  if (customInstructions) {
    sections.push(`### Custom Instructions (from project admin)\n${customInstructions}`)
  }

  return sections.join('\n\n')
}

/**
 * Dynamic prompt body — UI context, intent, state, intent-specific
 * rules. Anything that changes per request lives here so the cache
 * marker on the static block stays valid.
 */
/** Minimal shape of an attachment summary (avoids importing the heavy
 * attachment-ingest module into the prompt builder). */
export interface PromptAttachment {
  kind: 'text' | 'document' | 'image'
  filename: string
  url?: string
}

function buildAttachmentSection(attachments: PromptAttachment[]): string {
  const lines: string[] = [
    '## Attached sources (this message)',
    'The user attached the following sources to THIS message. Treat them as source material for the requested content — except a page listed under "Linked pages" that resolves to an entry: that page IS the entry, see there.',
  ]
  for (const a of attachments) {
    if (a.kind === 'image' && a.url) {
      const storagePath = extractMediaStoragePath(a.url)
      lines.push(`- ${a.filename} (image — already uploaded to the media library at ${a.url}${storagePath ? `, storage path ${storagePath}` : ''}. Reuse this URL directly in image/media fields; do NOT call upload_media for it.)`)
    }
    else if (a.kind === 'image') {
      lines.push(`- ${a.filename} (image, included in this message for you to view — ephemeral, NOT in the media library; it has no URL or path to reference in content, so never invent one)`)
    }
    else if (a.kind === 'document') {
      lines.push(`- ${a.filename} (PDF document, included in this message)`)
    }
    else {
      lines.push(`- ${a.filename} (text content extracted and included in this message)`)
    }
  }
  return lines.join('\n')
}

/**
 * Pages the editor linked to this turn, resolved to the entries that render
 * them (#288) — so "delete this" / "update its cover" acts on that entry
 * instead of treating the page as material for new content.
 */
function buildLinkedPagesSection(pages: PageResolution[]): string {
  const lines: string[] = ['## Linked pages (this message)', agentPrompt('context.linked_pages_intro')]
  const describe = (c: PageResolution['candidates'][number]) =>
    `${c.model}/${c.entry}${c.title ? ` "${c.title}"` : ''} (${c.locales.join(', ')})`
  for (const page of pages) {
    if (page.status === 'resolved')
      lines.push(`- ${page.url} → ${describe(page.candidates[0]!)}`)
    else if (page.status === 'ambiguous')
      lines.push(`- ${page.url} → ${agentPrompt('context.linked_page_ambiguous')} ${page.candidates.map(describe).join('; ')}`)
    else
      lines.push(`- ${page.url} → ${agentPrompt('context.linked_page_none')}`)
  }
  return lines.join('\n')
}

function buildDynamicBody(
  models: ModelDefinition[],
  state: ProjectState,
  uiContext: ChatUIContext,
  intent: ClassifiedIntent,
  config: ContentrainConfig | null,
  attachments?: PromptAttachment[],
  pages?: PageResolution[],
): string {
  const sections: string[] = []

  // SERVER TIME — the only place the agent can get "now" from; without it,
  // date fields (publish_at, a "today" fix) got invented or back-dated.
  sections.push(agentPrompt('context.server_time', { time: new Date().toISOString() }))

  // ATTACHED SOURCES — files/links the user added to this message
  if (attachments && attachments.length > 0) {
    sections.push(buildAttachmentSection(attachments))
  }

  if (pages && pages.length > 0) {
    sections.push(buildLinkedPagesSection(pages))
  }

  // UI CONTEXT — what the user is looking at RIGHT NOW (includes active model annotation)
  sections.push(buildContextSection(uiContext, models, config))

  // INFERRED INTENT
  if (intent.category !== 'out_of_scope') {
    const inferredLines: string[] = [`## Inferred Intent: ${intent.category}`]
    if (intent.inferred.modelId) inferredLines.push(`Default model: ${intent.inferred.modelId}`)
    if (intent.inferred.locale) inferredLines.push(`Default locale: ${intent.inferred.locale}`)
    if (intent.inferred.entryId) inferredLines.push(`Default entry: ${intent.inferred.entryId}`)
    if (intent.confidence === 'high') {
      inferredLines.push(agentPrompt('intent.use_defaults'))
    }
    // A confidently read-only turn says so out loud. The classifier is
    // keyword-based, so this stays advice rather than a hard tool gate — a
    // false "query" on a real publish request must not brick the write path,
    // and the user's own words override the guess either way.
    if (intent.category === 'query' && intent.confidence === 'high') {
      inferredLines.push(agentPrompt('intent.read_only'))
    }
    sections.push(inferredLines.join('\n'))
  }

  // PROJECT STATE
  const stateLines: string[] = ['## Project State']
  stateLines.push(`- Phase: ${state.phase}`)
  stateLines.push(`- Initialized: ${state.initialized ? 'YES' : 'NO'}`)

  if (state.pendingBranches.length > 0) {
    stateLines.push(`- Pending branches (${state.pendingBranches.length}):`)
    for (const b of state.pendingBranches.slice(0, 5)) {
      const note = (b as { changesRequested?: string }).changesRequested
      stateLines.push(note ? `  - ${b.name} — changes requested: "${note.slice(0, 200)}"` : `  - ${b.name}`)
    }
  }

  if (state.contentContext) {
    const lastOp = state.contentContext.lastOperation as { tool?: string, model?: string, locale?: string, timestamp?: string } | undefined
    const stats = state.contentContext.stats as { models?: number, entries?: number, locales?: string[] } | undefined
    if (lastOp?.tool) {
      stateLines.push(`- Last operation: ${lastOp.tool}${lastOp.model ? ` on ${lastOp.model}` : ''}${lastOp.locale ? ` [${lastOp.locale}]` : ''}`)
    }
    if (stats) {
      stateLines.push(`- Content stats: ${stats.models ?? 0} models, ${stats.entries ?? 0} entries, ${(stats.locales ?? []).length} locales`)
    }
  }

  if (state.phase === 'uninitialized') {
    stateLines.push(`\n${agentPrompt('state.needs_init')}`)
  }
  else if (state.phase === 'init_pending') {
    stateLines.push(`\n${agentPrompt('state.init_branch_exists')}`)
  }

  sections.push(stateLines.join('\n'))

  // MIGRATION HANDOFF — what the source WordPress site used and what is still open
  if (state.migrationHandoff) {
    sections.push(`${state.migrationHandoff}\n${agentPrompt('migration.handoff')}`)
  }

  // INTENT-SPECIFIC RULES (out-of-scope, etc.)
  const intentRules = buildIntentRulesSection(intent)
  if (intentRules) sections.push(intentRules)

  return sections.join('\n\n')
}

/**
 * Structured system prompt split by volatility.
 *
 * - `static`: stable across requests (role, architecture, schema,
 *   vocabulary, permissions, base rules, custom instructions). The
 *   only thing that goes into `system`, behind a cache marker.
 * - `contentIndex`: brain content index — changes after every
 *   content write.
 * - `dynamic`: UI context / intent / project state — changes on
 *   every request.
 *
 * `contentIndex` and `dynamic` are NOT system blocks. The provider
 * renders `system` in front of every history message, so anything
 * volatile there would invalidate the cached conversation prefix on
 * every change. They travel in the current user turn instead — see
 * `buildRequestContext`. The `contentIndex` field is `null` when the
 * brain hasn't produced one.
 */
export interface SystemPromptBlocks {
  static: string
  contentIndex: string | null
  dynamic: string
}

export function buildSystemPromptBlocks(
  config: ContentrainConfig | null,
  models: ModelDefinition[],
  permissions: AgentPermissions,
  state: ProjectState,
  uiContext: ChatUIContext,
  intent: ClassifiedIntent,
  contentIndex: string | null,
  vocabulary?: Record<string, Record<string, string>> | null,
  plan?: import('./license').Plan,
  customInstructions?: string | null,
  attachments?: PromptAttachment[],
  edition?: 'agpl' | 'ee',
  pages?: PageResolution[],
  /** The account's credit unit — the quotas the agent quotes (`credit-unit.ts`). */
  creditUnit?: CreditUnit,
): SystemPromptBlocks {
  return {
    static: buildStaticBody(config, models, permissions, vocabulary, plan, customInstructions, edition, creditUnit),
    contentIndex: contentIndex && contentIndex.trim() ? contentIndex : null,
    dynamic: buildDynamicBody(models, state, uiContext, intent, config, attachments, pages),
  }
}

/**
 * Materialize the `system` parameter: the static body alone, behind
 * the shared cache marker. Tools precede it in the prompt and carry
 * the same marker; the replayed history follows it and carries the
 * third. Nothing request-specific belongs here.
 */
export function toSystemBlocks(prompt: SystemPromptBlocks): AISystemBlock[] {
  return [{ type: 'text', text: prompt.static, cacheControl: PROMPT_CACHE_CONTROL }]
}

/**
 * Per-request context for the current user turn: the dynamic body and
 * — when the caller opts in via `includeContentIndex` — the brain
 * content index inside `<content_index>` tags, wrapped so the model
 * can tell it apart from the user's own words (the static prompt
 * explains the block — see `role.request_context`). Returns `null`
 * when there is nothing to say.
 *
 * `composeUserTurn` prepends the result to the user turn, i.e. AFTER
 * the cached history prefix, and the composed turn is persisted with
 * the seed row so the replay is byte-identical to the live call. The
 * index is therefore included only when it changed (or went stale) —
 * `shouldIncludeContentIndex` makes that call — so the history window
 * doesn't fill with repeated copies.
 */
export function buildRequestContext(
  prompt: SystemPromptBlocks,
  options: { includeContentIndex?: boolean } = {},
): string | null {
  const index = (options.includeContentIndex ?? true) ? prompt.contentIndex : null
  const parts = [
    index && index.trim() ? `<content_index>\n${index.trim()}\n</content_index>` : null,
    prompt.dynamic,
  ].filter((part): part is string => typeof part === 'string' && part.trim().length > 0)
  if (parts.length === 0) return null
  return `<request_context>\n${parts.join('\n\n')}\n</request_context>`
}

/**
 * Legacy single-string composition, preserved for callers that don't
 * want cache markers (alternative providers, certain test paths).
 * Equivalent to `buildSystemPromptBlocks(...)` concatenated, no
 * cache_control markers — semantically identical to the old function.
 */
export function buildSystemPrompt(
  config: ContentrainConfig | null,
  models: ModelDefinition[],
  permissions: AgentPermissions,
  state: ProjectState,
  uiContext: ChatUIContext,
  intent: ClassifiedIntent,
  vocabulary?: Record<string, Record<string, string>> | null,
  plan?: import('./license').Plan,
  customInstructions?: string | null,
): string {
  const blocks = buildSystemPromptBlocks(
    config, models, permissions, state, uiContext, intent,
    null, // contentIndex appended by caller via `${prompt}\n\n${contentIndex}`
    vocabulary, plan, customInstructions,
  )
  return [blocks.static, blocks.dynamic].filter(Boolean).join('\n\n')
}

// ─── Architecture Section ───

function buildArchitectureSection(): string {
  return [
    agentPrompt('architecture.intro'),
    agentPrompt('architecture.content_kinds'),
    agentPrompt('architecture.field_types', { mediaFieldGuide: agentPrompt('media.field_guide') }),
    agentPrompt('architecture.field_properties'),
    agentPrompt('architecture.relations'),
    agentPrompt('architecture.localization'),
    agentPrompt('architecture.system_fields'),
    agentPrompt('architecture.storage_format'),
    agentPrompt('architecture.branch_model'),
    agentPrompt('architecture.branch_health'),
    agentPrompt('architecture.markdown_authoring'),
  ].join('\n\n')
}

// ─── Schema Section ───

/**
 * Pure model-list rendering — no active-model marker. The active
 * model annotation lives in the dynamic UI Context block so the
 * schema itself stays byte-identical across requests and the
 * cache_control marker placed on the static system block can
 * actually hit.
 */
function buildSchemaSection(models: ModelDefinition[]): string {
  const lines: string[] = ['## Content Schema']

  for (const model of models) {
    lines.push(`### ${model.name} (\`${model.id}\`)`)
    lines.push(`Kind: ${model.kind}, domain: ${model.domain}, i18n: ${model.i18n}`)

    if (model.fields && Object.keys(model.fields).length > 0) {
      const fieldLines = Object.entries(model.fields).map(([id, def]) =>
        `  - ${id}: ${formatFieldDef(def)}`,
      )
      lines.push(`Fields:\n${fieldLines.join('\n')}`)
    }
    else if (model.kind === 'dictionary') {
      lines.push(agentPrompt('architecture.dictionary_fields'))
    }

    lines.push('')
  }

  return lines.join('\n')
}

const TEXT_LENGTH_TYPES = new Set(['string', 'text', 'email', 'url', 'slug', 'color', 'phone', 'code', 'icon', 'markdown', 'richtext'])

/** Format a field definition with all constraints for the system prompt */
function formatFieldDef(def: FieldDef, depth: number = 0): string {
  const parts: string[] = [def.type]
  const flags: string[] = []

  if (def.required) flags.push('required')
  if (def.unique) flags.push('unique')
  // On a text field the bound is a character count; saying so is what stops a
  // 303-character summary being sent to a `max: 280` field (Sentry
  // CONTENTRAIN-STUDIO-12). Arrays count items, numbers are values.
  const unit = TEXT_LENGTH_TYPES.has(def.type) ? ' chars' : def.type === 'array' || def.type === 'relations' ? ' items' : ''
  if (def.min !== undefined) flags.push(`min: ${def.min}${unit}`)
  if (def.max !== undefined) flags.push(`max: ${def.max}${unit}`)
  if (def.pattern) flags.push(`pattern: ${def.pattern}`)
  if (def.default !== undefined) flags.push(`default: ${JSON.stringify(def.default)}`)
  if (def.description) flags.push(`"${def.description}"`)

  // Relation target
  if (def.model) {
    const target = Array.isArray(def.model) ? def.model.join(' | ') : def.model
    flags.push(`→ ${target}`)
  }

  // Select options
  if (def.options) {
    flags.push(`options: [${def.options.join(', ')}]`)
  }

  // Array items
  if (def.items) {
    if (typeof def.items === 'string') {
      flags.push(`items: ${def.items}`)
    }
    else {
      flags.push(`items: ${formatFieldDef(def.items, depth + 1)}`)
    }
  }

  // Media
  if (def.accept) flags.push(`accept: ${def.accept}`)

  if (flags.length > 0) {
    parts.push(`(${flags.join(', ')})`)
  }

  // Nested object fields
  if (def.fields && depth < 2) {
    const nested = Object.entries(def.fields).map(([id, nestedDef]) =>
      `${'    '.repeat(depth + 1)}- ${id}: ${formatFieldDef(nestedDef, depth + 1)}`,
    ).join('\n')
    return `${parts.join(' ')}\n${nested}`
  }

  // At the depth cap, still NAME the subfields. Dropping them entirely made
  // the schema summary claim e.g. `cards: array (items: object)` with no
  // hint an `image` existed — and the agent answered "this content cannot
  // be managed here" without ever querying it.
  if (def.fields) {
    parts.push(`{${Object.keys(def.fields).join(', ')}}`)
  }

  return parts.join(' ')
}

// ─── Relation Graph ───

function buildRelationGraph(models: ModelDefinition[]): string | null {
  const edges: string[] = []

  for (const model of models) {
    if (!model.fields) continue
    for (const [fieldId, def] of Object.entries(model.fields)) {
      if (def.type === 'relation' || def.type === 'relations') {
        const targets = Array.isArray(def.model) ? def.model : (def.model ? [def.model] : [])
        const cardinality = def.type === 'relation' ? 'one' : 'many'
        for (const target of targets) {
          const targetModel = models.find(m => m.id === target)
          const targetKind = targetModel?.kind ?? 'unknown'
          const refKey = targetKind === 'document' ? 'slug' : 'id'
          edges.push(`- ${model.id}.${fieldId} → ${target} (${cardinality}, ref by ${refKey})`)
        }
      }
    }
  }

  if (edges.length === 0) return null

  return `## Relation Graph\n${edges.join('\n')}\n\n${agentPrompt('rules.relation_graph_hint')}`
}

// ─── Context Section ───

function buildContextSection(
  uiContext: ChatUIContext,
  models: ModelDefinition[],
  config: ContentrainConfig | null,
): string {
  const lines: string[] = ['## UI Context']

  if (uiContext.activeModelId) {
    const model = models.find(m => m.id === uiContext.activeModelId)
    if (model) {
      lines.push(agentPrompt('context.viewing_model', { name: model.name, kind: model.kind, locale: uiContext.activeLocale ?? config?.locales?.default ?? '' }))
      if (uiContext.activeEntryId) {
        lines.push(agentPrompt('context.selected_entry', { entryId: uiContext.activeEntryId }))
      }
      lines.push(agentPrompt('context.use_defaults'))
    }
  }
  else {
    lines.push(agentPrompt('context.project_overview'))
  }

  if (uiContext.panelState === 'branch' && uiContext.activeBranch) {
    lines.push(agentPrompt('context.reviewing_branch', { branch: uiContext.activeBranch }))
  }

  if (uiContext.panelState === 'vocabulary') {
    lines.push(agentPrompt('context.vocabulary_panel'))
  }

  // Pinned context items
  if (uiContext.contextItems && uiContext.contextItems.length > 0) {
    lines.push('')
    lines.push(agentPrompt('context.pinned_header'))
    lines.push(agentPrompt('context.pinned_instruction'))
    for (const item of uiContext.contextItems) {
      switch (item.type) {
        case 'model':
          lines.push(`- Model: ${item.modelName ?? item.modelId}`)
          break
        case 'entry':
          lines.push(`- Entry "${item.entryId}" from ${item.modelName ?? item.modelId}${item.data ? `: ${JSON.stringify(item.data).substring(0, 200)}` : ''}`)
          break
        case 'field':
          lines.push(`- Field "${item.fieldId}" from ${item.modelName ?? item.modelId}${item.entryId ? ` (entry: ${item.entryId})` : ''} = ${JSON.stringify(item.data).substring(0, 200)}`)
          break
        case 'asset': {
          const assetData = item.data as Record<string, unknown> | undefined
          const assetPath = assetData?.originalPath ?? assetData?.path ?? item.assetId
          const assetInfo = assetData ? ` (${assetData.format ?? 'file'}, ${assetData.width ?? '?'}×${assetData.height ?? '?'})` : ''
          lines.push(`- Asset: ${assetData?.filename ?? item.assetId}${assetInfo} → path: ${assetPath}`)
          break
        }
      }
    }
  }

  return lines.join('\n')
}

// ─── Rules Section ───

/**
 * Base rules block — depends on `config` (project-stable),
 * `permissions` (role-stable per request), and `plan` (workspace-
 * stable). No intent dependency, so safe for the cached prefix.
 */
function buildBaseRulesSection(config: ContentrainConfig | null, permissions: AgentPermissions, plan?: import('./license').Plan, edition?: 'agpl' | 'ee', creditUnit?: CreditUnit): string {
  const effectivePlan = plan ?? 'starter'
  const workflow = config?.workflow ?? 'auto-merge'

  const rules = [
    // Context inference
    agentPrompt('rules.context_infer'),
    agentPrompt('rules.context_no_ask'),
    agentPrompt('rules.context_no_repeat'),

    // Content creation
    agentPrompt('rules.collection_id'),
    agentPrompt('rules.document_slug'),
    agentPrompt('rules.dictionary_values'),

    // Content reads — prefer brain cache
    agentPrompt('brain.tools_guide'),

    // Where publish status lives. `rules.system_fields` says status is
    // auto-managed and never goes in content data — but it never said how to
    // READ it, and no read tool advertised `meta`. An agent asked "is this
    // draft or published?" had nowhere to look, and reached for update_status.
    agentPrompt('rules.status_read'),

    // Reads are reads, writes are writes — never probe with a write.
    agentPrompt('rules.no_write_probe'),
    agentPrompt('rules.report_what_changed'),
    // A "can't see it" report is almost always status/locale, not cache —
    // checking first avoids blaming infrastructure for a draft.
    agentPrompt('rules.check_before_blaming_cache'),
    // A linked page that resolves to an entry is the target of an order, not
    // material for new content (#288).
    agentPrompt('rules.linked_page_target'),

    // Content updates
    agentPrompt('rules.update_existing_id'),
    agentPrompt('rules.update_merge'),
    agentPrompt('rules.targeted_text_edit'),
    agentPrompt('rules.verbatim_text'),
    agentPrompt('rules.check_near_duplicate'),
    // Scheduling is meta, not status — the two get conflated otherwise.
    agentPrompt('rules.scheduling'),
    agentPrompt('rules.no_invented_dates'),
    // Model updates merge the same way — a one-field payload used to replace a
    // 39-field model.
    agentPrompt('rules.model_update_merge'),

    // Write sizing — keep tool calls under the output-token ceiling
    agentPrompt('rules.batch_writes'),

    // Relations
    agentPrompt('rules.relation_value'),
    agentPrompt('rules.polymorphic_relation'),
    agentPrompt('rules.relation_verify'),

    // Validation
    agentPrompt('rules.validate_constraints'),
    agentPrompt('rules.select_options'),

    // i18n
    agentPrompt('rules.i18n_collection'),
    agentPrompt('rules.i18n_dictionary'),

    // Dictionary models hold user-facing UI copy
    agentPrompt('rules.ui_strings'),

    // Conversational behavior
    agentPrompt('rules.no_ask_and_act'),
    agentPrompt('rules.no_needless_confirmation'),
    agentPrompt('rules.professional_tone'),

    // Form submissions lifecycle
    agentPrompt('forms.lifecycle'),

    // Comments lifecycle (Studio DB, never Git)
    agentPrompt('comments.lifecycle'),

    // Serialization
    agentPrompt('rules.serialization_keys'),
    agentPrompt('rules.system_fields'),
  ]

  // Workflow rules. Deliberately not role-branched any more: on a review
  // project the approval policy decides whether a write merges itself, so an
  // owner's save can be held exactly like an editor's. A prompt that promised
  // the owner an auto-merge made the agent report one that never happened.
  if (workflow === 'auto-merge') {
    rules.push(agentPrompt('rules.auto_merge_owner'))
  }
  else {
    rules.push(agentPrompt('rules.review_branch'))
    rules.push(agentPrompt('rules.no_auto_merge'))
  }

  // Plan / edition narrative. Edition is orthogonal to plan: in
  // Community Edition (AGPL, no enterprise bridge) the plan-gated EE
  // features (media library, CDN, conversation keys, webhooks, SSO,
  // spam filter, model-specific access) do not exist and there is no
  // purchase path — advertising them or coaching upgrades gives the
  // user a wrong mental model. So suppress all plan/upgrade narrative
  // in Community and emit a single neutral self-host note instead.
  if (edition === 'agpl') {
    rules.push(agentPrompt('plan.community'))
  }
  else {
    // Plan-aware rules — inform agent about available features and guide user
    // Which shipped features the plan has or lacks comes from the catalog,
    // so the agent never promises what the plan does not grant (BG-1 P1-14).
    const planParams = {
      // Quotas in the account's own terms: a pre-v2 subscription keeps the
      // credits it was sold with, and the agent must not quote the v2 ones.
      ...getPlanParams(effectivePlan, creditLimitsFor(effectivePlan, creditUnit ?? CURRENT_CREDIT_UNIT)),
      missingFeatures: featuresMissingOnPlan(effectivePlan).join(', ') || 'nothing',
      includedFeatures: gatedFeaturesOnPlan(effectivePlan).join(', ') || 'every shipped feature',
    }
    if (effectivePlan === 'starter') {
      const upgradeParams = getUpgradeParams('starter', 'pro')
      rules.push(agentPrompt('plan.starter', planParams))
      rules.push(agentPrompt('plan.starter.upgrade_hint', upgradeParams))
    }
    else if (effectivePlan === 'pro') {
      rules.push(agentPrompt('plan.pro', planParams))
      rules.push(agentPrompt('plan.pro.upgrade_hint'))
    }
    else if (effectivePlan === 'enterprise') {
      rules.push(agentPrompt('plan.enterprise'))
    }

    // Feature upgrade guidance — when a tool returns a plan-gated error, help the user understand
    const gatedFeatures = planGatedFeaturesLabel()
    rules.push(agentPrompt('upgrade.guidance', { gatedFeatures }))
    const tierParams = {
      starterPrice: PLAN_PRICING.starter.priceMonthly ? `$${PLAN_PRICING.starter.priceMonthly}` : 'free',
      starterSeats: PLAN_PRICING.starter.seatsIncluded,
      proPrice: `$${PLAN_PRICING.pro.priceMonthly}`,
      proSeats: PLAN_PRICING.pro.seatsIncluded,
      gatedFeatures,
    }
    rules.push(agentPrompt('plan.tiers', tierParams))
  }

  return `## Rules\n${rules.map(r => `- ${r}`).join('\n')}`
}

/**
 * Intent-dependent rules. Returns `null` when no intent-specific rule
 * applies (the common case), so the caller can omit the section
 * entirely and keep the dynamic block minimal.
 */
function buildIntentRulesSection(intent: ClassifiedIntent): string | null {
  if (intent.category === 'out_of_scope') {
    return `## Additional Rules\n- ${agentPrompt('rules.off_topic')}`
  }
  return null
}
