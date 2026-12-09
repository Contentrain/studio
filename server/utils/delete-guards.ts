/**
 * Inbound-reference guards for deletes, shared by the chat agent's
 * `delete_content` / `delete_model` tools and the editor's direct delete
 * routes. One rule in one place: a delete that would leave other content
 * pointing at nothing is refused, whichever surface asked for it (#293).
 *
 * Both read the content brain. `checked: false` means the brain did not know
 * the model, so there was nothing to check against — said out loud by the
 * callers, never skipped silently.
 */

import type { FieldDef, ModelDefinition } from '@contentrain/types'
import type { ExpandModelView } from './relation-expand'
import { brainRefEntries, findInboundEntryRefs, findInboundModelRefs } from './relation-expand'

interface BrainLike {
  models: Map<string, ModelDefinition>
  content: Map<string, unknown>
}

export type InboundEntryRef = { model: string, ref: string, field: string, label: string | null, target: string }
export type InboundModelRef = { model: string, ref: string, field: string }

/** Entries elsewhere that still reference any of `entryIds` in `modelId`. */
export function inboundEntryRefs(brain: BrainLike, modelId: string, entryIds: string[]): { checked: boolean, inbound: InboundEntryRef[] } {
  if (!brain.models.has(modelId)) return { checked: false, inbound: [] }
  const views: ExpandModelView[] = []
  for (const [key, data] of brain.content) {
    const m = key.slice(0, key.indexOf(':'))
    const def = brain.models.get(m)
    if (def?.fields) views.push({ modelId: m, fields: def.fields as Record<string, FieldDef>, entries: brainRefEntries(data) })
  }
  return { checked: true, inbound: findInboundEntryRefs(modelId, entryIds, views) }
}

/** Entries in other models that still reference any entry of `modelId`. */
export function inboundModelRefs(brain: BrainLike, modelId: string): { checked: boolean, inbound: InboundModelRef[] } {
  if (!brain.models.has(modelId)) return { checked: false, inbound: [] }
  const views: ExpandModelView[] = []
  const targetRefs = new Set<string>()
  for (const [key, data] of brain.content) {
    const m = key.slice(0, key.indexOf(':'))
    if (m === modelId) {
      for (const ref of brainRefEntries(data).keys()) targetRefs.add(ref)
      continue
    }
    const def = brain.models.get(m)
    if (def?.fields) views.push({ modelId: m, fields: def.fields as Record<string, FieldDef>, entries: brainRefEntries(data) })
  }
  return { checked: true, inbound: findInboundModelRefs(modelId, targetRefs, views) }
}

/** The fixed label, then up to `limit` references — what a refusal names. */
export function describeInboundEntryRefs(inbound: InboundEntryRef[], limit = 20): string {
  const shown = inbound.slice(0, limit).map(r => `${r.model}.${r.ref} (${r.field}${r.label ? `, "${r.label}"` : ''}) → ${r.target}`)
  return `${shown.join('; ')}${inbound.length > limit ? ` +${inbound.length - limit} more` : ''}`
}

export function describeInboundModelRefs(inbound: InboundModelRef[], limit = 10): string {
  const list = inbound.slice(0, limit).map(r => `${r.model}.${r.ref} (${r.field})`).join(', ')
  return `${list}${inbound.length > limit ? ` +${inbound.length - limit} more` : ''}`
}
