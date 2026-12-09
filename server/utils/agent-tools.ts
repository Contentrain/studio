import type { StudioTool } from './agent-types'

/**
 * Studio Agent Tool definitions with orchestration metadata.
 *
 * Each tool includes:
 * - requiredPhase: which project phases allow this tool
 * - defaultAffects: what resources this tool typically changes
 * - workflowBehavior: how merge works (auto-merge, review-dependent, manual)
 *
 * Tool descriptions are the agent's primary reference for HOW to use each tool.
 * They must be precise about Contentrain's data format, constraints, and conventions.
 */

export const STUDIO_TOOLS: StudioTool[] = [
  {
    name: 'list_models',
    description: 'List all content models with their full field schemas, kind, domain, and i18n settings.',
    inputSchema: { type: 'object', properties: {} },
    requiredPhase: ['uninitialized', 'init_pending', 'active', 'error'],
    defaultAffects: { snapshotChanged: false, branchesChanged: false },
    workflowBehavior: 'none',
  },
  {
    name: 'get_content',
    description: 'Read content entries for a model and locale. Returns object-map for collections ({entryId: {fields}}), flat object for singletons ({field: value}), flat key-value for dictionaries ({key: "string value"}). Use this to look up existing entry IDs before updating, or to find valid relation targets. Publish status is NOT a content field — it comes back in the `meta` block: `meta[entryId].status` for collections and documents, `meta.status` for singletons and dictionaries.',
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'Model ID' },
        locale: { type: 'string', description: 'Locale code (defaults to context locale)' },
      },
      required: ['model'],
    },
    requiredPhase: ['active'],
    defaultAffects: { snapshotChanged: false, branchesChanged: false },
    workflowBehavior: 'none',
  },
  {
    name: 'save_content',
    description: `Create or update content. State which with \`mode\`:
- "update": change entries that already exist in this locale. Use the EXISTING id (collection) or slug (document) from brain_query / get_content. Refused if the entry does not exist in this locale.
- "create": add NEW entries. For a collection, pick a fresh 12-char lowercase hex id that no entry uses yet (check the content index / brain_query); for a document, a new slug. Refused if that id or slug already exists in this locale — never reuse an id to "create" over another entry. An i18n entry keeps ONE id across locales: create it in the first locale, then create it in the next locale with that same id.

BEFORE YOU WRITE, check the payload against the model's fields in the Content Schema — a refused save writes nothing and has to be redone:
- "create": include EVERY required field (dates as YYYY-MM-DD, date-times as ISO 8601).
- \`max: N chars\` is a character limit: count, and shorten before sending.
- \`unique\` fields (usually the slug) must differ from every other entry in that locale. Derive a slug from THIS entry's title, never a placeholder like "new-post"; if it is taken, add -2, -3, …
- A refusal lists each problem and a \`fix\` for it; apply them all and save again in the same turn.

Updates MERGE with existing data — only send changed fields. Inside an object field, only the sub-keys you send change; set a sub-key to null to remove it. Arrays are replaced as sent.

FORMAT BY KIND:
- collection: { "entryId": { field: value, ... } }
- document: slug + data (frontmatter) + body — or, to write several documents of one model in ONE commit, \`documents: [{ slug, data, body }]\` (up to 20; all or nothing: one invalid document writes none). Use it whenever you change more than one section of a guide.
- singleton: { field: value, ... } — always mode "update"
- dictionary: { "key": "string value", ... } — ALL values must be strings; mode "update"

STATUS: pass \`status: "published"\` to create-and-publish (or \`"draft"\` to unpublish) in the same commit — no separate update_status needed. Applies ONLY to the locale this call writes to, not the entry's other locales (use update_status for that). Without it, new entries are saved as draft and existing ones keep their status.

The result lists which entries were \`created\` and which \`updated\`, and \`statuses\` — the status each entry has once merged. "merged: true" does NOT mean published: say an entry is live only if its status is "published".

RELATION FIELDS:
- relation (single): set value to target entry ID (collection) or slug (document)
- relations (array): set value to string[] of IDs/slugs
- polymorphic (model is string[]): set value to { "model": "target-model", "ref": "id-or-slug" }

SCHEDULING: publish_at / expire_at go NEXT TO data, never inside it. They live in meta only and are a delivery gate on top of status — a published entry is served once publish_at has passed and until expire_at. They NEVER change status: a past publish_at does not publish a draft; publishing is update_status. A future publish_at on an entry that is ALREADY published takes it out of delivery until that date (the list shows it as "scheduled"); it does not only apply to some later re-publish. Say it that way to the user. null clears a date; omit to leave it unchanged.

IMPORTANT: Never include system fields (id, slug, status, source) in data.`,
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'Model ID' },
        mode: { type: 'string', enum: ['create', 'update'], description: '"create" = new entries only (refused if the id/slug exists); "update" = existing entries only (refused if missing)' },
        locale: { type: 'string', description: 'Locale code (defaults to context locale)' },
        data: { type: 'object', description: 'Content data — only include fields that changed. Required unless `documents` is used.' },
        slug: { type: 'string', description: 'Document slug (required for document kind only)' },
        body: { type: 'string', description: 'Markdown body (document kind only)' },
        documents: {
          type: 'array',
          maxItems: 20,
          description: 'Document kind only: several documents in one commit, instead of slug/data/body.',
          items: {
            type: 'object',
            properties: {
              slug: { type: 'string' },
              data: { type: 'object', description: 'Frontmatter fields — only those that changed' },
              body: { type: 'string', description: 'Markdown body (omit to keep the existing one)' },
            },
            required: ['slug'],
          },
        },
        status: { type: 'string', enum: ['published', 'draft'], description: 'Status for the entries this save touches, in the same commit. Omit to keep existing status (new entries: draft).' },
        publish_at: { type: ['string', 'null'], description: 'Scheduled publish date, ISO 8601. Meta only, never in data; does not change status. null clears; omit to leave unchanged.' },
        expire_at: { type: ['string', 'null'], description: 'Scheduled expiry, ISO 8601, after publish_at. Same rules as publish_at.' },
      },
      required: ['model', 'mode'],
    },
    requiredPhase: ['active'],
    defaultAffects: { snapshotChanged: false, branchesChanged: true },
    workflowBehavior: 'workflow-dependent',
  },
  {
    name: 'replace_in_field',
    description: `Fix a word, a typo, a link or a URL INSIDE a text field without re-sending the field. The server finds \`find\` in the current value and replaces it with \`replace\`; nothing else in the field can change.

Use this — not save_content — whenever the change is smaller than the field: a spelling fix, a changed link target, a renamed product, one sentence in a long markdown body. Re-sending a long field to change a few words corrupts text you did not mean to touch.

- \`find\` is an EXACT, case-sensitive match. Copy it verbatim from the current value (brain_query / get_content), with enough context to be unique.
- Every occurrence is replaced unless \`occurrence\` (1-based) names one. The result reports \`replacements\`: how many were replaced per edit.
- A \`find\` that does not occur is an ERROR and nothing is written — read the value again, never report it as fixed.
- All edits (up to 50, across entries of one model and locale) land in ONE commit, all-or-nothing.
- Documents: \`field: "body"\` edits the markdown body; any other field is frontmatter. Dictionaries: \`field\` is the key. Singletons and dictionaries take no \`entry\`.`,
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'Model ID' },
        locale: { type: 'string', description: 'Locale to edit. Omit to use the locale the user works in.' },
        edits: {
          type: 'array',
          minItems: 1,
          maxItems: 50,
          items: {
            type: 'object',
            properties: {
              entry: { type: 'string', description: 'Collection entry id or document slug. Omit for singletons and dictionaries.' },
              field: { type: 'string', description: 'Text field to edit; "body" for a document body; the key for a dictionary.' },
              find: { type: 'string', description: 'Exact text to find, copied from the current value.' },
              replace: { type: 'string', description: 'Replacement text; "" deletes the match.' },
              occurrence: { type: 'integer', minimum: 1, description: 'Replace only this occurrence (1-based). Omit to replace every occurrence.' },
            },
            required: ['field', 'find', 'replace'],
          },
        },
      },
      required: ['model', 'edits'],
    },
    requiredPhase: ['active'],
    defaultAffects: { snapshotChanged: false, branchesChanged: true },
    workflowBehavior: 'workflow-dependent',
  },
  {
    name: 'delete_content',
    description: `Delete entries from a model. For collections: pass entry IDs. For documents: pass slugs (the whole document is removed, every locale together — locale narrowing is not supported for documents). For dictionaries: pass keys as entryIds.

An entry is one translation unit: for an i18n collection or dictionary, deleting it removes EVERY configured locale's copy by default, in one commit — not just the locale you're working in. Pass \`locales\` (a subset) to delete only those locales and leave the rest; the result's \`remainingLocales\` lists which locales still hold the entry afterward. Omit \`locales\` for a non-i18n model.

The result always reports \`touchedLocales\` (what this call actually deleted) and \`files\` (the exact paths removed) — never guess either from the request.`,
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'Model ID' },
        locale: { type: 'string', description: 'Locale code (non-i18n models only; ignored for i18n collections/dictionaries — use `locales` there)' },
        entryIds: { type: 'array', items: { type: 'string' }, description: 'Entry IDs (collection), slugs (document) or keys (dictionary) to delete' },
        locales: { type: 'array', items: { type: 'string' }, description: 'i18n collections/dictionaries only: narrow the delete to these locales instead of every configured locale. Not supported for documents.' },
      },
      required: ['model', 'entryIds'],
    },
    requiredPhase: ['active'],
    defaultAffects: { snapshotChanged: false, branchesChanged: true },
    workflowBehavior: 'workflow-dependent',
  },
  {
    name: 'save_model',
    description: `Create a model, or update an existing one. Field definitions use Contentrain's 27 type system.

UPDATES MERGE — never replace. Send only the fields you are adding or changing; every field you omit is KEPT, and a field you send is merged property by property into its existing definition (so adding "label" does not drop "required"). title_field, description and the other top-level keys are kept when omitted. To remove a field, list it in remove_fields — that is the only way a save drops one. A removal or type change is refused with the affected entry count while content still uses the field; pass allow_breaking: true ONLY after the user has explicitly confirmed they want that content orphaned.

FIELD DEF FORMAT: { "fieldId": { type, required?, unique?, min?, max?, pattern?, options?, model?, items?, fields?, default?, description?, label?, order? } }
  fieldId: snake_case, starting with a letter. A legacy name the model already has is kept (and reported); a new field with a non-snake_case name is refused.
  label: human-readable name shown in the editor instead of the field id — a string, or { "tr": "...", "en": "..." } per locale
  order: display position in the edit form, ascending; fields without one come last, alphabetically

TITLE FIELD: title_field names the field shown as an entry's title (must be string/text/slug/email/url/code/markdown/richtext; "key" for dictionaries; a dotted path like "hero.heading" names a field one level inside an object field, for a singleton built from sections). Declare it when creating a model; an update keeps the existing value when omitted.

RELATION FIELDS: Include "model" property with target model ID(s).
  Single target: { "type": "relation", "model": "team-members" }
  Multiple targets (polymorphic): { "type": "relations", "model": ["blog-post", "page"] }

ARRAY FIELDS: Include "items" property.
  Simple: { "type": "array", "items": "string" }
  Object items: { "type": "array", "items": { "type": "object", "fields": { ... } } }

OBJECT FIELDS: Include nested "fields" (max 2 levels deep).
  { "type": "object", "fields": { "street": { "type": "string" }, "city": { "type": "string" } } }

DICTIONARY: kind="dictionary" requires NO fields property. All content is free key-value strings.`,
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Model ID (kebab-case, lowercase)' },
        name: { type: 'string', description: 'Human-readable display name' },
        kind: { type: 'string', enum: ['singleton', 'collection', 'document', 'dictionary'], description: 'Content kind' },
        domain: { type: 'string', description: 'Content domain (directory name)' },
        i18n: { type: 'boolean', description: 'Multi-locale support' },
        title_field: { type: 'string', description: 'Field shown as an entry\'s title in listings, pickers and relation references ("key" for dictionaries). Required when creating; kept when omitted on update.' },
        description: { type: 'string', description: 'Model description' },
        fields: { type: 'object', description: 'Field definitions to add or change (not needed for dictionary). On update, omitted fields are kept.' },
        remove_fields: { type: 'array', items: { type: 'string' }, description: 'Field IDs to remove from an existing model. Refused while content still uses them unless allow_breaking is set.' },
        allow_breaking: { type: 'boolean', description: 'Confirm a field removal, type change, kind or i18n change that orphans existing content. Only after the user explicitly asked for it.' },
      },
      required: ['id', 'name', 'kind', 'domain'],
    },
    requiredPhase: ['active'],
    defaultAffects: { snapshotChanged: true, branchesChanged: true },
    workflowBehavior: 'workflow-dependent',
  },
  {
    name: 'validate',
    description: 'Validate content against model schemas. Checks: required fields, type mismatches, relation integrity, locale parity.',
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'Model ID (optional — validates all if omitted)' },
        locale: { type: 'string', description: 'Locale (optional)' },
      },
    },
    requiredPhase: ['active', 'uninitialized', 'init_pending', 'error'],
    defaultAffects: { snapshotChanged: false, branchesChanged: false },
    workflowBehavior: 'none',
  },
  {
    name: 'list_branches',
    description: 'List pending cr/* content branches. These are feature branches for individual operations awaiting merge or review.',
    inputSchema: { type: 'object', properties: {} },
    requiredPhase: ['active', 'init_pending', 'error'],
    defaultAffects: { snapshotChanged: false, branchesChanged: false },
    workflowBehavior: 'none',
  },
  {
    name: 'merge_branch',
    description: 'Merge a cr/* content branch into the contentrain SSOT branch. On a review-workflow project the branch must first collect the approvals its policy asks for in the review panel; until then the merge is refused and the branch stays pending — calling this is not an approval. context.json is regenerated on contentrain automatically after the merge. The default branch (main/master) is NOT touched — it is informational only.',
    inputSchema: {
      type: 'object',
      properties: { branch: { type: 'string', description: 'Branch name (e.g., cr/content/blog-post/en/1774800862-27c1)' } },
      required: ['branch'],
    },
    requiredPhase: ['active', 'init_pending'],
    defaultAffects: { snapshotChanged: true, branchesChanged: true },
    workflowBehavior: 'manual',
  },
  {
    name: 'reject_branch',
    description: 'Reject and delete a content branch. Discards all changes in that branch.',
    inputSchema: {
      type: 'object',
      properties: { branch: { type: 'string', description: 'Branch name' } },
      required: ['branch'],
    },
    requiredPhase: ['active', 'init_pending'],
    defaultAffects: { branchesChanged: true, snapshotChanged: false },
    workflowBehavior: 'manual',
  },
  {
    name: 'request_changes',
    description: 'Send a pending cr/* content branch back to its author with a comment instead of merging or rejecting it. The branch stays open; the request is visible in the review panel and cleared when the branch is merged or rejected. Only use wording the user asked you to send.',
    inputSchema: {
      type: 'object',
      properties: {
        branch: { type: 'string', description: 'Branch name' },
        comment: { type: 'string', description: 'What should change before this can be approved' },
      },
      required: ['branch', 'comment'],
    },
    requiredPhase: ['active', 'init_pending'],
    defaultAffects: { branchesChanged: true, snapshotChanged: false },
    workflowBehavior: 'none',
  },
  {
    name: 'init_project',
    description: `Initialize .contentrain/ structure in a new repository. Creates config.json, vocabulary.json, context.json, model definitions, and empty content files.

Provide initial models with full field definitions using Contentrain's 27 type system. Each model needs: id (kebab-case), name, kind, domain, i18n, and fields (except dictionary).`,
    inputSchema: {
      type: 'object',
      properties: {
        stack: { type: 'string', description: 'Framework: nuxt, next, astro, sveltekit, remix, vue, react, other' },
        locales: { type: 'array', items: { type: 'string' }, description: 'Supported locale codes (e.g., ["en", "tr"])' },
        domains: { type: 'array', items: { type: 'string' }, description: 'Content domains (e.g., ["marketing", "blog", "system"])' },
        models: {
          type: 'array',
          description: 'Initial model definitions with full field schemas',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string' },
              name: { type: 'string' },
              kind: { type: 'string', enum: ['singleton', 'collection', 'document', 'dictionary'] },
              domain: { type: 'string' },
              i18n: { type: 'boolean' },
              fields: { type: 'object' },
            },
            required: ['id', 'name', 'kind', 'domain'],
          },
        },
      },
      required: ['stack', 'locales', 'domains'],
    },
    requiredPhase: ['uninitialized'],
    defaultAffects: { snapshotChanged: true, branchesChanged: true },
    workflowBehavior: 'auto-merge',
  },
  {
    name: 'copy_locale',
    description: 'Copy content from one locale to another for a model. Useful for bootstrapping translations — copies all entries from source locale to target locale. Existing target content is NOT overwritten.',
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'Model ID' },
        from: { type: 'string', description: 'Source locale code (e.g., "en")' },
        to: { type: 'string', description: 'Target locale code (e.g., "tr")' },
      },
      required: ['model', 'from', 'to'],
    },
    requiredPhase: ['active'],
    defaultAffects: { branchesChanged: true, snapshotChanged: false },
    workflowBehavior: 'workflow-dependent',
  },

  // ─── Brain Tools (cached content access) ───

  {
    name: 'brain_query',
    description: `Read content for a model and locale from the project brain cache. Faster than get_content — returns instantly from cache. Use this for reading content.

Publish status comes back in the \`meta\` block: \`meta[entryId].status\` for collections and documents, \`meta.status\` for singletons and dictionaries. Passing \`entryId\` (an id for a collection, a slug for a document) narrows \`meta\` to that one entry — this is the cheapest way to answer "is this entry draft or published?". \`entryId\` does not apply to singletons or dictionaries — there is only the one record, returned in \`data\` either way.

Without \`entryId\`, a collection or document model comes back as a PAGE, not everything at once: \`data\` is an array of entries, alongside \`total\` (how many matched), \`returned\` (this page's size), \`offset\`, and \`truncated\` (true when more pages remain — raise \`offset\` by \`returned\` to get the rest). Without \`fields\`, markdown/richtext fields and a document's \`body\` are left out of the page by default (listed in \`omittedFields\`) — ask for them by name in \`fields\`, or use \`entryId\` for one entry's full content. Narrow with \`where\`/\`sort\`/\`fields\` rather than paging through everything: "all articles in category X" is \`where: { category: "x" }\` (matches a \`relations\` array too, by containing "x"); "the latest 10 articles" is \`sort: { field: "publish_at", direction: "desc" }, limit: 10\`. A field name not on the model (in \`where\`, \`sort\`, or \`fields\`) is refused with the valid list, rather than silently matching nothing.`,
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'Model ID' },
        locale: { type: 'string', description: 'Locale code (default: context locale)' },
        entryId: { type: 'string', description: 'Specific entry id (collection) or slug (document). Not applicable to singletons/dictionaries.' },
        where: { type: 'object', description: 'Equality filter, field name -> exact value. Only entries matching every given field are returned. No operators — exact match only. Against a `relations` field, matches if the value is in the array; against a relation field storing a polymorphic { model, ref }, matches the ref.' },
        sort: {
          type: 'object',
          description: 'Order results by one field.',
          properties: {
            field: { type: 'string', description: 'Field to sort by' },
            direction: { type: 'string', enum: ['asc', 'desc'], description: 'Default: asc' },
          },
        },
        fields: { type: 'array', items: { type: 'string' }, description: 'Only return these fields per entry (plus the id/slug) — overrides the default omission of large text fields. Omit to get every field except markdown/richtext/body (see omittedFields on the result).' },
        limit: { type: 'number', description: 'Entries per page (default 20, max 100). Ignored with entryId.' },
        offset: { type: 'number', description: 'Entries to skip, for the next page (default 0). Ignored with entryId.' },
      },
      required: ['model'],
    },
    requiredPhase: ['active'],
    defaultAffects: { snapshotChanged: false, branchesChanged: false },
    workflowBehavior: 'none',
  },
  {
    name: 'brain_search',
    description: 'Full-text search across all project content. Multi-word queries match per word across all of an entry\'s fields (best matches first) — you do not need the exact stored phrasing. Returns matching entries with model ID, entry ID, publish status, and preview text.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search text' },
        model: { type: 'string', description: 'Limit to specific model (optional)' },
        limit: { type: 'number', description: 'Max results (default: 10)' },
      },
      required: ['query'],
    },
    requiredPhase: ['active'],
    defaultAffects: { snapshotChanged: false, branchesChanged: false },
    workflowBehavior: 'none',
  },

  // ─── Media Tools ───

  {
    name: 'search_media',
    description: 'Search the project media library. Returns assets with path, delivery URL, size (bytes), upload date (createdAt), variants, dimensions, blurhash, and alt text. Use this to find existing images before uploading new ones.',
    inputSchema: {
      type: 'object',
      properties: {
        query: { type: 'string', description: 'Search by filename, alt text, or tags' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Filter by tags' },
        type: { type: 'string', description: 'Filter by MIME type prefix (e.g. "image", "video")' },
        limit: { type: 'number', description: 'Max results (default: 10)' },
      },
    },
    requiredPhase: ['active'],
    defaultAffects: { snapshotChanged: false, branchesChanged: false },
    workflowBehavior: 'none',
  },
  {
    name: 'upload_media',
    description: `Upload an image from URL to the project media library. Automatically optimizes, generates variants, and returns the media path. Use the returned path in save_content for image/video/file fields.

Example: upload_media({ url: "https://...", alt: "Hero banner" }) → { path: "media/original/abc123.webp", ... }
Then: save_content({ model: "hero", data: { cover: "media/original/abc123.webp" } })`,
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: 'string', description: 'Source image URL to fetch and upload' },
        alt: { type: 'string', description: 'Alt text for accessibility' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Tags for organization' },
        variants: { type: 'string', description: 'Variant preset name (e.g. "hero-image", "avatar") or omit for default' },
      },
      required: ['url'],
    },
    requiredPhase: ['active'],
    defaultAffects: { snapshotChanged: false, branchesChanged: false },
    workflowBehavior: 'none',
  },
  {
    name: 'get_media',
    description: 'Get full metadata for one media asset. Identify it by assetId, or by the media path (`media/original/…`) or delivery URL you already have from content, an attachment, or search_media — the id inside a path is NOT the asset id. Returns variants, dimensions, size, blurhash, alt, tags, and usage info.',
    inputSchema: {
      type: 'object',
      properties: {
        assetId: { type: 'string', description: 'Asset UUID (the `id` from search_media)' },
        path: { type: 'string', description: 'Stored media path, e.g. "media/original/abc123.webp"' },
        url: { type: 'string', description: 'This project\'s delivery URL for the asset' },
      },
    },
    requiredPhase: ['active'],
    defaultAffects: { snapshotChanged: false, branchesChanged: false },
    workflowBehavior: 'none',
  },
  {
    name: 'update_status',
    description: `WRITE — changes what the public site serves. Sets the publish status of content entries: "published" (live), "draft" (hidden), or "archived". It does not change field values.

Call it ONLY when the user asked for the status to change. NEVER call it to find out what the status IS — reading is what brain_query and brain_search are for, and their \`meta\`/\`status\` fields answer that question without touching anything.

An entry's status is one fact about the whole entry: for an i18n model, this sets EVERY configured locale by default, in one commit — not just the locale you're working in (unlike save_content's inline \`status\`, which only ever touches the locale it writes to). Pass \`locales\` to narrow to a subset; the result's \`remainingLocales\` lists which locales were left at their old status.

Returns \`statusChanges\`: [{ entryId, from, to, locale? }] for every entry named (\`locale\` present only when this call touched more than one), so report the transition you actually caused ("draft → published"), never "it was already published" about an entry you just published. Also returns \`touchedLocales\`. An entry already at the requested status everywhere in scope is left untouched and comes back with \`unchanged: true\`.`,
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'Model ID' },
        locale: { type: 'string', description: 'Locale code (non-i18n models only; ignored for i18n models — use `locales` there). Defaults to context locale.' },
        entryIds: { type: 'array', items: { type: 'string' }, description: 'Entry IDs (collection) or slugs (document) to update' },
        status: { type: 'string', enum: ['published', 'draft', 'archived'], description: 'New status' },
        locales: { type: 'array', items: { type: 'string' }, description: 'i18n models only: narrow the status change to these locales instead of every configured locale.' },
      },
      required: ['model', 'entryIds', 'status'],
    },
    requiredPhase: ['active'],
    defaultAffects: { branchesChanged: true, snapshotChanged: false },
    workflowBehavior: 'workflow-dependent',
  },
  {
    name: 'update_media',
    description: 'Update metadata (alt text, tags, focal point) on an existing media asset. Use this to fix missing alt text or tags flagged in content health.',
    inputSchema: {
      type: 'object',
      properties: {
        assetId: { type: 'string', description: 'Asset UUID' },
        alt: { type: 'string', description: 'Alt text for accessibility' },
        tags: { type: 'array', items: { type: 'string' }, description: 'Tags' },
        focalPoint: { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, description: 'Focal point for cropping (each 0-1)' },
      },
      required: ['assetId'],
    },
    requiredPhase: ['active'],
    defaultAffects: { snapshotChanged: false, branchesChanged: false },
    workflowBehavior: 'none',
  },
  {
    name: 'delete_media',
    description: 'Delete a media asset and all its variants from storage. Permanent. Check the asset usage via get_media first if it may be referenced by content.',
    inputSchema: {
      type: 'object',
      properties: {
        assetId: { type: 'string', description: 'Asset UUID' },
      },
      required: ['assetId'],
    },
    requiredPhase: ['active'],
    defaultAffects: { snapshotChanged: false, branchesChanged: false },
    workflowBehavior: 'none',
  },
  {
    name: 'branch_health',
    description: 'Check the health of pending cr/* branches: how many are unmerged and whether the project is near the warn/block thresholds. Writes are blocked once the block limit is reached, so advise merging or rejecting open branches when the status is warning or blocked.',
    inputSchema: { type: 'object', properties: {} },
    requiredPhase: ['active', 'init_pending', 'error'],
    defaultAffects: { snapshotChanged: false, branchesChanged: false },
    workflowBehavior: 'none',
  },
  {
    name: 'relation_expand',
    description: 'Resolve relations for a content entry. direction "forward" (default) lists the entries this one points to (with labels); "reverse" lists entries that reference this one ("what links here"). Saves chaining brain_query calls by hand.',
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'Model ID of the entry' },
        entryId: { type: 'string', description: 'Entry ID (collection) or slug (document)' },
        locale: { type: 'string', description: 'Locale code (defaults to context locale)' },
        direction: { type: 'string', enum: ['forward', 'reverse'], description: 'forward (default) or reverse' },
      },
      required: ['model', 'entryId'],
    },
    requiredPhase: ['active'],
    defaultAffects: { snapshotChanged: false, branchesChanged: false },
    workflowBehavior: 'none',
  },
  {
    name: 'vocabulary',
    description: 'Read or update the project glossary (vocabulary.json). action "get" returns all terms; action "set" merges the provided terms. Each term maps locale → string; keep the same locale keys across terms.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['get', 'set'], description: 'get (read all terms) or set (merge terms)' },
        terms: { type: 'object', description: 'For "set": { "term-key": { "en": "Value", "tr": "Değer" } }' },
      },
      required: ['action'],
    },
    requiredPhase: ['active'],
    defaultAffects: { snapshotChanged: false, branchesChanged: true },
    workflowBehavior: 'workflow-dependent',
  },
  {
    name: 'add_locale',
    description: 'Register a new supported locale in the project config so content can be translated into it. This only adds the locale to config — afterwards use copy_locale or save_content to create the translated content.',
    inputSchema: {
      type: 'object',
      properties: {
        locale: { type: 'string', description: 'BCP-47 locale code (e.g., "fr" or "fr-FR")' },
      },
      required: ['locale'],
    },
    requiredPhase: ['active'],
    defaultAffects: { snapshotChanged: true, branchesChanged: true },
    workflowBehavior: 'workflow-dependent',
  },
  {
    name: 'delete_model',
    description: 'PERMANENTLY delete a model AND all of its content and metadata (every locale and every entry). Destructive and cannot be undone — only call after the user explicitly confirms they want the model and all its content removed. Refused if other content still references this model via relations (clear those references first). Admin only.',
    inputSchema: {
      type: 'object',
      properties: {
        model: { type: 'string', description: 'Model ID to delete' },
      },
      required: ['model'],
    },
    requiredPhase: ['active'],
    defaultAffects: { snapshotChanged: true, branchesChanged: true },
    workflowBehavior: 'workflow-dependent',
  },
  {
    name: 'brain_analyze',
    description: 'Run content analysis across the entire project. Returns detailed audit results. Types: seo_audit (missing meta, title issues), locale_parity (untranslated entries), stale_content (90+ days old), quality_score (overall health), full (all checks).',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['seo_audit', 'locale_parity', 'stale_content', 'quality_score', 'full'], description: 'Analysis type' },
      },
      required: ['type'],
    },
    requiredPhase: ['active'],
    defaultAffects: { snapshotChanged: false, branchesChanged: false },
    workflowBehavior: 'none',
  },

  // ─── Schema Validation Tool ───

  {
    name: 'validate_schema',
    description: 'Run schema validation on the project. Returns health score, model count, valid models, and warnings about breaking changes, missing fields, type mismatches, and structural issues. Use this instead of validate for comprehensive schema-level checks.',
    inputSchema: { type: 'object', properties: {}, required: [] },
    requiredPhase: ['active'],
    defaultAffects: { models: [], locales: [], snapshotChanged: false, branchesChanged: false },
    workflowBehavior: 'none',
  },

  // ─── Form Submissions ───

  {
    name: 'list_submissions',
    description: 'List form submissions for a model. Returns pending/approved/rejected submissions with contact data and metadata. Only works on form-enabled collection models.',
    inputSchema: {
      type: 'object',
      properties: {
        modelId: { type: 'string', description: 'Collection model ID that has form enabled' },
        status: { type: 'string', description: 'Filter by status: pending, approved, rejected, spam. Default: pending' },
        limit: { type: 'number', description: 'Max results (default 20, max 100)' },
      },
      required: ['modelId'],
    },
    requiredPhase: ['active'],
    defaultAffects: { models: [], locales: [], snapshotChanged: false, branchesChanged: false },
    workflowBehavior: 'none',
  },
  {
    name: 'approve_submission',
    description: 'Approve a form submission: creates a content entry in the collection from the submission data and marks the submission approved. On auto-merge projects the entry publishes immediately; on review projects it lands on a cr/* branch for approval.',
    inputSchema: {
      type: 'object',
      properties: {
        submissionId: { type: 'string', description: 'Submission UUID to approve' },
      },
      required: ['submissionId'],
    },
    requiredPhase: ['active'],
    defaultAffects: { models: [], locales: [], snapshotChanged: true, branchesChanged: true },
    workflowBehavior: 'workflow-dependent',
  },
  {
    name: 'reject_submission',
    description: 'Reject a form submission. The submission is marked as rejected and no content entry is created.',
    inputSchema: {
      type: 'object',
      properties: {
        submissionId: { type: 'string', description: 'Submission UUID to reject' },
      },
      required: ['submissionId'],
    },
    requiredPhase: ['active'],
    defaultAffects: { models: [], locales: [], snapshotChanged: false, branchesChanged: false },
    workflowBehavior: 'none',
  },

  // ─── Comments (Studio-managed, moderation queue lives in the Studio DB) ───

  {
    name: 'list_comments',
    description: 'List comments awaiting moderation (or by status) for this project. Optionally narrow to one model or one entry. Comments live in the Studio database, not in Git; only models with comments enabled receive them.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', description: 'Filter by status: pending, approved, rejected, spam. Default: pending' },
        modelId: { type: 'string', description: 'Only comments on entries of this model' },
        entryId: { type: 'string', description: 'Only comments on this entry (requires modelId)' },
        limit: { type: 'number', description: 'Max results (default 20, max 100)' },
      },
      required: [],
    },
    requiredPhase: ['active'],
    defaultAffects: { models: [], locales: [], snapshotChanged: false, branchesChanged: false },
    workflowBehavior: 'none',
  },
  {
    name: 'approve_comment',
    description: 'Approve a comment so it is shown publicly on the entry. No Git write — comments are Studio-managed.',
    inputSchema: {
      type: 'object',
      properties: {
        commentId: { type: 'string', description: 'Comment UUID to approve' },
      },
      required: ['commentId'],
    },
    requiredPhase: ['active'],
    defaultAffects: { models: [], locales: [], snapshotChanged: false, branchesChanged: false },
    workflowBehavior: 'none',
  },
  {
    name: 'reject_comment',
    description: 'Reject a comment or mark it as spam. Rejected/spam comments are hidden from the public entry and stay in the moderation log.',
    inputSchema: {
      type: 'object',
      properties: {
        commentId: { type: 'string', description: 'Comment UUID to reject' },
        spam: { type: 'boolean', description: 'true = mark as spam instead of rejected' },
      },
      required: ['commentId'],
    },
    requiredPhase: ['active'],
    defaultAffects: { models: [], locales: [], snapshotChanged: false, branchesChanged: false },
    workflowBehavior: 'none',
  },
  {
    name: 'reply_comment',
    description: 'Post a public reply to a comment on behalf of the current user (as a moderator). The reply is published immediately; replying to a pending comment approves it first. Only use text the user asked you to post.',
    inputSchema: {
      type: 'object',
      properties: {
        commentId: { type: 'string', description: 'Comment UUID to reply to' },
        body: { type: 'string', description: 'Reply text (plain text)' },
      },
      required: ['commentId', 'body'],
    },
    requiredPhase: ['active'],
    defaultAffects: { models: [], locales: [], snapshotChanged: false, branchesChanged: false },
    workflowBehavior: 'none',
  },
]

/**
 * Filter tools by user permissions (role-based).
 */
export function filterToolsByPermissions(
  tools: StudioTool[],
  availableToolNames: string[],
): StudioTool[] {
  return tools.filter(t => availableToolNames.includes(t.name))
}
