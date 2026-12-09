# Changelog

## v0.5.1

[compare changes](https://github.com/Contentrain/studio/compare/v0.5.0...v0.5.1)

### ⚠️ Upgrade notes

No migrations, no new environment variables, no dependency changes. New UI strings ride in the `ui-strings` dictionary.

### 🩹 Fixes

- **editor:** formatting keeps the caret, the selection, the scroll position and undo; bold/italic never wrap edge whitespace or cross a blank line, so the delivered markdown always renders (no literal `**`); Cmd/Ctrl+B and Cmd/Ctrl+I (#555)
- **content:** "New entry", "Delete entry", "Delete document" and "Delete model" go through the content routes, not an AI turn — no credits spent, and they keep working when AI credits run out; refused agent saves return field limits and fix hints so the model corrects them in the same turn (#558)
- **content:** the editor no longer looks locked while permissions load or after a failed sync — a loading state, an inline retry and automatic retries; a failed brain-cache rebuild serves the previous copy marked stale (#556)
- **content:** a status change or save refreshes the list in place; a change held for review shows as "review" (#559)
- **content:** leaving the list right after a status change no longer leaves it on the pre-change copy until a reload; only the newest sync writes the client cache, and the server re-reads the tree after a write (#561)
- **migration-media:** apply the legacy-host spelling of old-site files (#548)

### 🚀 Enhancements

- **editor:** paste from Word and Google Docs keeps headings, bold, italics, lists and links (#557)

### 📖 Documentation

- **license:** Contentrain, Inc. (Delaware corporation), not Contentrain, LLC (#547)

## v0.5.0

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.23...v0.5.0)

### ⚠️ Upgrade notes

**1. Migrations 055 and 056 run before the new image serves.**
The Railway pre-deploy command (`node scripts/migrate-postgres.mjs`) runs them; on plain PostgreSQL, `pnpm db:migrate:pg`; on the Supabase pair, `supabase db push`. `postgres/` is unchanged; both files are in `supabase/migrations/`, which every runner applies. Nothing is backfilled and the previous image never reads the new columns, so rolling back the image alone is safe.
- `055_migrate_bundle_prepaid.sql`:
  - `migrate_grants` gains `collector` (`text NOT NULL DEFAULT 'studio_polar'`, CHECK `studio_polar`/`migrate`), and `payment_ref`, `prepaid_starts_at`, `prepaid_ends_at` and `renewal_subscription_id` (all nullable), plus the shape CHECK `migrate_grants_prepaid_shape`, which existing rows satisfy;
  - `workspaces` gains `prepaid_until` and `prepaid_plan` (CHECK `starter`/`pro`, both null or both set);
  - `migrate_grants_revoked_shape` is dropped and re-added with `studio_not_delivered` as an allowed reason. This is the one non-additive step: narrowing it back later fails only once a grant has been revoked with that reason.
- `056_migrate_prepaid_reminders.sql`: `migrate_grants.prepaid_reminder_stage` (`smallint NOT NULL DEFAULT 0`, CHECK 0–3) and the partial index `migrate_grants_prepaid_ends_idx`.

**2. No new environment variables, and no new flag.**
`nuxt.config.ts` and `.env.example` are unchanged since v0.4.23. Keep Studio sells on the existing `NUXT_POLAR_STARTER_YEARLY_PRODUCT_ID` / `NUXT_POLAR_PRO_YEARLY_PRODUCT_ID`; Stripe has no yearly products, so Keep Studio is Polar only. The prepaid year is off by default: it starts only when Migrate provisions an order with `billing.collector: 'migrate'` and then calls `POST /api/migrate/grants/activate`. Every existing grant is `studio_polar`, and without `NUXT_MIGRATE_CLAIM_PUBLIC_KEY` there are no claim links at all. A deployment that never sees such an order behaves as before.

**3. A new background job.** The `migrate-prepaid-sweep` Nitro plugin runs 90 seconds after start and then every 6 hours. With no prepaid grants it does nothing. Its mails (`prepaid-ending`, `prepaid-ended`, `prepaid-renewed`) are skipped when no email provider is configured; the end of a year still runs.

**4. Dependencies.** `@contentrain/types` 1.79.2 → 1.80.0 (`billing.collector`, the activate contract) (#542).

### 🚀 Enhancements

- **migrate:** a prepaid Studio year when Migrate collects the bundle payment itself (#542)
  - Provision with collector `migrate` reserves the grant with no Polar call, and the signed `POST /api/migrate/grants/activate` starts the year from the payment. No subscription is created and nothing renews by itself.
  - During the year the billing state is `prepaid` and the plan is `prepaid_plan`; overage stays locked (reason `prepaid`) and an ordinary checkout is refused (`prepaid_active`). The Polar bundle path is unchanged.
- **migrate:** the end of a prepaid year, and "Keep Studio" renewal (#545)
  - The billing page shows "Prepaid through {date}". From 30 days before the end, an owner or admin can choose Starter or Pro yearly, with a trial that ends with the year, so nothing is charged before then.
  - The sweep mails the owner at T−30 and T−7, takes the year off at the end and, without a renewal, the workspace falls back to free.
  - Revoking a grant during the year also cancels its renewal; attach is refused in the last 30 days of a year with no renewal (`attach_prepaid_ending`).

### 📖 Documentation

- `docs/PAYMENT_PROVIDERS.md`: "Prepaid Studio year" (#542, #545).

## v0.4.23

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.22...v0.4.23)

### ⚠️ Upgrade notes

**No migrations, no new environment variables.**
`supabase/` and `postgres/` are unchanged since v0.4.22, and the code reads no new `NUXT_*` or `process.env` key. Rolling back the image alone is safe.

- Connector (OAuth) users connected before this deploy have no media scopes. They must reconnect once to get them. Only grants on media-eligible projects gain them (#541).

### 🩹 Fixes

- The connector now gets the media tools on projects that can use them (#541).
  - Before, a new connection never asked for `media:read`/`media:write`. The media tools stayed hidden, so the client never called one and never got the prompt to add them.
  - On deployments with the media stack, a new connection now asks for the media scopes. Consent grants them only when the chosen project can use media: plan with media, CDN delivery on, and a workspace owner. Otherwise the connection is granted without them, and the consent screen lists media permissions only for such a project.
- The Migrate revoke route's 404 names its code, `grant_not_found` (#544).

### 📖 Documentation

- `CLAUDE.md`, `AGENTS.md` and `docs/REMOTE_MCP.md`: when OAuth asks for and grants the media scopes (#541).

## v0.4.22

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.21...v0.4.22)

### ⚠️ Upgrade notes

**No migrations, no new environment variables.**
`supabase/` and `postgres/` are unchanged since v0.4.21, and the code reads no new `NUXT_*` or `process.env` key. Rolling back the image alone is safe.

- MCP clients connected before this deploy still hold a session from the old process, which answers 400. Those clients must reconnect once after this deploy. From the next deploy on, they re-initialize on their own (#539).

### 🩹 Fixes

- `@contentrain/mcp` 3.12.1 → 3.12.2 (#539).
  - Before, a session id from before a restart got `400 Server not initialized` on MCP Cloud and the remote endpoint. The connected client stayed broken until it reconnected by hand. It now gets `404 Session not found`, as the Streamable HTTP spec requires, and the client starts a new session.

## v0.4.21

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.20...v0.4.21)

### ⚠️ Upgrade notes

**No migrations, no new environment variables.**
`supabase/` and `postgres/` are unchanged since v0.4.20, and the code reads no new `NUXT_*` or `process.env` key. Rolling back the image alone is safe.

- The remote endpoint's `tools/list` now lists only the tools the API key or OAuth grant can call. A client with a narrower key or grant sees fewer tools than before. Calling a tool outside the grant is refused, as before (#536).

### 🩹 Fixes

- The remote endpoint sends the media identity headers only when the caller may call a media tool: the key opted into media tools, or its allowed tools include one. A `content:read` grant gets none (#534).
- The OAuth consent screen no longer preselects a workspace or project. The person picks both, and changing the workspace clears the project (#535).
- The remote endpoint's `tools/list` is filtered by the same rule that refuses a call. The filter runs on both JSON and SSE responses (#536).
- `@contentrain/mcp` 3.12.0 → 3.12.1 (#537).
  - `contentrain_content_list` with `resolve: true` now works on MCP Cloud and the remote endpoint. 3.12.0 threw "requires local filesystem access". The tool list and annotations are the same as 3.12.0.

### 📖 Documentation

- `CLAUDE.md`: the MCP Cloud notes say `tools/list` follows the key's or grant's tools (#536).

## v0.4.20

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.19...v0.4.20)

### ⚠️ Upgrade notes

**No migrations, no new environment variables.**
`supabase/` and `postgres/` are unchanged since v0.4.19, and the code reads no new `NUXT_*` or `process.env` key. Rolling back the image alone is safe.

- `DatabaseProvider` has a new method, `getAcceptedWorkspaceRole(workspaceId, userId)`. It is implemented for both pairs and reads the existing `workspace_members` table. A custom provider needs it (#532).
- MCP Cloud calls now use the current workspace role of the person behind them: an API key's creator, or an OAuth grant's user. A key whose creator has left the workspace can no longer write; replace it with a key made by a current member (#532).
- MCP Cloud no longer sweeps every pending `cr/*` branch after a write; it lands only the branch that call wrote. On an auto-merge project, a branch an earlier call left pending stays until it is merged from the branch panel (#532).
- On plans without `workflow.review`, chat saves now auto-publish only for workspace owners and admins. Other members' chat saves, including a form submission approved from chat, stay drafts (#531).

### 🚀 Features

- `@contentrain/mcp` 3.11.24 → 3.12.0 (#532).
  - `contentrain_content_status` publishes, unpublishes and archives entries from MCP Cloud and the remote endpoint. The remote surface is now 17 tools on a media-enabled project, 12 otherwise.
  - `contentrain_content_list` shows each entry's status under `meta`.
  - `contentrain_bulk` no longer offers `update_status`. These surfaces did not offer `bulk` before, and still don't.

### 🩹 Fixes

Role alignment: every surface now follows the role rules of the Studio UI.

- Chat: setting an entry status follows the status route's rule. Publishing is for workspace owners and admins. Other statuses need content edit rights. A model restriction applies either way. This covers `update_status` and a save that publishes. The status route and chat share one helper (#531).
- MCP Cloud and the remote endpoint: each write tool call is checked against that person's role, with the same rules as the Studio UI. A refused call returns a tool error and uses no quota (#532).
- MCP Cloud and the remote endpoint: only the branch a call wrote is landed, through the project's approval policy. The tool result says whether it merged or is held for review (#532).
- Moving a published entry to any other status now counts as a visibility change, so a review policy holds it the same way it holds publishing and archiving (#532).

### 📖 Documentation

- `docs/REMOTE_MCP_SUBMISSION.md`: the pins move to MCP 3.11.24 (#529). `contentrain_content_status`, the 17/12 tool counts and the publish step of test case 4 are added (#530).
- `CLAUDE.md` and `AGENTS.md`: the MCP Cloud notes match the new landing rules (#532).

## v0.4.19

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.18...v0.4.19)

### ⚠️ Upgrade notes

**No migrations, no new environment variables.**
`supabase/` and `postgres/` are unchanged since v0.4.18, and the code reads no new `NUXT_*` or `process.env` key. Rolling back the image alone is safe.

### 📖 Documentation

- `docs/REMOTE_MCP_SUBMISSION.md`: after a write, the reviewer lists the entries again, because the save can report `pending-review` before the auto-merge lands (#527).

### 🏡 Chore

- `@contentrain/mcp` 3.11.23 → 3.11.24.
  - On MCP Cloud and the remote endpoint, `contentrain_content_save` and `contentrain_validate` no longer point to `contentrain_bulk`, which these surfaces do not offer. The publish-state drift notice now says to set the status back to published.

## v0.4.18

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.17...v0.4.18)

### ⚠️ Upgrade notes

**No migrations, no new environment variables.**
`supabase/` and `postgres/` are unchanged since v0.4.17, and the code reads no new `NUXT_*` or `process.env` key. Rolling back the image alone is safe.

### 🩹 Fixes

- MCP Cloud and the remote MCP endpoint answered every streamed request (`initialize`, `tools/list`, reads) with a 502. The proxy now uses the same `undici` for the request and its connection settings. A failed proxy request is now logged with its error class and code (#525).

## v0.4.17

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.16...v0.4.17)

### ⚠️ Upgrade notes

**No migrations, no new environment variables.**
`supabase/` and `postgres/` are unchanged since v0.4.16, and the code reads no new `NUXT_*` or `process.env` key. Rolling back the image alone is safe.

### 🩹 Fixes

- MCP Cloud and remote MCP errors name no plan and promote no upgrade: the monthly limit, a full media store and a plan without the remote endpoint point to the workspace settings instead (#516).

### 📖 Documentation

- `docs/REMOTE_MCP_SUBMISSION.md`: directory submission answers (#516), the review account and test cases against the astro blog starter (#518), and the 3.11.23 annotations.

### 🏡 Chore

- `@contentrain/mcp` 3.11.20 → 3.11.23, `@contentrain/types` 1.79.0 → 1.79.2 and `@contentrain/query` 7.6.54 → 7.6.63.
  - On MCP Cloud and the remote endpoint, `contentrain_model_save` and `contentrain_content_save` are annotated `destructiveHint: true`, and `contentrain_content_save` is annotated `idempotentHint: false`. Clients that gate destructive tools ask before running them.
  - `initialize` now sends a title, a website and icons.
  - `url` fields accept `tel:` and `mailto:` links and `#fragment` anchors.
- CI and the `db:*` scripts pin the Supabase CLI to 2.122.0 (#517).

## v0.4.16

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.15...v0.4.16)

The v0.4.15 image never built (ECR Public "Data limit exceeded"), so v0.4.16 is the first release that ships its changes below.

### ⚠️ Upgrade notes

**No migrations, no new environment variables.** Rolling back the image alone is safe.

### 🏡 Chore

- The Docker base image comes from `mirror.gcr.io` with the same pinned digest.

## v0.4.15

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.14...v0.4.15)

### ⚠️ Upgrade notes

**No migrations, no new environment variables.**
`supabase/` and `postgres/` are unchanged since v0.4.14, and the code reads no new `NUXT_*` or `process.env` key. Rolling back the image alone is safe.

### 🚀 Enhancements

- Sign-in and About show a footer row linking contentrain.io, the docs, the AI packages and Migrate (#512).

### 🩹 Fixes

- `/sitemap.xml` answers a real 404 instead of the app shell with a 200 (#512).

### 📖 Documentation

- The README links the MCP Cloud guide next to `docs/REMOTE_MCP.md` (#512).

### 🏡 Chore

- The release workflow pulls BuildKit from Docker Hub with the same pinned digest (#513).

## v0.4.14

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.13...v0.4.14)

### ⚠️ Upgrade notes

**No migrations, no new environment variables.**
`supabase/` and `postgres/` are unchanged since v0.4.13, and the code reads no new `NUXT_*` or `process.env` key. Rolling back the image alone is safe.

### 🩹 Fixes

- CDN: a model without a display name is labelled by its id in the build index and progress, and revoking a CDN key asks for an inline confirmation first (#507).
- Dates in the UI follow the UI locale, and the chat keeps a model pick only when the workspace plan allows it, otherwise it falls back to the default model (#508).

### 📖 Documentation

- `CLAUDE.md` lists the real provider interfaces (#509); `AGENTS.md` is synced with it (#510).

## v0.4.13

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.12...v0.4.13)

### ⚠️ Upgrade notes

**1. No migrations, no new environment variables.**
`supabase/` and `postgres/` are unchanged since v0.4.12, and the code reads no new `NUXT_*` or `process.env` key. Rolling back the image alone is safe.

**2. Illustrations are now WebP with a `-dark` twin.**
`public/illustrations/*.svg` and the old PNGs are gone. `EmptyState` renders `<name>.webp` in light mode and `<name>-dark.webp` in dark mode, so a custom illustration passed to it needs both files. The sign-in panel reads `auth-marketing.illustration`, now `/illustrations/auth-promo.webp`.

### 🎨 UI

- Sign-in and empty-state illustrations redrawn in the pencil-blueprint style, with real dark variants: sign-in, empty projects, connect GitHub, initialise project, start a conversation, and the credits-limit badge (#504, #505).

### 🏡 Chore

- `tailwindcss` and `@tailwindcss/vite` bumped to 4.3.3 together (#503).

## v0.4.12

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.11...v0.4.12)

### ⚠️ Upgrade notes

**1. Migrations 053 and 054, both additive.**
The Railway pre-deploy command (`node scripts/migrate-postgres.mjs`) runs them; on the Supabase pair, the Supabase CLI. The previous image never reads or writes these columns or the function, so rolling back the image alone is safe. Staging applied both (053 on 2026-10-24 13:59Z, 054 on 2026-10-24 16:43Z), and every column, the index and the function below exist there.
- `053_migrate_grant_media_state.sql` adds the following to `migrate_grants`:
  - `media_state`, `media_detail`, `media_at`, `media_next_at` and `media_alerted_at` (all nullable);
  - `media_attempts` (`integer NOT NULL DEFAULT 0`);
  - a CHECK that existing rows already satisfy, because both columns are null on them;
  - the partial index `idx_migrate_grants_media_work`.
- `054_migration_setup.sql` adds:
  - `projects.migration_setup` (jsonb) and `projects.live_site_url` (text);
  - `migration_media_jobs.apply_approver` (jsonb), all nullable and `IF NOT EXISTS`;
  - the function `merge_project_migration_setup(uuid, jsonb)`, executable by `service_role` only.

**2. No new environment variables or flags.**
`nuxt.config.ts` is unchanged since v0.4.11, so the code reads no new `NUXT_*` key, and it reads no new `process.env` key. The media-move alarm (#487) goes to the server log and Sentry, which are already configured. The live-site check (#489) fetches through the existing guarded `fetchFromOrigin`.

**3. Review projects: three more writes wait for approval.**
- Glossary edits from the Vocabulary panel are now held like every other content edit, at `low_risk_content` (#499). Each term save opens its own `cr/content/vocabulary/*` branch, and until a reviewer merges it the term does not show in the panel, the brain or delivery.
- Deleting or renaming a dictionary key (#497) is held as `bulk_content`.
- On a migrated site, the owner's or admin's click is the approval: Connect for the site binding (#482) and Move to Studio Media for the media apply (#488). The review history records who approved and why. `workflow: review` stays on.

**4. Viewers and reviewers no longer see write controls (#498).**
Edit, add and delete controls follow the caller's role, which `brain/sync` now returns as `access`. Server checks are unchanged and stay authoritative.

**5. Dependencies.** `@contentrain/mcp` 3.11.2 → 3.11.20, `@contentrain/types` 1.64.0 → 1.79.0 and `@contentrain/query` 7.6.45 → 7.6.54 (#481, #485, #487, #500, #501).
- MCP 3.11.20 keeps `context.json`'s project intelligence across writes.
- Studio's own post-merge regeneration does the same (#501). Before this, every Studio merge wiped `project`, `content`, `normalize` and `conventions`.

### 🚀 Enhancements

- **migration:** a setup wizard for migrated sites (forms, comments, images, live check) replaces the handoff and media cards (#489, #490)
- **migrate:** a bundle site's media is tracked per grant, retried with backoff, resumed after a storage pause, and reported to Migrate in the status answer (#487)
- **migration-media:** on a review project, the owner's Move click is the approval (#488)
- **content:** dictionary keys can be edited in place, added, deleted and renamed (#496, #497)
- **migrate:** `account-state` answers a signed request that names no GitHub account, so Migrate can show the Studio line's list price before sign-in (#500)

### 🩹 Fixes

- **context:** a merge keeps the project intelligence in `context.json` (#501)
- **vocabulary:** glossary edits are held for review on review projects; the branch review shows each term's text per locale (#499)
- **content:** write controls show only to roles that may write (#498)
- **content:** deleting an i18n dictionary key no longer fails when a locale lacks it (#495)
- **review:** Pending changes refreshes after a held save; plus toast placement, merge feedback, meta source and delete confirmation fixes (#494)
- **migration:** refused large files get an actionable next step (#491)
- **migrate:** a bundle site's media import starts once per project, not on every sweep pass (#484)
- **migration:** the media switch says when it is done, and the card shows the site's real handoff state (#483)
- **migrate:** bundle sites bind on review projects, and waiting bindings are re-checked (#482)
- **deps:** MCP 3.11.12 sends remote instructions built from the session's registered tools (#481)

### 🏡 Chore

- **deps:** `@contentrain/types` 1.76.0; status capabilities and handoff choice read from the contract (#485)
- **license:** `LICENSE` is the verbatim AGPL-3.0 text and the project header moved to `NOTICE`; the terms are unchanged (#492)
- **ci:** the postgres service image is pulled from mirror.gcr.io (#486)

### 📖 Documentation

- README: ecosystem story, an honest plan list (roadmap items marked as roadmap), repo cover (#493)

## v0.4.11

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.10...v0.4.11)

### ⚠️ Upgrade notes

**1. Migration 052, additive.**
`052_migration_media_job_grant.sql` adds `migration_media_jobs.migrate_grant_id` (nullable uuid, FK `migrate_grants(id)`, `ON DELETE SET NULL`). The Railway pre-deploy command (`node scripts/migrate-postgres.mjs`) runs it; on the Supabase pair, the Supabase CLI. The previous image never reads or writes the column, so rolling back the image alone is safe. Staging applied it on 68f7081d.

**2. Polar webhook: events that are not Studio's get 2xx with no write.**
The Polar organization is shared with Migrate. An event is Studio's when its `metadata.workspace_id` is a Studio workspace uuid, else when its product is one Studio sells (the plan products and the companions), else when its subscription id is one Studio already holds in `payment_accounts`. Anything else, such as a Migrate order, is answered `{ received: true }` with no database write instead of failing with 500. The two live subscriptions on legacy products (Starter product 7a806912, Pro product f8167576) stay Studio's through their uuid `metadata.workspace_id`.

**3. Yearly plans: overage billed monthly through the companion usage subscription. Nothing to run for this deploy.**
The founder's rule is that overage is billed monthly whatever the plan's billing frequency. `pnpm polar:sync` now adds the metered prices a companion usage product lacks (on production today: `cdn_origin_gb` and `media_storage_gb_months`) the same way it does for the monthly products, keeping every active price by id; the dry run prints `+N metered price(s)`.
- **This deploy: none.** Production keeps `NUXT_POLAR_COMPANION_USAGE` off, and with it off nothing in this release reads the companion prices or changes the yearly lock.
- **Before turning companions on** (a separate owner step), run the sync first, because Polar never moves a subscription to new prices and a companion opened earlier would keep its old ones:
  1. `npx tsx --env-file=.env.prod scripts/polar-sync.ts` (dry run: `+2 metered price(s)` on each companion, nothing else)
  2. `npx tsx --env-file=.env.prod scripts/polar-sync.ts --apply --server=production`
  3. set `NUXT_POLAR_COMPANION_USAGE=true`.
- With companions on, the reconciler opens one for every active yearly or bundle subscription that has none (a $0 monthly subscription in the customer's Polar portal); nothing is billed unless the workspace turns overage on. A Starter or Pro yearly plan whose companion is not open yet (and was not skipped for its product) shows "billed monthly — being set up" (lock reason `yearly_pending`) instead of "not available on yearly plans"; with the flag off, the old text stays.

**4. Bundle media auto-import: no new flag or variable.**
It runs where the media import already runs on production (R2 `NUXT_CDN_R2_*` with the ee media stack, and the plan's `media.upload`, Starter and up) and starts only from a Migrate bundle grant's site binding. A workspace without a bundle grant sees no change, and a media import its owner starts by hand is still applied only by the owner, after a dry run.

### 🚀 Enhancements

- **migration:** a Migrate bundle grant's site binding starts the project's media import with the grant's signed origin, and the finished import is applied through the same write path (#479)
- **billing:** `polar:sync` adds the missing metered prices to the companion usage products; a yearly plan's lock says "being set up" while companions are on (#469)
- **seo:** a large link-preview card for Studio links (#476)

### 🩹 Fixes

- **billing:** a Polar event is Studio's by workspace uuid, then product, then stored subscription; anything else gets 2xx with no write (#478)
- **media:** an SVG logo keeps its embedded raster picture on `<image>`, decided by the decoded bytes (#470)

### 📖 Documentation

- **mcp:** the remote MCP submission runbook re-verified at Studio 0.4.10 / MCP 3.11.2 (#477)

## v0.4.10

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.9...v0.4.10)

### ⚠️ Upgrade notes

**1. No migrations.** The image swaps alone; rolling it back alone is safe.

**2. CDN and storage meters bill past the plan only for a day overage covered.**
With `NUXT_CDN_ORIGIN_METER` / `NUXT_CDN_STORAGE_METER` on, a day is billed in full only when the workspace's overage toggle was on, and sellable (not trialing, the meter priced on the subscription, not a yearly plan), from the start of that day. Any other day reports only what still fits under the plan for the period, which the included units absorb: the CDN grace up to 120% without overage stays Studio's, and the two-day CDN lookback never bills a day from before the toggle went on. When a toggle went on is kept in the active payment account's `plugin_metadata` (`overage_on_since_cdn_bandwidth`, `overage_on_since_media_storage`); a toggle already on before this version counts from the meter's first run that sees it (no earlier day is billed past the plan). Both flags still default to `false`; turning them on stays a separate owner step (flags, then `pnpm polar:sync` dry run and `--apply --server=production`), together with the pricing page and docs copy.

**3. Emails: one layout, Reply-To only when configured.**
Every Studio email renders through one layout with a plain-text part and loads its logo from `<NUXT_PUBLIC_SITE_URL>/email/logo.png`, so the public URL must be an absolute https address (boot warns otherwise). New optional variables: `NUXT_EMAIL_REPLY_TO` (unset = no Reply-To header and no "reply to this email" line) and `NUXT_EMAIL_LINKS_WEBSITE_URL`, `_GITHUB_URL`, `_LINKEDIN_URL`, `_X_URL`, `_PRIVACY_URL` (footer links; the defaults point at contentrain.io, an empty social link is left out). Contentrain's own deployment sets `NUXT_EMAIL_REPLY_TO` to keep replies reaching support. On the Supabase pair, deploy the regenerated `supabase/templates/` (`pnpm email:supabase`).

### 🚀 Enhancements

- **email:** one shared layout for every Studio email, with a plain-text part and a hosted logo; copy stays structured in the content layer (#463)
- **email:** LinkedIn and X in the footer link row (#466)

### 🩹 Fixes

- **billing:** CDN and storage meters bill past the plan only while overage covers the day; a webhook suspend or lift resets when a toggle went on (#467)
- **email:** no default Reply-To; emails invite a reply only when `NUXT_EMAIL_REPLY_TO` is set (#465)

### 🏡 Chore

- **test:** the v2-move period key follows today's clock, not a fixed date (#464)

## v0.4.9

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.8...v0.4.9)

### ⚠️ Upgrade notes

**1. Migrations 049–051 run before the new image serves.**
managed+postgres: the Railway pre-deploy runs them (expect "3 applied", then `pnpm db:verify:pg`); plain PostgreSQL: `pnpm db:migrate:pg`; Supabase pair: `supabase db push`. All three are additive: 049 and 050 add nullable or defaulted columns and one partial index to `migrate_grants` (a small table) for the bundle's site binding, 051 changes the default of `conversation_api_keys.ai_model` to `claude-sonnet-5-5`. The old image keeps working against them, so rolling back the image alone is safe.

**2. Chat models are Opus 5.5, Sonnet 5.5 and Haiku 5.5; the older ids are retired.**
A conversation key or saved choice that names a retired id (`claude-sonnet-5`, `claude-sonnet-4-*`, `claude-opus-4-*`, `claude-haiku-4-5*`) resolves to its 5.5 successor. Credit weights and the 1-credit floor per turn are unchanged.

**3. CDN bandwidth and media storage overage ship OFF.**
They are billable only while `NUXT_CDN_ORIGIN_METER` / `NUXT_CDN_STORAGE_METER` are on (both default `false`) and the subscription has the metered price. With the flags off both stay hard limits, as in v0.4.8. Turning them on is a separate owner step: set the flags, then `pnpm polar:sync` (dry run, then `--apply --server=production`).

**4. The "Migrate with Studio" bundle sells Studio year 1 at the yearly list price ($90 Starter / $490 Pro, not $72 / $392).**
Founder rule: Studio is never discounted beyond the yearly plan; the bundle's saving moves to the Migrate fee (Migrate PR-4), and a Studio refund within 14 days of delivery is reduced by that Migrate credit. The S2S shape is unchanged (`year1_cents` now carries the list price, `renewal_cents` the same, `monthly_list_cents` monthly × 12). Deploy this together with Migrate's PR-4, and keep Migrate's bundle checkout off until both are in production and the founder has seen the price table (before PR-4 there is no Migrate credit, after PR-4 alone year 1 would be discounted twice): Studio alone raises the cart by the old discount, and an order quoted before the deploy and paid after it answers `migrate.quote_changed` until it re-quotes. The two Polar **bundle** products still carry the old fixed price ($72 / $392); the checkout overrides the amount per order, so no customer is charged it, but `pnpm polar:sync` reports the drift and exits 1 until it is fixed. Owner steps, production: (1) in the Polar dashboard, archive the fixed price on "Migrate with Studio Starter" and on "Migrate with Studio Pro" (the yearly products are already at list); (2) `npx tsx --env-file=.env.prod scripts/polar-sync.ts` (dry run) should now print `+ price $90.00/year would be added` / `+ price $490.00/year would be added`; (3) the same command with `--apply --server=production` adds them; (4) a second dry run prints both products `in sync`.

### 🚀 Enhancements

- **ai:** chat models move to Opus 5.5, Sonnet 5.5 (default) and Haiku 5.5; Haiku 5.5's long-prompt card is priced per request (#460)
- **billing:** CDN origin transfer and media storage overage, billed per GB and GB-month behind meter flags, with a 10× ceiling (#449)
- **migrate:** a bundle's delivered site is bound to its Studio project (`studio.json`), retried, and alarmed when it stays unbound (#452, #453, #454)
- **migrate:** the bundle's Studio line is the yearly list price; `polar-sync` adds the fixed price back to a bundle/yearly product whose price was archived (#447)

### 🩹 Fixes

- **billing, members:** reviewer/viewer roles are gated on the server; the plan catalogue lists only what is sold (#445)

### 🏡 Chore

- **deps:** `@contentrain/mcp` 3.11.2, `@contentrain/query` 7.6.45, `@contentrain/types` 1.64.0, vue 3.5, vue-router 5.4, testing and linting groups (#461)
- **build, ci:** the Studio image, BuildKit and the CI postgres service come from the ECR Public mirrors, pinned by digest (#450, #451)
- **license:** AGPL-3.0-only in the license header and package.json (#444); roadmap at v0.4.8 (#448); unit tests get a 30 s timeout (#446)

## v0.4.8

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.7...v0.4.8)

### ⚠️ Upgrade notes

**1. Migrations 040–048 run before the new image serves: ten files on a managed database, nine on Supabase.**
managed+postgres: the Railway pre-deploy runs them (expect "10 applied" in its log, then `pnpm db:verify:pg`; `postgres/migrations/043_managed_auth_identities.sql` is the tenth, it only exists for the managed runner); plain PostgreSQL: `pnpm db:migrate:pg`; Supabase pair: `supabase db push` (nine). Every migration is additive or replaces a function; none rewrites a large table. 044 and 045 add columns to `migrate_grants` (a small table) and check constraints on it. 046 replaces two quota functions and 047 replaces `handle_new_user()` and rewrites only workspace slugs that fail `^[a-z0-9][a-z0-9-]{0,62}$` (a repaired workspace changes its `/w/<slug>` address). 048 swaps one foreign key on `mcp_cloud_keys` (a small table) from NO ACTION to ON DELETE SET NULL. The old image keeps working against all of them, so rolling back the image alone is safe, except that a "Migrate with Studio" grant written after 044 has no repository yet, which the old image does not know.

**2. The "Migrate with Studio" bundle needs four Polar products and one origin list.**
New environment variables (names only): `NUXT_POLAR_STARTER_BUNDLE_PRODUCT_ID`, `NUXT_POLAR_PRO_BUNDLE_PRODUCT_ID`, `NUXT_POLAR_STARTER_YEARLY_PRODUCT_ID`, `NUXT_POLAR_PRO_YEARLY_PRODUCT_ID`, `NUXT_MIGRATE_ORIGINS` (production: `https://migrate.contentrain.io`), and `NUXT_MIGRATE_INSTALL_STATE_KEY` (HS256 secret, at least 32 characters). Empty bundle product ids switch the bundle off: provision answers 502 and nothing else changes. `pnpm polar:sync` creates the products (dry run unless `--apply`); run it against production only with the owner's say-so. Point a log alert at `[migrate-bundle] ALARM` and `[companion] ALARM`.

**3. The companion usage subscription ships OFF.**
`NUXT_POLAR_COMPANION_USAGE` and `NUXT_POLAR_STARTER_COMPANION_PRODUCT_ID` / `NUXT_POLAR_PRO_COMPANION_PRODUCT_ID` stay unset in production. With the flag off no companion is created, nothing is written for it and the reconciler lists no accounts. Whether Polar bills its overage at cycle end, and to which card, is still open (see below).

**4. Keys with only `media:read` no longer receive `_media_manifest.json`.**
The delivery route now enforces key scopes: the manifest needs the `delivery` scope, while media files stay readable with `delivery` or `media:read`. Give a media-only key the `delivery` scope if it needs the manifest; keys with the default scope are unaffected.

**Migration 046: form and comment quotas take a billing window.**
`046_usage_window_quotas.sql` drops and recreates `create_form_submission_if_allowed` and `create_comment_if_allowed` with two defaulted window parameters (`p_window_start`, `p_window_end`). Run the migration before the new image: the new code always passes the window. The old image still works against the new functions because the parameters default to the calendar month, so rolling back the image alone is safe. Both runners (Supabase and `scripts/migrate-postgres.mjs`) apply it as a normal migration.

**Behaviour change: forms, comments and CDN count over the billing period.**
For subscribed workspaces these three meters now reset with the billing period, like the other quotas, and a yearly plan slices into monthly windows. In the transition month the usage-alert keys change from `YYYY-MM` to the slice start, so one extra usage alert may go out for these meters.

**Fix: yearly overage lock copy.**
A workspace on a yearly plan that tries to enable overage now sees that yearly plans do not bill overage, instead of the trial/not-in-subscription message.

**Migration 047: workspace slugs repaired.**
`047_workspace_slug_repair.sql` replaces `handle_new_user()` (it lowercased after replacing characters, so a GitHub name like `ABB65` gave the slug `---65-1a2b3c4d`) and rewrites only the workspace slugs that fail `^[a-z0-9][a-z0-9-]{0,62}$`; valid slugs are untouched and a repeat run changes nothing. Migrate's provision refused such an account with a 502. A repaired workspace changes its `/w/<slug>` address; nothing else stores a slug (grants, billing, CDN, MCP and CLI use ids). The migration runs in the pre-deploy step; the old image keeps working against it.

**Fix: deleting an account no longer fails on keys it created in a transferred workspace (migration 048).**
`mcp_cloud_keys.created_by` pointed at `profiles(id)` with NO ACTION, so after a workspace changed owner the former owner's account could not be erased: `DELETE /api/profile` answered 500. `048_mcp_cloud_keys_creator_delete_safe.sql` makes it `ON DELETE SET NULL` (the key belongs to the workspace; its creator then reads as a deleted user, like approvals and uploads already do). Run it in the pre-deploy step; the old image keeps working against it. The delete route also refuses what the screen already blocked: `409 ownership_transfer_required` while an owned workspace still has other members, and `409 active_subscription` while one has an active, trialing or past-due subscription that is not already set to end (cancel it first).

**Enhancement: the Migrate account state carries `monthly_list_cents`.** The sized plan's monthly price × 12 (Starter $9 → 10800), next to `renewal_cents`, so the Migrate offer can show the yearly saving without holding a price of its own.

**Fix: provision logs why its own answer failed validation.** A refused answer now logs the order, the slug and the validator's errors before the 502.

**Policy change: emptying a field makes a content write `bulk_content`.**
A field counts as emptied when it had a value before the change and is empty after it (`''`, `null`, `[]`, `{}` or removed), and that includes sub-fields of objects and fields inside lists of objects. It is read from the branch's before/after, so the save and the Merge button give the same answer. Under the default policy nothing changes: `bulk_content` asks for the same single review. A policy that sets `low_risk_content` to `auto` now holds these writes, and the panel Merge holds them too. A blank optional sub-field that was already empty no longer lifts a save.

**Policy change: removing list items makes a content write `bulk_content`.**
This applies to lists at any depth, nested ones included. Items are matched by `id`/`key`/`slug`/`ref` when every item carries one. A list that can't be matched that way (plain values, or every item rewritten) counts only the drop in item count. Adding items or reordering them never counts. The count comes from the branch's before/after, so a save and its merge give the same answer. Under the default policy the approval count is unchanged. A policy that sets `low_risk_content` to `auto` now holds these writes, at save and at merge.

**New: `pnpm media:strip-metadata` cleans media stored before #384 and #393 (run on request, not on deploy).**
WebP masters uploaded before the EXIF fix still carry camera/GPS data, and SVGs stored before the sanitising fix still carry scripts and metadata. The script removes the EXIF/XMP chunks of a WebP losslessly (the pixel data is copied byte for byte, nothing is re-encoded; the colour profile stays) and passes stored SVGs through the upload allow-list. Paths, and so every URL, stay the same. It is a dry run unless `--apply` is given: the dry run reads and reports how many assets, how many WebP files carry EXIF and how many a GPS position. An apply run checks each rewritten WebP decodes to identical pixels before replacing it, then corrects the asset's `size_bytes` and the workspace storage counter by the difference; it is idempotent. Both modes print the public URL of every rewritten file, one per line (`--urls-out <file>` to save them). **The CDN edge keeps the old bytes** (`s-maxage=3600, stale-while-revalidate=86400`, and `purgeCache` is a no-op for R2), so purge those URLs by hand after an apply (Cloudflare "purge by URL", 30 per call; `split -l 30`). No migration, no new environment variables; it reads the app's own `NUXT_POSTGRES_URL` and `NUXT_CDN_R2_*`. See `docs/MEDIA_INGEST.md`.

**Migration 040 (comments export).**
managed+postgres: the Railway pre-deploy runs it (expect "1 applied" in its log, then `pnpm db:verify:pg`); plain PostgreSQL: `pnpm db:migrate:pg`; Supabase pair: `supabase db push`. 040 adds the table `migrate_comment_exports`, which holds a Migrate order's comments export on its grant until the project imports it. Nothing existing is changed or dropped, so rolling back the image alone is safe.

**New environment variable: `NUXT_MIGRATE_ORIGINS`.**
These are the Migrate origins Studio may fetch a comments export from, comma-separated (production: `https://migrate.contentrain.io`). It is empty by default, and empty fetches nothing: a claim's comments export is then marked unavailable and the file upload in the comments settings stays the way in. Once set, the export is fetched when the order is claimed. The claim never waits for it (10 s per attempt, one retry), and the export's payload is cleared as soon as it is imported, or when the 30-day window ends if it is never imported. The bearer token that comes with the claim is never stored or logged. `@contentrain/types` moves to 1.32.0.

**Fix: SVG uploads to the media library are sanitised before they are stored.**
Only repo ingest used to sanitise an SVG; a library upload (the media route, the public media API, the MCP media tools, chat attachments, migration media) stored the file as sent, script and event handlers included. The CDN already served media with `nosniff` and a sandbox CSP, so it did not run from the Studio host, but it was stored, and its `<metadata>`/RDF and editor data (author, file paths) were published. The provider now cleans the file with the same element/attribute allow-list repo ingest uses and stores the cleaned form; the upload still succeeds. Removed: script, `on*` handlers, external references, `<metadata>`/RDF, Inkscape/Illustrator data. Kept: `viewBox`, size, `title`/`desc`, `defs`, gradients, `use`, clip paths and masks. **Visible change: `<a>` links inside an SVG are dropped with what they wrap** (they are not in the allow-list). The declared type is not trusted: content that reads as an SVG takes this path whatever it was declared as (a `.png` that is really an SVG is stored as `image/svg+xml`). That detection reads the file's prolog the way an XML parser does — a comment, processing instruction or DOCTYPE with an internal subset before the root, a prefixed root (`<svg:svg>`) — and UTF-16 files are refused (400 `media.svg_unsafe`) rather than stored as sent. An SVG that cannot be made well-formed is refused with 400 `media.svg_unsafe`. The private source download (migration 041) is sent as an attachment with `nosniff` and a sandbox CSP. **SVGs stored before this change are not rewritten**; re-sanitising them is part of the follow-up that cleans existing assets (#391). No migration, no new environment variables.

**New: the uploaded image is kept privately as its source (migration 041).**
The published master is a re-encode (no EXIF/GPS, at most 4096 px), so the file as it arrived used to be lost. A new image upload (not SVG, video or PDF, which are stored as they are) now also stores the uploaded bytes unchanged at `media-source/<assetId>.<ext>`, outside the public `media/` prefix. Project members download it from the media detail (`GET .../media/{assetId}/source`); no CDN, public or keyed, and no public/MCP/conversation response serves it or names it. Because it is not stripped, it can carry camera and location data, and the download says so; **any project member can download it, EXIF/GPS included**. It counts toward the workspace storage quota (`size_bytes` is the total, `source_size_bytes` the source's share), and deleting the asset or a failed upload removes it. Rehost/copy-assets carries `media-source/` along with `media/`. Variant regeneration still works from the published master. **Run migration 041 before the new image is served** (`source_path`, `source_size_bytes`, both nullable; the upload path writes them); rolling the image back leaves the columns unused. **Existing assets have no source**, and nothing can recover one: their download answers 404 and the UI offers none. The API and UI now call `originalPath` the delivery master; the field name is unchanged because content references the path.

**Fix: animated GIF and WebP uploads stay animated.**
Uploads used to be cut down to their first frame without a word. An animated GIF or WebP is now kept whole — every frame, its delays and its loop — as an animated WebP master, and its WebP variants (including `auto`) are animated at their own size. Bounds: at most 300 frames, at most 64 megapixels summed over all frames (frames × width × height), and 30 seconds of processing. Over any of them the upload is rejected with a 400 that says which limit and how far over; it is never saved as a single frame. A variant configured as JPEG, PNG or AVIF (an `og` image, a favicon) is a still by its format: the first frame, at the requested size. **Existing assets are not regenerated** — an animation uploaded before this change stays the single frame it was stored as; upload it again to get the animation. No migration, no new environment variables.

**Fix: uploaded images no longer keep their EXIF/GPS in the public master.**
`optimizeImage()` used to re-attach the input's metadata (`withMetadata`), so camera model, owner and GPS position of an upload could still be read from the published WebP. It now writes no metadata at all: EXIF/GPS, XMP, IPTC and the embedded profile are dropped, the EXIF rotation is applied to the pixels, and the pixels are converted to sRGB. Variants are cut from that master, so they carry nothing either. **Existing assets are not regenerated by this change** — files uploaded before it still carry their metadata until they are re-uploaded. Whether a remediation step for them is needed is tracked separately. No migration, no new environment variables.

### 🚀 Enhancements

- **migrate:** The Studio+Migrate bundle: Migrate sells its fee plus Studio year 1 as one order. Studio provisions the account (`POST /api/migrate/provision`, signed claim v2), opens one Polar checkout at the quoted total, moves the subscription to the yearly list product for renewal, and refuses a quote it does not agree with. An order whose account already has a covering plan joins that workspace and charges nothing. Money guards and the GitHub identity check are in place ([#396](https://github.com/Contentrain/studio/pull/396), [#404](https://github.com/Contentrain/studio/pull/404), [#405](https://github.com/Contentrain/studio/pull/405), [#407](https://github.com/Contentrain/studio/pull/407), [#409](https://github.com/Contentrain/studio/pull/409), [#411](https://github.com/Contentrain/studio/pull/411))
- **migrate:** Refunds: a grant can be revoked (`refund_before_delivery`, `refund_after_delivery`, `delivery_failed`, `ops`), which cancels the subscription it is bound to; revoking an already ended subscription is success ([#406](https://github.com/Contentrain/studio/pull/406), [#408](https://github.com/Contentrain/studio/pull/408))
- **migrate:** Studio setup beside a live move: install URL, grant status and a signed setup callback, with the comments export imported from the claim ([#403](https://github.com/Contentrain/studio/pull/403), [#383](https://github.com/Contentrain/studio/pull/383))
- **comments:** The workspace owner and admins get an email when a comment arrives ([#401](https://github.com/Contentrain/studio/pull/401))
- **billing:** Yearly plans: honest overage-lock copy; forms, comments and CDN count over the billing window ([#413](https://github.com/Contentrain/studio/pull/413))
- **billing:** Companion monthly usage subscription for yearly plans, behind `NUXT_POLAR_COMPANION_USAGE` (off) ([#415](https://github.com/Contentrain/studio/pull/415))
- **content:** Relation and relations fields in the edit form are a searchable select: type to filter (case- and diacritic-insensitive, matches the label, the id and the model name), polymorphic relations are grouped by model, only the first 100 matches are drawn with a note to keep typing, and chips, reordering and the manual id fallback are unchanged ([#417](https://github.com/Contentrain/studio/pull/417)). A field that already has a value opens to the whole list, not only its own entry ([#419](https://github.com/Contentrain/studio/pull/419))
- **migrate:** The account state carries `monthly_list_cents`, the sized plan's monthly price × 12, so the Migrate offer can show the yearly saving; the price stays in Studio ([#418](https://github.com/Contentrain/studio/pull/418))
- **migrate:** One click connects a bundle or covered order's delivered repository as a project from the claim page, with a next step for every missing thing (`plan_locked`, `no_installation`, `repo_not_accessible`, `migration_not_merged`); a repository that is already a project is the answer, not an error ([#422](https://github.com/Contentrain/studio/pull/422)). A repository in another GitHub account says so with both accounts named, and a renamed or moved repository still connects through GitHub's redirect ([#429](https://github.com/Contentrain/studio/pull/429))
- **billing:** Checkout can send the customer back to the Migrate claim: `POST /api/billing/checkout` takes `returnTo`, which is kept only as an internal path under `/migrate/claim` and dropped otherwise (absolute URLs, `//host`, backslashes, `..`, other pages) ([#423](https://github.com/Contentrain/studio/pull/423))
- **settings:** Project-scoped keys move into the project: an API keys tab holds the MCP keys and the Conversation API keys; the workspace tabs become Overview, Members, Billing, GitHub, Connected apps and AI; the MCP Cloud tab is gone and the old `?tab=ai-keys` / `?tab=mcp-cloud` links redirect. An ee-backed feature is hidden in Community and otherwise shows an upgrade prompt that names the plans from the plan matrix ([#430](https://github.com/Contentrain/studio/pull/430), [#431](https://github.com/Contentrain/studio/pull/431), [#432](https://github.com/Contentrain/studio/pull/432))
- **connected-apps:** A copyable OpenAI Codex `config.toml` block (OAuth sign-in, no key in the file) ([#427](https://github.com/Contentrain/studio/pull/427))
- `@contentrain/mcp` 3.9.32, `@contentrain/query` 7.6.38, `@contentrain/types` 1.59.0 (typed Migrate grant-status fields, `renewal_cents` and `monthly_list_cents` from the contract) ([#424](https://github.com/Contentrain/studio/pull/424), [#426](https://github.com/Contentrain/studio/pull/426), [#433](https://github.com/Contentrain/studio/pull/433), [#434](https://github.com/Contentrain/studio/pull/434))
- **media:** Uploaded images are kept as a private source; animated GIF/WebP stay animated; stored EXIF/XMP and unsanitised SVG can be swept (`pnpm media:strip-metadata`) ([#387](https://github.com/Contentrain/studio/pull/387), [#385](https://github.com/Contentrain/studio/pull/385), [#394](https://github.com/Contentrain/studio/pull/394))
- `@contentrain/types` 1.49.0; the Migrate golden handoff comes from the package ([#410](https://github.com/Contentrain/studio/pull/410), [#399](https://github.com/Contentrain/studio/pull/399))

### 🔒 Security

- **cdn:** The delivery route enforces each key's scopes. Keys with the default scope are unaffected.
- **activity:** The project activity feed follows project access; workspace owners and admins keep the full view.

### 🩹 Fixes

- **migrate:** Workspace slugs repaired and provision logs why its own answer failed ([#414](https://github.com/Contentrain/studio/pull/414)); a past-due subscription gets its own provision code ([#412](https://github.com/Contentrain/studio/pull/412)); signed server-to-server routes pass the session middleware ([#402](https://github.com/Contentrain/studio/pull/402)); a held comments export lasts the grant window ([#388](https://github.com/Contentrain/studio/pull/388))
- **review:** An approved merge is pinned to the commit that was approved; the merge fails closed on an unreadable tip; removed list items and emptied fields count as `bulk_content` ([#375](https://github.com/Contentrain/studio/pull/375), [#389](https://github.com/Contentrain/studio/pull/389), [#378](https://github.com/Contentrain/studio/pull/378), [#379](https://github.com/Contentrain/studio/pull/379), [#377](https://github.com/Contentrain/studio/pull/377))
- **projects:** The connect is held while a Migrate delivery branch is unmerged ([#398](https://github.com/Contentrain/studio/pull/398))
- **media:** SVG uploads are sanitised and detected the way a parser reads them; uploaded images keep no EXIF/GPS in the public master; the sweep names the file to repair ([#393](https://github.com/Contentrain/studio/pull/393), [#395](https://github.com/Contentrain/studio/pull/395), [#384](https://github.com/Contentrain/studio/pull/384), [#397](https://github.com/Contentrain/studio/pull/397))
- **migrate:** A bundle order's claim link opens its site instead of a 409, and every claim error shows Open Studio and a support link with text by its code ([#421](https://github.com/Contentrain/studio/pull/421))
- **content:** A relation field shows its entry when the entries load late ([#420](https://github.com/Contentrain/studio/pull/420))
- **profile:** Account delete refuses what the screen blocks, and a billing subscription ([#425](https://github.com/Contentrain/studio/pull/425), [#428](https://github.com/Contentrain/studio/pull/428))
- **comments:** Only http(s) author URLs are stored and served, through one shared helper; a stored `javascript:` URL is no longer returned ([#435](https://github.com/Contentrain/studio/pull/435))
- **settings:** Wrong revoke and delete toasts, the AI panel ignoring workspace changes, members' false 403s and empty states on owner/admin routes, a Claude Code server-name collision between the OAuth and key snippets, and `window.confirm` replaced by an inline confirm ([#430](https://github.com/Contentrain/studio/pull/430))
- Dark-mode 950 shades, badge contrast and schedule wording ([#374](https://github.com/Contentrain/studio/pull/374))

### ❤️ Contributors

- AHMET BAYHAN BAYRAMOGLU ([@ABB65](https://github.com/ABB65))

## v0.4.7

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.6...v0.4.7)

### ⚠️ Upgrade notes

**1. No migrations and no new environment variables.**
Rolling back the image alone is safe.

**2. A chat merge now needs the branch's approval.**
On a review project the chat agent's `merge_branch` goes through the same approval check as the review panel's Merge: a branch without its approvals stays open, the owner included, and the agent points the user to the review panel. An approved chat merge writes the same merge receipt the panel writes. Auto-merge projects are unchanged.

**3. Migration media waits for CDN delivery.**
The media switch is refused while the project's CDN delivery would not serve the rewritten addresses (CDN off, public media off, or a plan without `cdn.delivery`); the media card says which and links to the fix.

### 🩹 Fixes

- **review:** The chat agent's merge answers to the branch approval; schedule-only branches show `publish_at`/`expire_at` rows and can be approved ([#373](https://github.com/Contentrain/studio/pull/373))
- **migration:** Hold the media switch while CDN delivery would not serve it; preflight reads the signed origin with `repo_full_name` ([#370](https://github.com/Contentrain/studio/pull/370))
- Stale Approve after a merge, raw scope keys, scheduled/expired entry status, nested field names, workspace-switch hang, CDN panel copy ([#371](https://github.com/Contentrain/studio/pull/371))

### 🚀 Enhancements

- **models:** `title_field` names a nested field by its dotted path; `@contentrain/types` 1.30.0, `@contentrain/mcp` 3.9.0 ([#372](https://github.com/Contentrain/studio/pull/372))

### ❤️ Contributors

- AHMET BAYHAN BAYRAMOGLU ([@ABB65](https://github.com/ABB65))

## v0.4.6

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.5...v0.4.6)

### ⚠️ Upgrade notes

**1. One migration runs before the new image serves: 039.**
managed+postgres: the Railway pre-deploy runs it (expect "1 applied" in its log, then `pnpm db:verify:pg`); plain PostgreSQL: `pnpm db:migrate:pg`; Supabase pair: `supabase db push`. 039 adds `migrate_grants.origin text`, the old-site origin Migrate signs into the claim token. Nothing is dropped, so rolling back the image alone is safe. No new environment variables.

**2. Old-site files are fetched only from the origin Migrate signed.**
A media job no longer takes its fetch origin from the repository's `media.json`; it uses the `origin` in the signed claim, and the manifest can only confirm it. A grant without a signed origin (an order claimed before Migrate signed one, or an origin Migrate could not vouch for) queues no old-site file: the preflight and the job count them as `onOrigin.unverified`, and the media card says so. Files already in the repository import as before.

**3. Migrate turns its `STUDIO_MEDIA_IMPORT` switch on once this release is live in production.**
That is a Migrate change, not a Studio one.

### 🚀 Enhancements

- **migration:** Fetch old-site media only from the origin Migrate signed ([#368](https://github.com/Contentrain/studio/pull/368))

### ❤️ Contributors

- AHMET BAYHAN BAYRAMOGLU ([@ABB65](https://github.com/ABB65))

## v0.4.5

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.4...v0.4.5)

### ⚠️ Upgrade notes

**1. Three migrations run before the new image serves: 036, 037, 038.**
managed+postgres: the Railway pre-deploy runs them (expect "3 applied" in its log, then `pnpm db:verify:pg`); plain PostgreSQL: `pnpm db:migrate:pg`; Supabase pair: `supabase db push`. 036 widens `media_assets.source` with `'repo'` (an asset read from the project's own repository); 037 adds `migration_media_jobs` and `migration_media_items` (service-role only, RLS on, no policies) with the claim/settle/finish functions; 038 adds `migration_media_jobs.origin` and the origin-fetch columns on items, and replaces 037's settle function. Nothing existing is dropped, so rolling back the image alone is safe (an open media job then waits until the image comes back).

**2. Moving a migration's media into Studio needs the media stack.**
No new environment variables. The import runs in the web process (`server/plugins/migration-media-worker.ts`, a 10 s tick with a lease), so there is no extra service. It needs R2 (`NUXT_CDN_R2_*`; without it the media card answers 503 `media.storage_not_configured`), the `media.upload` plan feature (Starter and up) and owner/admin. Rewritten media URLs are built from `NUXT_PUBLIC_CDN_URL`, falling back to `NUXT_PUBLIC_SITE_URL`: both must be the production host.

**3. Migrate's offer copy follows this release.**
Migrate keeps its `STUDIO_MEDIA_IMPORT` switch off until this release is live in production; turning it on is a Migrate change, not a Studio one.

### ✨ Highlights

- New: a site migrated with Contentrain Migrate moves its media into Studio Media — a resumable job reads the files from the repository and fetches the ones left at the old site, then one commit points the site at them (#362, #363, #364, #366)
- The Migrate claim screen leads to the delivered site and its media (#365)
- The handoff is read from `.contentrain/migrate/handoff.json` first (#360)
- Branches say when approved content is waiting on the advance PR, and link it (#361)

### 🚀 Enhancements

- **migration:** Media preflight — read a migration's media.json and the repo's blobs (media → Studio, part a) ([#362](https://github.com/Contentrain/studio/pull/362))
- **migration:** Import a migration's media into Studio Media as a resumable job (media → Studio, part b) ([#363](https://github.com/Contentrain/studio/pull/363))
- **migration:** Point the migrated site at its media in Studio + media card (media → Studio, part c) ([#364](https://github.com/Contentrain/studio/pull/364))
- **migration:** Claim screen leads to the delivered site and its media (media → Studio, part d1) ([#365](https://github.com/Contentrain/studio/pull/365))
- **migration:** Fetch the files migrate left at the old site into the media job (media → Studio, part d2) ([#366](https://github.com/Contentrain/studio/pull/366))

### 🩹 Fixes

- **billing:** Say which reset each usage meter follows ([#358](https://github.com/Contentrain/studio/pull/358))
- **sidebar:** Load the project list on pages that do not load it ([#359](https://github.com/Contentrain/studio/pull/359))
- **migration:** Read the handoff from .contentrain/migrate/handoff.json first ([#360](https://github.com/Contentrain/studio/pull/360))
- **branches:** Say when approved content is waiting on the advance PR, and link it ([#361](https://github.com/Contentrain/studio/pull/361))

### ❤️ Contributors

- AHMET BAYHAN BAYRAMOGLU ([@ABB65](https://github.com/ABB65))

## v0.4.4

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.3...v0.4.4)

### ⚠️ Upgrade notes

**1. Five migrations run before the new image serves: 031, 032, 033, 034, 035.**
managed+postgres: the Railway pre-deploy runs them; plain PostgreSQL: `pnpm db:migrate:pg`; Supabase pair: `supabase db push`. 031 adds `migrate_grants` (one Studio trial per Migrate order); 032 replaces `reserve_agent_credits` in place (a chat turn reserves its whole credit budget up front and settles when it ends); 033 adds `usage_alerts`, the 80 % / 100 % email send log; 034 lets it hold the 120 % CDN level; 035 adds `payment_accounts.credit_unit`, sets every existing row to `'0.03'` and defaults new rows to `'0.01'`. Nothing is dropped, so rolling back the image alone is safe.

**2. Catalog v2: $0.01 credits for new subscriptions; existing subscriptions are unchanged.**
New subscriptions are priced on v2 products and the `ai_credits_1c` / `api_credits_1c` meters: Starter $9 with 300 AI credits, Pro $49 with 1,600 AI and 450 API credits, $0.025 per credit past the allowance. A subscription sold before v2 keeps its product, its $0.03 credits, its quotas (Starter 60 / 30, Pro 350 / 140) and its prices; nothing migrates it, and every credit figure (quota, turn ceiling, meter, overage price, the agent's and the plan card's wording) is read through the account's `credit_unit`. The non-credit limits rise for every account: media 5 / 25 GB, files 10 / 50 MB, CDN 3 / 60 GB.

**3. Polar operators: roll v2 out in this order on each plane — deploy, apply, switch the product env.**
The app must understand the `_1c` meters before a subscription can carry them. (1) Deploy this release. (2) `pnpm polar:sync` (dry run: it must only *create* the `_1c` and `cdn_origin_gb` meters and the two v2 products, never update an existing product), then `pnpm polar:sync --apply`. (3) Set `NUXT_POLAR_STARTER_PRODUCT_ID` / `NUXT_POLAR_PRO_PRODUCT_ID` to the v2 product ids it prints. Until step 3 new checkouts still sell the pre-v2 products, which the app bills correctly in their own unit.

**4. CDN origin transfer is enforced by default: `NUXT_CDN_ORIGIN_LIMIT=enforce`.**
Past the plan's `cdn.bandwidth_gb`, delivery continues and the owner is emailed; at 120 % the origin answers 429 + `Retry-After` until the month resets, unless overage is on. 304s and Cloudflare cache hits do not count. `observe` counts and logs without refusing (self-hosted instances that want no cap), `off` disables it. The daily `cdn_origin_gb` meter stays off (`NUXT_CDN_ORIGIN_METER=false`) until the meter exists in the payment provider. A separate CDN host (`NUXT_PUBLIC_CDN_URL`, `NUXT_CDN_EDGE_SECRET`) is optional; setup is in `docs/CDN_EDGE.md`.

**5. Locked workspaces answer public callers with `402 payment_required`.**
Forms, comments, the Conversation API, MCP Cloud and the public media API answer a workspace whose trial ended unpaid, grace ran out or cancellation took effect with 402 and `{ code: 'payment_required', requiresCheckout: true }`, where they used to answer 403 `*.upgrade`. Sites built with `@contentrain/emitter-astro` 0.15+ hide the form or thread on it; `@contentrain/query` 7.5+ exposes `isPaymentRequired()`.

**6. Models: Opus 5.5 replaces Opus 4.8, Sonnet 4.6 is retired.**
A saved pick of a retired model moves to the default; turns that already ran on them still settle at their own price. An unknown model id is budgeted at the dearest catalog model. Trials on the Studio key cannot use Opus (BYOA and paid plans can).

**7. Usage alert emails** go out at 80 % and 100 % of each meter (and 120 % for CDN), once per meter, period and level. Configure the email provider on every environment that runs the job.

### ✨ Highlights

- New plans: $0.01 AI credits — Starter 300, Pro 1,600 plus 450 API credits — with existing subscriptions keeping their terms, shown to them everywhere they are quoted (#355, #356)
- Chat turns reserve their credits up front and stop inside their budget; a turn cut by the month's last credits says so and when credits come back (#335)
- With overage off nothing past the plan's allowance reaches the payment meter, in chat or in the Conversation API; a usage count that cannot be read refuses the call instead of reading as 0, and the billing screen shows it as unavailable (#335, #354)
- Canceling keeps paid access until the period ends, a failed renewal starts the grace period with an email, and a trial keeps running for a day while the provider's conversion is late (#336, #340)
- "Subscription activated" is sent on the first paid order, not before the charge (#345, #352)
- Public forms, comments, the Conversation API and MCP Cloud follow the billing plan and the overage lock; a locked workspace answers `402 payment_required` (#337, #341, #349, #352)
- Overage cannot be turned on for a subscription that cannot bill it, and limit messages show credits and the reset date (#334)
- Usage alerts by email; each meter shows its own reset date and overage price; members see usage read-only; cancel and pause notices (#343)
- New: a paid Migrate order includes a Studio trial, claimed with a signed token, one grant per order; Migrate trials are capped at Starter credits (#342, #344, #350)
- New: Opus 5.5; Studio-key trials keep to the non-premium models (#339, #344)
- New: media on a separate CDN host, an origin-transfer limit per plan with a 20 % grace, and a daily GB meter (#351)
- MCP Cloud write tools pause before the GitHub App's hourly budget runs out, so the editor keeps working (#346)
- URL imports reserve workspace storage like every other upload path (#348)
- Plan texts come from the catalog, so the agent no longer promises features a plan does not have (#347)
- A save fast-forwards the content branch instead of writing a merge commit each time (#338)

### 🚀 Enhancements

- **billing:** Claim the Studio trial a Migrate order includes, one grant per order ([#342](https://github.com/Contentrain/studio/pull/342))
- **ai:** Add Opus 5.5 in place of Opus 4.8, retire Sonnet 4.6, price cache reads per model ([#339](https://github.com/Contentrain/studio/pull/339))
- **billing:** Close premium models in a Studio-key trial and cap Migrate trials at Starter credits ([#344](https://github.com/Contentrain/studio/pull/344))
- **cdn:** Separate CDN host, origin-transfer limit and daily GB meter ([#351](https://github.com/Contentrain/studio/pull/351))
- **billing:** Catalog v2 — $0.01 credits per account, PRC-3 numbers, pre-v2 subscriptions untouched ([#355](https://github.com/Contentrain/studio/pull/355))

### 🩹 Fixes

- **billing:** Never sell overage the subscription cannot bill, and say when credits come back ([#334](https://github.com/Contentrain/studio/pull/334))
- **billing:** No metering past the allowance with overage off; bound each chat turn by its reserved credits ([#335](https://github.com/Contentrain/studio/pull/335))
- **billing:** Keep paid access until a cancellation takes effect, and start grace when a renewal fails ([#336](https://github.com/Contentrain/studio/pull/336))
- **billing:** Public APIs gate on the billing plan and honour the overage lock ([#337](https://github.com/Contentrain/studio/pull/337))
- **git:** Fast-forward the content advance instead of writing a merge commit per save ([#338](https://github.com/Contentrain/studio/pull/338))
- **billing:** Keep a trial running for a day past its end while the conversion webhook is late ([#340](https://github.com/Contentrain/studio/pull/340))
- **billing:** Public surfaces answer a locked workspace with 402 payment required ([#341](https://github.com/Contentrain/studio/pull/341))
- **billing:** Usage alerts, per-meter resets, overage prices, member read-only, cancel/paused notices ([#343](https://github.com/Contentrain/studio/pull/343))
- **billing:** Send "subscription activated" on the first paid order, not on the status change ([#345](https://github.com/Contentrain/studio/pull/345))
- **mcp-cloud:** Hold write tools back once the GitHub installation budget reaches the UI reserve ([#346](https://github.com/Contentrain/studio/pull/346))
- **plans:** State plan availability from the catalog, not hard-coded text ([#347](https://github.com/Contentrain/studio/pull/347))
- **media:** Reserve workspace storage before a URL import ([#348](https://github.com/Contentrain/studio/pull/348))
- **billing:** Public 402 without billing state, consent payment-required, one recovery email, $0 conversion activates ([#352](https://github.com/Contentrain/studio/pull/352))
- **billing:** Re-arm storage alerts once usage falls back below the threshold; prove the locked-workspace skip ([#353](https://github.com/Contentrain/studio/pull/353))
- **billing:** Usage readers throw on a failed read; quota paths fail closed ([#354](https://github.com/Contentrain/studio/pull/354))
- **billing:** Quote pre-v2 subscribers their own credit terms in the agent, plan card and key caps ([#356](https://github.com/Contentrain/studio/pull/356))

### 🏡 Chore

- **public-api:** Pin the 402 `payment_required` answer in the wire contract fixtures ([#349](https://github.com/Contentrain/studio/pull/349))
- **migrate:** Verify the claim against `@contentrain/types` instead of a local copy ([#350](https://github.com/Contentrain/studio/pull/350))

### ❤️ Contributors

- AHMET BAYHAN BAYRAMOGLU ([@ABB65](https://github.com/ABB65))

## v0.4.3

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.2...v0.4.3)

### ⚠️ Upgrade notes

**1. Three migrations run before the new image serves: 028, 029, 030.**
managed+postgres: the Railway pre-deploy runs them; plain PostgreSQL: `pnpm db:migrate:pg`; Supabase pair: `supabase db push`. 028 and 030 replace functions in place with the same signatures; 029 adds `payment_accounts.current_period_start` and copies the current calendar month's usage counters to the billing-period key. Nothing is dropped, so rolling back the image alone is safe.

**2. Plan quotas and the overage price changed (managed billing).**
Per billing period: AI credits Starter 60, Pro 350; API credits Starter 30, Pro 140. Overage is $0.08 per credit. CDN bandwidth and media storage are now fixed limits with no overage. A workspace already above its new limit this period is stopped at the limit (429) from the deploy on, unless overage is on.

**3. Polar operators: re-sync the catalogue in the same window.**
Usage events are now `ai_credits` / `api_credits` (sum), no longer `ai_messages` / `api_messages`, and each plan's included credits are a meter-credit benefit. Dry run `npx tsx --env-file=<env> scripts/polar-sync.ts --rotate-prices`, then add `--apply --server=production`. Until the app and the catalogue are both on this release, AI and API usage is not billed.

**4. R2: expire the `_tmp/` prefix after 1 day.**
Chat attachments wait under `_tmp/` until a save moves them into the media library. Without a lifecycle rule the prefix only grows.

**5. Use a separate `NUXT_ANTHROPIC_API_KEY` per environment** so AI cost stays attributable to the environment that spent it.

### ✨ Highlights

- Turns on your own Anthropic key (BYOA) no longer use the workspace's AI credits and are never billed; Usage lists them on their own line (#331)
- Usage resets on your billing date instead of the 1st of the month (#277)
- AI and API usage is counted in credits: a heavy turn costs more than one, capped per message at 30 on Starter and 60 on Pro and Enterprise (#274, #280)
- CDN bandwidth and media storage are fixed limits; Usage marks them as such (#300)
- The agent writes to the locale you are working in, and says which one (#301)
- Behaviour change: asking the agent to delete an entry or change its status now applies to every locale unless you name one (#324)
- Edits made at the same time merge instead of overwriting each other, vocabulary included (#304, #327, #333)
- New: the agent can replace text inside a field without re-sending the whole field (#319)
- New: a chat attachment you save into content moves into the media library, and chat attachments count toward storage (#323, #317)
- The agent refuses to delete an entry other entries still reference, and resolves a linked site page to the entry it renders (#307, #316)
- Saves say whether they created or updated, set the status in the same commit, merge object fields key by key, and save document batches together (#305, #310)
- Brain queries filter, sort and paginate; Turkish requests are classified correctly and tool errors are reported (#308, #299, #306)
- Projects open faster: the cached project renders at once, without the serial load waterfall or duplicate requests (#322, #329, #332)
- CDN: a model that fails to build keeps its previous files, and a partial build is no longer reported as complete (#309, #318, #320)
- MCP Cloud writes work again, and moving a project to another instance rewrites its media addresses in one commit (#302, #328)

### 🚀 Enhancements

- **agent:** Replace text inside a field instead of re-sending it ([#319](https://github.com/Contentrain/studio/pull/319))
- **media:** Promote a chat attachment when a save puts it into content ([#323](https://github.com/Contentrain/studio/pull/323))
- **media:** Move media addresses to this instance in one commit ([#321](https://github.com/Contentrain/studio/pull/321), [#328](https://github.com/Contentrain/studio/pull/328))

### 🔥 Performance

- **project:** Render the cached project at once and drop the serial load waterfall ([#332](https://github.com/Contentrain/studio/pull/332))

### 🩹 Fixes

- **billing:** Retire dead usage events instead of retrying them forever ([#276](https://github.com/Contentrain/studio/pull/276))
- **billing:** Close the MCP Cloud quota check-then-act race ([#275](https://github.com/Contentrain/studio/pull/275))
- **billing:** Bring AI credit unit economics to profit-policy floor ([#274](https://github.com/Contentrain/studio/pull/274))
- **billing:** Count usage in the billing period, not the calendar month ([#277](https://github.com/Contentrain/studio/pull/277))
- **billing:** Meter credits in the unit sold, and include the plan's allowance ([#280](https://github.com/Contentrain/studio/pull/280))
- **chat:** Correct Turkish intent classification, report tool errors, tighten prompt rules ([#299](https://github.com/Contentrain/studio/pull/299))
- **billing:** Stop selling overage on limits the meter cannot bill ([#300](https://github.com/Contentrain/studio/pull/300))
- **agent:** Write to the locale the user works in, and say which one ([#301](https://github.com/Contentrain/studio/pull/301))
- **mcp:** Stop forwarding the client's content-length to the loopback ([#302](https://github.com/Contentrain/studio/pull/302))
- **api:** Reject a non-uuid project id before it reaches the database ([#303](https://github.com/Contentrain/studio/pull/303))
- **content:** State create vs update on saves, and merge object fields key by key ([#305](https://github.com/Contentrain/studio/pull/305))
- **agent:** Lead every write validation error with one fixed label ([#306](https://github.com/Contentrain/studio/pull/306))
- **content:** Fork each write from the commit it read, so concurrent edits merge ([#304](https://github.com/Contentrain/studio/pull/304))
- **agent:** Refuse to delete an entry other entries still reference ([#307](https://github.com/Contentrain/studio/pull/307))
- **chat:** Filter, sort and paginate brain_query, fix entryId on documents and singletons ([#308](https://github.com/Contentrain/studio/pull/308))
- **cdn:** Don't build selectively onto a store that was never built whole ([#309](https://github.com/Contentrain/studio/pull/309))
- **content:** Set status in the save commit, report it, and batch document saves ([#310](https://github.com/Contentrain/studio/pull/310))
- **agent:** Resolve a linked site page to the entry it renders ([#316](https://github.com/Contentrain/studio/pull/316))
- **media:** Count chat media attachments against storage, find assets by path ([#317](https://github.com/Contentrain/studio/pull/317))
- **cdn:** Don't claim a complete store when a model failed to upload ([#318](https://github.com/Contentrain/studio/pull/318))
- **cdn:** Keep a failed model's previous artifacts through the sweep ([#320](https://github.com/Contentrain/studio/pull/320))
- **brain:** Make the content cache key small enough to send, and actually send it ([#322](https://github.com/Contentrain/studio/pull/322))
- **agent:** Default delete_content and update_status to every locale ([#324](https://github.com/Contentrain/studio/pull/324))
- **brain:** Show the cached project when the sync answers with an empty delta ([#329](https://github.com/Contentrain/studio/pull/329))
- **billing:** Keep BYOA turns out of the AI quota and the payment meter ([#331](https://github.com/Contentrain/studio/pull/331))
- **vocabulary:** Read and fork each attempt from one contentrain commit ([#285](https://github.com/Contentrain/studio/pull/285), [#333](https://github.com/Contentrain/studio/pull/333))

### 💅 Refactors

- **content:** Pass the snapshot sha to applyPlan as its base (mcp 3.6.1) ([#327](https://github.com/Contentrain/studio/pull/327))

### ❤️ Contributors

- AHMET BAYHAN BAYRAMOGLU ([@ABB65](https://github.com/ABB65))

## v0.4.2

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.1...v0.4.2)

### 🚀 Enhancements

- **review:** Lift a one-entry edit that publishes, empties or rewrites ([#273](https://github.com/Contentrain/studio/pull/273))

### ❤️ Contributors

- AHMET BAYHAN BAYRAMOGLU ([@ABB65](https://github.com/ABB65))

## v0.4.1

[compare changes](https://github.com/Contentrain/studio/compare/v0.4.0...v0.4.1)

### ⚠️ Upgrade notes

**1. GitHub login must use the GitHub App's own client (managed pair).**
Set `NUXT_OAUTH_GITHUB_CLIENT_ID` / `NUXT_OAUTH_GITHUB_CLIENT_SECRET` to the same values as `NUXT_GITHUB_CLIENT_ID` / `NUXT_GITHUB_CLIENT_SECRET`, not to a separate OAuth App. Add `https://<your-host>/api/auth/oauth/github` to the App's callback URLs and grant it "Email addresses: read". With a separate OAuth App, GitHub rejects the installation ownership check with a 403, so installing or configuring the App fails for GitHub-signed-in users. Boot now logs a warning when the two client ids differ. After switching, **users who signed in with GitHub must sign in once more**: their stored tokens belong to the old OAuth App and are only replaced on a new login.

**2. The AI credit quota now applies to the whole workspace.**
Migration `027_ai_quota_workspace_wide` replaces `increment_agent_usage_if_allowed` in place (same signature). Chat reservations used to sum only the calling member's usage, so every member of a workspace got the full `ai.messages_per_month` on their own. They now sum every member. Workspaces with several members reach the limit sooner; with overage off, chat returns 429 at the limit. Apply it before the new image serves (managed+postgres: the Railway pre-deploy runs it; plain PostgreSQL: `pnpm db:migrate:pg`; Supabase pair: `supabase db push`). It adds nothing and drops nothing, so rolling back the image alone is safe.

**3. Turnstile (reminder from v0.4.0).**
Forms and comments models with `captcha: turnstile` reject every submission while `NUXT_TURNSTILE_SECRET_KEY` is unset. Embeds also need `NUXT_PUBLIC_TURNSTILE_SITE_KEY` to render the widget.

### 🩹 Fixes

- **github:** Stop denying installs when login is not the GitHub App ([#266](https://github.com/Contentrain/studio/pull/266))
- **billing:** Enforce the AI credit quota per workspace, not per member ([#271](https://github.com/Contentrain/studio/pull/271))
- **review:** Stop entry titles and the merge button clipping in narrow panels ([#272](https://github.com/Contentrain/studio/pull/272))

### 🏡 Chore

- **deps-dev:** Bump tsx from 4.23.1 to 4.23.13 ([#265](https://github.com/Contentrain/studio/pull/265))
- **deps-dev:** Bump the testing group across 1 directory with 5 updates ([#263](https://github.com/Contentrain/studio/pull/263))
- **deps-dev:** Bump the linting group across 1 directory with 4 updates ([#264](https://github.com/Contentrain/studio/pull/264))

### ❤️ Contributors

- AHMET BAYHAN BAYRAMOGLU ([@ABB65](https://github.com/ABB65))

## v0.4.0

[compare changes](https://github.com/Contentrain/studio/compare/v0.3.0...v0.4.0)

### ⚠️ Upgrade notes

Read these before deploying v0.4.0. The first two need an operator action.

**1. Billing: re-sync the Polar `ai_messages` price (required on Polar deployments).**
AI and API usage is now credit-weighted: a light message is 1 credit, a heavy editorial turn costs more, in proportion to the tokens it actually uses. AI overage moves from $0.03 per message to **$0.05 per credit**. The existing `ai_messages` metered price no longer matches. `pnpm polar:sync` detects the drift and exits 1 instead of changing a live price. In the deploy window:
- archive the old `ai_messages` metered price in the Polar dashboard;
- run `pnpm polar:sync` to create the new price;
- make the new price the product default.

`api_messages` keeps its $0.05 amount (now counted per credit). Until the re-sync is done, AI overage keeps billing at the old price. New plan feature `ai.pro_models`: Starter chats on Haiku; Sonnet and Opus need Pro.

**2. Captcha: Turnstile environment variables.**
Set `NUXT_TURNSTILE_SECRET_KEY` (server-side verification; same name as before) and the new `NUXT_PUBLIC_TURNSTILE_SITE_KEY` (the widget key handed to form and comment embeds). Captcha fails closed: any form or comments model with `captcha: turnstile` rejects every submission while the secret is unset.

**3. Review workflow: merges are decided by what changed, not by who asked.**
On projects using the `review` workflow, every write above `read_only` now needs one recorded approval. That includes an owner's or admin's own agent writes, which used to merge straight away. With no `.contentrain/approval-policies.json` the Studio default applies and self-approval is allowed. For four-eyes review, set `"allow_self_approval": false` in that file. Manual deploys have their own release approval gate. Projects on `auto-merge` are unchanged.

**4. Database: 7 new migrations, all additive.**
`020_comments`, `021_migration_handoff`, `022_deploy_and_schedule`, `023_branch_reviews`, `024_credit_weighted_usage`, `025_schedule_delivery_lease`, `026_execution_approvals`. Apply them before the new image serves:
- managed+postgres: the Railway pre-deploy command runs `node scripts/migrate-postgres.mjs`;
- plain PostgreSQL: `pnpm db:migrate:pg`, then `pnpm db:verify:pg`;
- Supabase pair: `supabase db push`.

Nothing is dropped or renamed, and the `_v2` usage RPCs stay registered next to `_v3`. That means the v0.3.0 image still runs against the new schema, so rolling back the image alone is safe.

**Runs on its own after upgrade (no action):**
- A per-minute scheduler (`schedule-trigger`) fires `publish_at`/`expire_at` boundaries. It is safe with several instances (lease + `SKIP LOCKED`).
- Sessions now expire after 7 idle days, not 7 days after sign-in.
- Migration handoffs already stored are re-read once, without their comments export, the first time an owner opens the project.

### 🚀 Enhancements

- **review:** Review a pending change as content, not as a git diff ([#208](https://github.com/Contentrain/studio/pull/208))
- **about:** Name the running build on /about and /api/health ([#224](https://github.com/Contentrain/studio/pull/224))
- **content:** Schedule an entry from Studio, and keep what MCP plans in meta ([#229](https://github.com/Contentrain/studio/pull/229))
- **comments:** Ship comments v1 — read/submit API, moderation, agent tools, WordPress import ([#231](https://github.com/Contentrain/studio/pull/231))
- **comments:** Finish the Studio surface — import upload, usage meter row, project default locale ([#232](https://github.com/Contentrain/studio/pull/232))
- **forms:** Close the WordPress parity gaps — notifications, locale, per-form cap, detail modal ([#233](https://github.com/Contentrain/studio/pull/233))
- **migration:** Take in the Migrate handoff — sync, overview card, agent context, comments ([#234](https://github.com/Contentrain/studio/pull/234))
- **media:** Bulk ingest from URLs with an old → new URL map ([#235](https://github.com/Contentrain/studio/pull/235))
- **review:** Request changes on a pending branch, visible to author and agent ([#237](https://github.com/Contentrain/studio/pull/237))
- **billing:** Credit-weighted AI usage and plan-tier model gating ([#243](https://github.com/Contentrain/studio/pull/243))
- **chat:** Keep the conversation cache warm across turns and tool iterations ([#251](https://github.com/Contentrain/studio/pull/251))
- **review:** Decide an auto-merge from what changed, not from who asked ([#257](https://github.com/Contentrain/studio/pull/257))
- **review:** Approve a plan, gate a release, and keep the receipt ([#258](https://github.com/Contentrain/studio/pull/258))
- **branches:** Report where the content branch stands, in four states ([#259](https://github.com/Contentrain/studio/pull/259))
- **media:** Stop buying the same bytes twice on a repeated ingest ([#260](https://github.com/Contentrain/studio/pull/260))

### 🩹 Fixes

- **review:** Three things real branches showed the review getting wrong ([#209](https://github.com/Contentrain/studio/pull/209))
- **review:** Stop the panel saying the same thing three times ([#210](https://github.com/Contentrain/studio/pull/210))
- **review:** Do not open a row onto nothing ([#211](https://github.com/Contentrain/studio/pull/211))
- **agent:** Let the agent read publish status instead of writing to find it ([#219](https://github.com/Contentrain/studio/pull/219))
- **chat:** Cache the conversation prefix and stop the history budget from lying ([#222](https://github.com/Contentrain/studio/pull/222))
- **i18n:** Define the two missing oauth error strings, and gate the rest in CI ([#223](https://github.com/Contentrain/studio/pull/223))
- **content:** Show a relation's title in the read view, not its id ([#225](https://github.com/Contentrain/studio/pull/225))
- **agent:** Merge a model save into the definition it updates ([#226](https://github.com/Contentrain/studio/pull/226))
- **content:** Write a media or relation value to every locale at once ([#227](https://github.com/Contentrain/studio/pull/227))
- **content:** Hold new field names to snake_case, and title models the way MCP backfills them ([#230](https://github.com/Contentrain/studio/pull/230))
- **content:** Address deletes per kind so documents delete by slug and dictionaries by key ([#242](https://github.com/Contentrain/studio/pull/242))
- **db:** Renumber credit-weighted usage migration to 024 ([#244](https://github.com/Contentrain/studio/pull/244))
- **db:** Make migration 024 idempotent so renamed-file re-runs deploy cleanly ([#245](https://github.com/Contentrain/studio/pull/245))
- **billing:** Compare Polar metered price amounts numerically in the sync ([#246](https://github.com/Contentrain/studio/pull/246))
- **scheduling:** Retry delivery with leased claims and acknowledgements ([#247](https://github.com/Contentrain/studio/pull/247))
- **migration:** Late handoff read, entity decoding in imported comments, replaced-store warning ([#252](https://github.com/Contentrain/studio/pull/252))
- **forms:** Make approval retry-safe and verify migration runtime ([#253](https://github.com/Contentrain/studio/pull/253))
- **content:** Read the publication window in one place and surface an unreadable one ([#255](https://github.com/Contentrain/studio/pull/255))
- **auth:** Keep active sessions alive and land invitees in their workspace ([#267](https://github.com/Contentrain/studio/pull/267))
- **migration:** Store the handoff manifest without its comments export ([#270](https://github.com/Contentrain/studio/pull/270))

### ✅ Tests

- **migration:** Record real WordPress acceptance gaps ([#248](https://github.com/Contentrain/studio/pull/248))
- **public-api:** Pin the forms and comments wire contract with fixtures and isolation coverage ([#249](https://github.com/Contentrain/studio/pull/249))
- **migration:** Add read-only generated-site browser gate ([#250](https://github.com/Contentrain/studio/pull/250))

### 🤖 CI

- **release:** Production deploys from a pointer branch the pipeline advances ([#202](https://github.com/Contentrain/studio/pull/202))

### ❤️ Contributors

- AHMET BAYHAN BAYRAMOGLU ([@ABB65](https://github.com/ABB65))
- Contentrain <mcp@contentrain.io>

## v0.3.0

[compare changes](https://github.com/Contentrain/studio/compare/v0.2.1...v0.3.0)

### 🚀 Enhancements

- **chat:** Trial banner overlay, one-card composer, capped app shell ([#182](https://github.com/Contentrain/studio/pull/182))
- **project:** Resizable, collapsible content panel ([#183](https://github.com/Contentrain/studio/pull/183))
- **vocabulary:** Paste a glossary instead of typing it one term at a time ([#188](https://github.com/Contentrain/studio/pull/188))
- **content:** Say what the row icons do, and what the media actually is ([#189](https://github.com/Contentrain/studio/pull/189))
- **shell:** Let the sidebar be resized, and collapsed ([#190](https://github.com/Contentrain/studio/pull/190))
- **content:** Read the title from the field the model declares ([#192](https://github.com/Contentrain/studio/pull/192))
- **content:** Connect the search that was already built, and stop ([#193](https://github.com/Contentrain/studio/pull/193))
- **content:** Filter and sort a listing by what the model actually declares ([#195](https://github.com/Contentrain/studio/pull/195))
- **content:** Heal a diverged advance with the ecosystem's reconcile ([#201](https://github.com/Contentrain/studio/pull/201))

### 🔥 Performance

- **mcp-cloud:** Await only the half of the merge the caller can observe ([#176](https://github.com/Contentrain/studio/pull/176))
- **ui:** One tooltip provider for the app, not one per tooltip ([#194](https://github.com/Contentrain/studio/pull/194))

### 🩹 Fixes

- **cdn:** Announce cdn.build_complete from every build trigger ([#177](https://github.com/Contentrain/studio/pull/177))
- **cdn:** Publish build artifacts in an order a reader can trust ([#178](https://github.com/Contentrain/studio/pull/178))
- **content:** Object field overflow, input clear button, dead layout removal ([#184](https://github.com/Contentrain/studio/pull/184))
- **content:** Stop date fields loading empty into the edit form ([#185](https://github.com/Contentrain/studio/pull/185))
- **vocabulary:** Stop concurrent saves from dropping each other's terms ([#186](https://github.com/Contentrain/studio/pull/186))
- **content:** Composite field editing gaps + relation ordering ([#187](https://github.com/Contentrain/studio/pull/187))
- **brain:** Give search an index to search ([#196](https://github.com/Contentrain/studio/pull/196))
- **chat:** Make attached images addressable and stop silent attachment loss ([#197](https://github.com/Contentrain/studio/pull/197))
- **agent:** Ground the tools the chat agent reasons with ([#198](https://github.com/Contentrain/studio/pull/198))
- **server:** Survive vocabulary merge conflicts and idle MCP streams ([#199](https://github.com/Contentrain/studio/pull/199))
- **content:** Approve tells the truth on a diverged repo ([#200](https://github.com/Contentrain/studio/pull/200))

### 🏡 Chore

- **content:** Declare the field that titles each model's entries ([#191](https://github.com/Contentrain/studio/pull/191))

### ❤️ Contributors

- AHMET BAYHAN BAYRAMOGLU ([@ABB65](https://github.com/ABB65))

## v0.2.1

[compare changes](https://github.com/Contentrain/studio/compare/v0.2.0...v0.2.1)

### 🩹 Fixes

- **projects:** Establish the contentrain branch when a repository is connected ([#171](https://github.com/Contentrain/studio/pull/171))
- **mcp-cloud:** Make a write durable before its response reaches the agent ([#172](https://github.com/Contentrain/studio/pull/172))

### 🏡 Chore

- **mcp:** Pin 2.1.1 and refresh the directory submission runbook ([#168](https://github.com/Contentrain/studio/pull/168))
- **mcp:** Pin 2.3.0 — structured provider errors and a gated submit hint ([#173](https://github.com/Contentrain/studio/pull/173))

### ❤️ Contributors

- AHMET BAYHAN BAYRAMOGLU ([@ABB65](https://github.com/ABB65))

## v0.2.0

[compare changes](https://github.com/Contentrain/studio/compare/v0.2.0-beta.1...v0.2.0)

### 🩹 Fixes

- **docker:** Carry the migration runner + SQL lineage in the runtime image ([#149](https://github.com/Contentrain/studio/pull/149))
- **docker:** Un-ignore supabase/migrations so the runtime COPY resolves ([#150](https://github.com/Contentrain/studio/pull/150))
- **chat:** Stop silent output-token truncation from stranding agent writes ([#151](https://github.com/Contentrain/studio/pull/151))
- **cdn:** Honor default locale, locale_strategy, and singleton status in builds ([#152](https://github.com/Contentrain/studio/pull/152))
- **cdn:** Skip content-less builds so the manifest never outruns the bundle ([#153](https://github.com/Contentrain/studio/pull/153))
- **cdn:** Serialize builds per project to stop concurrent-build corruption ([#154](https://github.com/Contentrain/studio/pull/154))
- **content:** Pin non-i18n meta to default locale; upgrade contentrain to 2.x ([#155](https://github.com/Contentrain/studio/pull/155))
- **chat:** Render agent turns as chronological segments with scroll-follow ([#159](https://github.com/Contentrain/studio/pull/159))
- **chat:** Keep the full agent trace visible in history and never end a turn without a summary ([#160](https://github.com/Contentrain/studio/pull/160))
- **chat:** Stream updates never re-rendered — mutate the assistant message via its reactive proxy ([#161](https://github.com/Contentrain/studio/pull/161))

### 💅 Refactors

- **content:** Delegate content-dir resolution to MCP contentDirPath (mcp 2.1.0) ([#162](https://github.com/Contentrain/studio/pull/162))

### 📖 Documentation

- **mcp:** Refresh remote-MCP submission runbook ([#148](https://github.com/Contentrain/studio/pull/148))

### ❤️ Contributors

- AHMET BAYHAN BAYRAMOGLU ([@ABB65](https://github.com/ABB65))

## v0.2.0-beta.1

[compare changes](https://github.com/Contentrain/studio/compare/v0.1.0...v0.2.0-beta.1)

### 🚀 Enhancements

- **ai:** Add Claude Sonnet 5 + single-source chat model catalog ([#113](https://github.com/Contentrain/studio/pull/113))
- **durability:** Alert on swallowed R2-teardown failures + require explicit CDN bucket ([#121](https://github.com/Contentrain/studio/pull/121))
- **cdn:** Emit per-locale content bundles for single-fetch delivery ([#125](https://github.com/Contentrain/studio/pull/125))
- **providers:** Add auth/database provider selectors behind boot validation ([#126](https://github.com/Contentrain/studio/pull/126))
- **db:** Portable migration lineage — plain-Postgres auth shim, runner, CI proof ([#127](https://github.com/Contentrain/studio/pull/127))
- **db:** Postgres DatabaseProvider core — client, RLS helpers, first 4 modules, contract suite ([#128](https://github.com/Contentrain/studio/pull/128))
- **db:** Postgres provider — projects, usage, conversations (43 methods) + conversation delete-policy fix ([#130](https://github.com/Contentrain/studio/pull/130))
- **db:** Postgres DatabaseProvider COMPLETE — final 6 modules + delete-safe FK fixes ([#131](https://github.com/Contentrain/studio/pull/131))
- **auth:** Managed AuthProvider — the postgres pair is now selectable ([#132](https://github.com/Contentrain/studio/pull/132))
- **tests:** Plain-PG test matrix + managed-pair boot smoke + provider-pair docs (Faz 4) ([#138](https://github.com/Contentrain/studio/pull/138))
- **oauth:** Studio-managed OAuth 2.1 AS for the remote MCP surface ([#141](https://github.com/Contentrain/studio/pull/141))
- **mcp:** ProjectId-less remote MCP endpoint behind the OAuth grant ([#142](https://github.com/Contentrain/studio/pull/142))
- **ui:** Connected apps panel — see and revoke remote MCP grants ([#143](https://github.com/Contentrain/studio/pull/143))
- **auth:** Directory-review support — env-gated reviewer login + submission prep ([#144](https://github.com/Contentrain/studio/pull/144))
- **mcp:** Bump @contentrain/mcp to 1.10.0 — session fingerprint + media tool classes ([#145](https://github.com/Contentrain/studio/pull/145))
- **mcp:** Media facet — the 1.10.0 media tools over MCP Cloud ([#146](https://github.com/Contentrain/studio/pull/146))

### 🔥 Performance

- ~6x fewer GitHub API calls in the agent write path (W1-W4) ([#116](https://github.com/Contentrain/studio/pull/116))
- **cdn:** Serve delivery hot path from in-process caches + conditional R2 reads ([#124](https://github.com/Contentrain/studio/pull/124))

### 🩹 Fixes

- **auth:** Keep user sessions off the service-role Supabase client ([#112](https://github.com/Contentrain/studio/pull/112))
- **content:** Add 17 dictionary keys used in code but never defined ([#114](https://github.com/Contentrain/studio/pull/114))
- **cdn:** Stop full rebuild from wiping out-of-band media binaries ([#115](https://github.com/Contentrain/studio/pull/115))
- **git:** Never auto-delete the source branch on merge (MCP 1.8.0) ([#118](https://github.com/Contentrain/studio/pull/118))
- **brain:** Full-rebuild off default branch when contentrain is missing ([#119](https://github.com/Contentrain/studio/pull/119))
- **content:** Handle document per-slug meta in status, copy-locale, and UI ([#123](https://github.com/Contentrain/studio/pull/123))
- **auth:** Pin the OAuth exchange redirect_uri to siteUrl behind proxies ([#134](https://github.com/Contentrain/studio/pull/134))
- **auth:** Let the oauth module own both dance legs — its state, its check ([#135](https://github.com/Contentrain/studio/pull/135))
- **auth:** Drop the state param from the oauth entry URL — it broke module CSRF ([#136](https://github.com/Contentrain/studio/pull/136))
- **cdn:** Derive webhook build paths from the compare API, not payload commits ([#139](https://github.com/Contentrain/studio/pull/139))
- **chat:** Refuse media-intent uploads while project CDN delivery is off ([#140](https://github.com/Contentrain/studio/pull/140))

### 🏡 Chore

- **gitignore:** Ignore .codex/ agent local configs ([#147](https://github.com/Contentrain/studio/pull/147))

### ❤️ Contributors

- AHMET BAYHAN BAYRAMOGLU ([@ABB65](https://github.com/ABB65))

## v0.1.0

[compare changes](https://github.com/Contentrain/studio/compare/v0.1.0-beta.8...v0.1.0)

### 🚀 Enhancements

- **media:** Scope foundation for the media management API ([af98d3d](https://github.com/Contentrain/studio/commit/af98d3d))
- **media:** Public media CRUD API routes (/api/media/v1) ([5541c96](https://github.com/Contentrain/studio/commit/5541c96))
- **media:** Scope selection UI for CDN/media keys ([c5fa3a1](https://github.com/Contentrain/studio/commit/c5fa3a1))
- **cdn:** CDN/media architecture alignment — edition/plan gating, Assets↔CDN, upsell ([#74](https://github.com/Contentrain/studio/pull/74))
- **observability:** Add Sentry error & performance monitoring ([#79](https://github.com/Contentrain/studio/pull/79))
- **editor:** Source-mode markdown editor + agent markdown authoring guide ([#82](https://github.com/Contentrain/studio/pull/82))
- **seo:** Add page titles, head meta, and Open Graph tags ([#84](https://github.com/Contentrain/studio/pull/84))
- **cdn:** Public media delivery + build-time path rewrite ([#83](https://github.com/Contentrain/studio/pull/83))
- **chat:** Attach external files and links to conversations ([#87](https://github.com/Contentrain/studio/pull/87))
- **agent:** Align system prompt + enforcement with governance and edition ([#88](https://github.com/Contentrain/studio/pull/88))
- **agent:** Publish/media/branch tools + relation integrity at save ([#89](https://github.com/Contentrain/studio/pull/89))
- Array<object> field editing + explicit chat attachment intent ([#90](https://github.com/Contentrain/studio/pull/90))

### 🩹 Fixes

- **media:** Reuse existing cdn.key_mismatch + chat.rate_limited error keys ([bca7b7f](https://github.com/Contentrain/studio/commit/bca7b7f))
- **e2e:** Target CDN key-name input by type (scope checkboxes broke the first-input locator) ([81c62f6](https://github.com/Contentrain/studio/commit/81c62f6))
- **media:** Attribute API-key uploads to the workspace owner (uploaded_by uuid FK) ([c342e10](https://github.com/Contentrain/studio/commit/c342e10))
- **media:** Gate the media API on CDN activation (cdn_enabled) ([1ee8612](https://github.com/Contentrain/studio/commit/1ee8612))
- **billing:** Grant the free trial once per workspace + fix plan modal ([#75](https://github.com/Contentrain/studio/pull/75))
- **billing:** Surface a clean error when the payment provider call fails ([#76](https://github.com/Contentrain/studio/pull/76))
- **cdn:** Move key-scope checkboxes below the PERMISSIONS label ([#77](https://github.com/Contentrain/studio/pull/77))
- **chat:** Replace retired Claude model IDs ([#80](https://github.com/Contentrain/studio/pull/80))
- **config:** Fail boot if the service-role key isn't actually service_role ([#81](https://github.com/Contentrain/studio/pull/81))
- **content:** Merge document saves with the existing entry ([#85](https://github.com/Contentrain/studio/pull/85))
- **content:** Resolve document paths under the model id ([#85](https://github.com/Contentrain/studio/pull/85), [#86](https://github.com/Contentrain/studio/pull/86))
- **chat:** Turn streaming, document date validation, and live context reactivity ([#91](https://github.com/Contentrain/studio/pull/91))
- **content:** Merge partial collection/singleton saves instead of replacing ([#92](https://github.com/Contentrain/studio/pull/92))
- **members:** Drop non-existent workspace_id from project_members insert ([#93](https://github.com/Contentrain/studio/pull/93))
- **workspace:** Owner keeps owner role after inviting a member ([#94](https://github.com/Contentrain/studio/pull/94))
- Plan info lost after deploy until redeploy (ee bridge / sharp native load) ([#95](https://github.com/Contentrain/studio/pull/95))
- **webhooks:** Add missing dictionary keys + fix header spacing ([#100](https://github.com/Contentrain/studio/pull/100))
- **forms:** Render "None" captcha option in form settings ([#101](https://github.com/Contentrain/studio/pull/101))
- **content:** Status badge picker with loading state ([#102](https://github.com/Contentrain/studio/pull/102))
- **starters:** Add missing common.all string + stop modal height jump ([#104](https://github.com/Contentrain/studio/pull/104))
- **billing:** Use real trial_end, never the billing period end ([#103](https://github.com/Contentrain/studio/pull/103))
- **branches:** Decode percent-encoded branch route param ([#105](https://github.com/Contentrain/studio/pull/105))

### 📖 Documentation

- Close mobile responsive shell todo (shipped since v0.1.0-beta.1) ([14b5694](https://github.com/Contentrain/studio/commit/14b5694))

### 🏡 Chore

- Standardize contentrain.io email addresses ([aef6f4d](https://github.com/Contentrain/studio/commit/aef6f4d))
- **deps-dev:** Bump vue-tsc from 3.2.6 to 3.3.6 ([#99](https://github.com/Contentrain/studio/pull/99))

### ❤️ Contributors

- AHMET BAYHAN BAYRAMOGLU ([@ABB65](https://github.com/ABB65))
- Contentrain <mcp@contentrain.io>

## v0.1.0-beta.8

[compare changes](https://github.com/Contentrain/studio/compare/v0.1.0-beta.7...v0.1.0-beta.8)

### 🚀 Enhancements

- **mcp-cloud:** Add license entries + Supabase migration (Faz S6 ön-hazırlık) ([22fe286](https://github.com/Contentrain/studio/commit/22fe286))
- **mcp-cloud:** Wire hosted HTTP endpoint + key management (Faz S6) ([325d39e](https://github.com/Contentrain/studio/commit/325d39e))
- **mcp-cloud:** Workspace settings tab for API key management (Faz S6) ([218c0dc](https://github.com/Contentrain/studio/commit/218c0dc))
- **pricing:** Simplify free, boost starter, upgrade pro, wire enterprise CTA (P1-P3, P7) ([7e668b5](https://github.com/Contentrain/studio/commit/7e668b5))
- **mcp-cloud:** Wire Stripe overage billing (P5) ([00482ca](https://github.com/Contentrain/studio/commit/00482ca))
- **billing:** Trial ending reminder emails (P8) ([5f4ca43](https://github.com/Contentrain/studio/commit/5f4ca43))
- **billing:** Normalise payment state into payment_accounts + outbox ([6566864](https://github.com/Contentrain/studio/commit/6566864))
- **billing:** Add polar payment plugin and usage outbox drainer ([2465117](https://github.com/Contentrain/studio/commit/2465117))
- **billing:** Activate polar, wire usage meters, add setup tooling ([44621b9](https://github.com/Contentrain/studio/commit/44621b9))
- **scripts:** Content-driven polar-sync (products + prices + meters) ([4bd9008](https://github.com/Contentrain/studio/commit/4bd9008))
- **email:** Shared branded layout and Polar webhook notifications ([f732f4b](https://github.com/Contentrain/studio/commit/f732f4b))
- **polar:** Add env-file support for polar sync script ([a98cfd8](https://github.com/Contentrain/studio/commit/a98cfd8))
- **legal:** Editions, deployment profiles, and licensing surface ([f73b192](https://github.com/Contentrain/studio/commit/f73b192))
- **runtime:** Deployment profiles + edition-aware license system ([85dbeb8](https://github.com/Contentrain/studio/commit/85dbeb8))
- **ui:** Edition-aware UI surfaces for all deployment profiles ([625c38a](https://github.com/Contentrain/studio/commit/625c38a))
- **enforcement:** Orphan feature cleanup — enforce or flag roadmap ([7ee0c42](https://github.com/Contentrain/studio/commit/7ee0c42))
- **github-app:** Connect-existing flow, revoke on delete, ownership verification ([253be4a](https://github.com/Contentrain/studio/commit/253be4a))
- **github-app:** Repo-level access lifecycle (revoke/delete/rename handling) ([dc05977](https://github.com/Contentrain/studio/commit/dc05977))
- **billing:** Revert reserved message slot on failed/aborted chats ([28a2e95](https://github.com/Contentrain/studio/commit/28a2e95))
- **chat:** Durable internal tool trace persistence ([29c821c](https://github.com/Contentrain/studio/commit/29c821c))
- **content-engine:** Align with @contentrain/mcp 1.5.0 / query 6 / types 0.5.1 ([75a76ae](https://github.com/Contentrain/studio/commit/75a76ae))
- **mcp-cloud:** Honor project workflow + plan for external writes; document server layer ([47d5ca5](https://github.com/Contentrain/studio/commit/47d5ca5))
- **billing:** Align plan modal, paywall, and trial UX end-to-end ([de5370f](https://github.com/Contentrain/studio/commit/de5370f))
- **mcp-cloud:** Enforce tool allowlist, fix quota semantics, improve onboarding ([cc5c5e1](https://github.com/Contentrain/studio/commit/cc5c5e1))

### 🔥 Performance

- **ai:** Anthropic prompt cache + cache token accounting ([0bd4faf](https://github.com/Contentrain/studio/commit/0bd4faf))

### 🩹 Fixes

- **ci:** Use CHANGELOG.md for release notes instead of GitHub auto-generated ([056bab2](https://github.com/Contentrain/studio/commit/056bab2))
- **config:** Set root directory for Vitest configuration ([5f16a3a](https://github.com/Contentrain/studio/commit/5f16a3a))
- **mcp-cloud:** Close 4 launch blockers from deep review (C1-C4) ([1ce0bac](https://github.com/Contentrain/studio/commit/1ce0bac))
- **ui:** Use valid annon--comment-dots icon for ai_messages ([d9c2ce0](https://github.com/Contentrain/studio/commit/d9c2ce0))
- **build:** Generate contentrain client before nuxt build ([6d8610c](https://github.com/Contentrain/studio/commit/6d8610c))
- **ci:** Pin pnpm to 10.26.2 in action-setup v6 ([#26](https://github.com/Contentrain/studio/pull/26))
- **deploy:** Disable healthcheck for Railway routing debug ([#27](https://github.com/Contentrain/studio/pull/27))
- **db:** Restore Supabase role grants missing from baseline ([#28](https://github.com/Contentrain/studio/pull/28))
- **settings:** Plan display, self-host UX, trunk-based branch model ([#34](https://github.com/Contentrain/studio/pull/34))
- **content:** Align .contentrain billing data with canonical license values ([b9e65cc](https://github.com/Contentrain/studio/commit/b9e65cc))
- **billing:** Resolve self-host detection across UI and server ([87c86ff](https://github.com/Contentrain/studio/commit/87c86ff))
- **ci:** Integration-test compatibility for enterprise + media enforcement ([8152271](https://github.com/Contentrain/studio/commit/8152271))
- **ci:** Production-safe deployment snapshot mutation ([0988b0b](https://github.com/Contentrain/studio/commit/0988b0b))
- **ee:** Surface bridge load failures instead of silent fallback ([eb97b41](https://github.com/Contentrain/studio/commit/eb97b41))
- **github:** Pass workspace id as state to App install url ([9b1cc03](https://github.com/Contentrain/studio/commit/9b1cc03))
- **ee:** Eliminate boot-time race that latched deployment as community ([d23a32e](https://github.com/Contentrain/studio/commit/d23a32e))
- **billing:** Redirect free workspace to checkout instead of alerting ([67b029e](https://github.com/Contentrain/studio/commit/67b029e))
- **github-app:** Reconnect uses POST /api/auth/login, not bare URL ([3fe3f82](https://github.com/Contentrain/studio/commit/3fe3f82))
- **chat:** Remove non-existent status/workspace_id from conversations SELECT ([237a112](https://github.com/Contentrain/studio/commit/237a112))
- **ci:** Wait for e2e port to free between suite spawns ([8f0c096](https://github.com/Contentrain/studio/commit/8f0c096))
- **billing:** Correct Conversation API actor model + usage table ([23631b2](https://github.com/Contentrain/studio/commit/23631b2))
- **chat:** Preserve assistant text blocks across tool iterations ([7d0c35b](https://github.com/Contentrain/studio/commit/7d0c35b))
- **mcp-cloud:** Pass Retry-After as number for h3 typed headers ([cf7b918](https://github.com/Contentrain/studio/commit/cf7b918))
- **chat:** Persist conversation trace rows reliably ([b890b82](https://github.com/Contentrain/studio/commit/b890b82))
- **content:** Validate document slug passed as a separate argument ([011a077](https://github.com/Contentrain/studio/commit/011a077))
- **mcp-cloud:** Exempt /api/mcp from the session auth middleware ([c1ca245](https://github.com/Contentrain/studio/commit/c1ca245))
- **auth:** Exempt forms + conversation API from session middleware ([6199538](https://github.com/Contentrain/studio/commit/6199538))
- **mcp-cloud:** Forward the client Accept header to the loopback MCP server ([4a8750f](https://github.com/Contentrain/studio/commit/4a8750f))

### 💅 Refactors

- **providers:** Adopt @contentrain/mcp RepoProvider surface (Faz S1) ([2059f13](https://github.com/Contentrain/studio/commit/2059f13))
- **content-engine:** Delegate content ops to @contentrain/mcp (Faz S2) ([a91eb78](https://github.com/Contentrain/studio/commit/a91eb78))
- **validation:** Delegate validateContent to @contentrain/mcp (Faz S3) ([9da5de9](https://github.com/Contentrain/studio/commit/9da5de9))
- **serialization:** Drop content-serialization wrapper (Faz S4) ([22f23d0](https://github.com/Contentrain/studio/commit/22f23d0))
- **billing:** Introduce payment provider plugin registry ([7b5dae1](https://github.com/Contentrain/studio/commit/7b5dae1))
- **license:** Derive PLAN_* constants from .contentrain content ([136bbac](https://github.com/Contentrain/studio/commit/136bbac))
- **chat:** Shared history builder with model/plan/source-aware budgets ([2f4e394](https://github.com/Contentrain/studio/commit/2f4e394))

### 📖 Documentation

- Reflect MCP integration + S6 prep in ROADMAP + CLAUDE.md (Faz S8) ([4a69b5e](https://github.com/Contentrain/studio/commit/4a69b5e))
- Mark S6 MCP Cloud shipped (Faz S8 cleanup) ([e72a8cd](https://github.com/Contentrain/studio/commit/e72a8cd))
- **deploy:** Align deployment docs with trunk-based flow ([577012f](https://github.com/Contentrain/studio/commit/577012f))
- **claude:** Clarify account deletion has no outbound email ([a5a2ba9](https://github.com/Contentrain/studio/commit/a5a2ba9))
- **editions:** Align long-form docs with the edition + profile model ([28534b6](https://github.com/Contentrain/studio/commit/28534b6))
- **ee:** Finalize License v1.0 from market-comparative review ([b9baa56](https://github.com/Contentrain/studio/commit/b9baa56))

### 🏡 Chore

- **deps-dev:** Bump @types/node from 25.5.2 to 25.6.0 ([#22](https://github.com/Contentrain/studio/pull/22))
- **deps-dev:** Bump @tailwindcss/vite from 4.2.1 to 4.2.2 ([#21](https://github.com/Contentrain/studio/pull/21))
- **deps-dev:** Bump the testing group with 4 updates ([#19](https://github.com/Contentrain/studio/pull/19))
- **db:** Harden baseline for portability ([#25](https://github.com/Contentrain/studio/pull/25))
- Merge main into feat/github-app-lifecycle-overhaul ([4f9cdd2](https://github.com/Contentrain/studio/commit/4f9cdd2))

### ✅ Tests

- **chat:** Update integration assertion to expect populated assistantText ([4659c05](https://github.com/Contentrain/studio/commit/4659c05))

### ❤️ Contributors

- Contentrain <ai@contentrain.io>
- AHMET BAYHAN BAYRAMOGLU ([@ABB65](https://github.com/ABB65))

## v0.1.0-beta.7

[compare changes](https://github.com/Contentrain/studio/compare/v0.1.0-beta.6...v0.1.0-beta.7)

### 🚀 Enhancements

- **api:** Add CLI integration endpoints for Studio CLI ([5824f89](https://github.com/Contentrain/studio/commit/5824f89))

### 🩹 Fixes

- **content:** Align validation/serialization tests with @contentrain/types ([32af5f0](https://github.com/Contentrain/studio/commit/32af5f0))

### 💅 Refactors

- **content:** Migrate validation and serialization to @contentrain/types ([e554bbe](https://github.com/Contentrain/studio/commit/e554bbe))

### 📖 Documentation

- Update roadmap and CLAUDE.md for CLI integration and overage billing ([1cd6dba](https://github.com/Contentrain/studio/commit/1cd6dba))

### ❤️ Contributors

- Contentrain <ai@contentrain.io>

## v0.1.0-beta.6

[compare changes](https://github.com/Contentrain/studio/compare/v0.1.0-beta.5...v0.1.0-beta.6)

### 🚀 Enhancements

- **billing:** Add overage billing system with usage dashboard ([bd981f1](https://github.com/Contentrain/studio/commit/bd981f1))

### ❤️ Contributors

- Contentrain <ai@contentrain.io>

## v0.1.0-beta.5

[compare changes](https://github.com/Contentrain/studio/compare/v0.1.0-beta.4...v0.1.0-beta.5)

### 🩹 Fixes

- **security:** Atomic plan limit checks and GDPR audit logging gaps ([5df4248](https://github.com/Contentrain/studio/commit/5df4248))

### 📖 Documentation

- Mark resolved deferred items and fix media route test mock ([42a85af](https://github.com/Contentrain/studio/commit/42a85af))

### 🏡 Chore

- **deps:** Bump docker/setup-buildx-action from 3 to 4 ([9c7aa6f](https://github.com/Contentrain/studio/commit/9c7aa6f))
- **deps:** Bump docker/login-action from 3 to 4 ([929c870](https://github.com/Contentrain/studio/commit/929c870))
- **deps:** Bump docker/build-push-action from 6 to 7 ([709cdb4](https://github.com/Contentrain/studio/commit/709cdb4))
- **deps-dev:** Bump the testing group with 4 updates ([e7525b8](https://github.com/Contentrain/studio/commit/e7525b8))
- **deps-dev:** Bump eslint from 10.0.3 to 10.2.0 in the linting group ([054c567](https://github.com/Contentrain/studio/commit/054c567))
- **deps-dev:** Bump tailwindcss from 4.2.1 to 4.2.2 ([3675b9b](https://github.com/Contentrain/studio/commit/3675b9b))
- **deps:** Bump the vue group with 2 updates ([9c9c91b](https://github.com/Contentrain/studio/commit/9c9c91b))
- **deps-dev:** Bump @types/node from 24.12.0 to 25.5.2 ([1eb0958](https://github.com/Contentrain/studio/commit/1eb0958))

### ❤️ Contributors

- Contentrain <ai@contentrain.io>

## v0.1.0-beta.4

[compare changes](https://github.com/Contentrain/studio/compare/v0.1.0-beta.3...v0.1.0-beta.4)

### 🩹 Fixes

- **billing:** Remove per-seat pricing, adopt flat-rate model ([e706bcb](https://github.com/Contentrain/studio/commit/e706bcb))
- **billing:** Align Pro seat limit to 10, remove per-seat remnants ([d2be160](https://github.com/Contentrain/studio/commit/d2be160))
- **webhooks:** Complete all 8 webhook event dispatches and fix test coverage ([c6a36e1](https://github.com/Contentrain/studio/commit/c6a36e1))

### 📖 Documentation

- Add public ROADMAP.md, align deferred items across all docs ([04134b4](https://github.com/Contentrain/studio/commit/04134b4))

### ❤️ Contributors

- Contentrain <ai@contentrain.io>

## v0.1.0-beta.3

[compare changes](https://github.com/Contentrain/studio/compare/v0.1.0-beta.2...v0.1.0-beta.3)

### 🩹 Fixes

- **release:** Include full docker build context ([3dffa99](https://github.com/Contentrain/studio/commit/3dffa99))

### 📖 Documentation

- Align studio open-core positioning ([733ae3e](https://github.com/Contentrain/studio/commit/733ae3e))

### ❤️ Contributors

- Contentrain <ai@contentrain.io>

## v0.1.0-beta.2

[compare changes](https://github.com/Contentrain/studio/compare/v0.1.0-beta.1...v0.1.0-beta.2)

### ✅ Tests

- **e2e:** Stabilize cdn panel rebuild assertion ([ce228f7](https://github.com/Contentrain/studio/commit/ce228f7))

### ❤️ Contributors

- Contentrain <ai@contentrain.io>

## 2ef41eebc54d947b051ffaf395c130b7e190ece0...HEAD

[compare changes](https://github.com/Contentrain/studio/compare/2ef41eebc54d947b051ffaf395c130b7e190ece0...HEAD)

### 🚀 Enhancements

- Add supabase auth provider, api routes, and auth UI ([d6c08d5](https://github.com/Contentrain/studio/commit/d6c08d5))
- Auth UI with contentrain SDK, annon icons, and tailwind 4 theme ([95f3cf3](https://github.com/Contentrain/studio/commit/95f3cf3))
- Add logo assets, favicon, and Radix Vue atom components ([3e65e81](https://github.com/Contentrain/studio/commit/3e65e81))
- Add Nuxt layout system with NuxtImg and workspace three-panel ([8db613a](https://github.com/Contentrain/studio/commit/8db613a))
- Auth guard with redirect, placeholder index page ([ea688b5](https://github.com/Contentrain/studio/commit/ea688b5))
- **auth:** Add auth-marketing Contentrain model and update auth layout ([77b46e3](https://github.com/Contentrain/studio/commit/77b46e3))
- **design:** Add Syne display font for headings and marketing content ([4f1df45](https://github.com/Contentrain/studio/commit/4f1df45))
- **content:** Add error page UI strings ([538cf8a](https://github.com/Contentrain/studio/commit/538cf8a))
- **workspace:** Add workspace hierarchy — User → Workspace → Project ([85c0090](https://github.com/Contentrain/studio/commit/85c0090))
- **ui:** Sidebar-first layout — kill the header, sidebar is everything ([7204796](https://github.com/Contentrain/studio/commit/7204796))
- **git:** Add GitHub App provider with installation flow ([f256aa7](https://github.com/Contentrain/studio/commit/f256aa7))
- **connect:** Add ConnectRepoDialog — no wizard, just a smart dialog ([1e9d1e5](https://github.com/Contentrain/studio/commit/1e9d1e5))
- **ui:** Add project workspace page — chat + context panel placeholders ([13a53fe](https://github.com/Contentrain/studio/commit/13a53fe))
- **ui:** Add EmptyState, Skeleton atoms and NuxtLoadingIndicator ([fb0c286](https://github.com/Contentrain/studio/commit/fb0c286))
- **ui:** Dark/light theme toggle, icon-based empty states, workspace settings ([2e3edb3](https://github.com/Contentrain/studio/commit/2e3edb3))
- **snapshot:** Content snapshot API + context panel with model list ([582cfa7](https://github.com/Contentrain/studio/commit/582cfa7))
- **sidebar:** Show models section when inside a project view ([4704605](https://github.com/Contentrain/studio/commit/4704605))
- **toast:** Add vue-sonner toast notifications + workspace save ([9082432](https://github.com/Contentrain/studio/commit/9082432))
- **content:** Model content browsing + slug editing + sidebar model selection ([7516920](https://github.com/Contentrain/studio/commit/7516920))
- **cache:** IndexedDB snapshot cache + sidebar polish + view transitions ([8e251b5](https://github.com/Contentrain/studio/commit/8e251b5))
- **viewer:** Type-aware content field display in context panel ([5849c6d](https://github.com/Contentrain/studio/commit/5849c6d))
- **viewer:** Support all 4 content kinds — collection, singleton, dictionary, document ([00f36db](https://github.com/Contentrain/studio/commit/00f36db))
- **types:** Integrate @contentrain/types v0.2.0 as shared contract ([2697502](https://github.com/Contentrain/studio/commit/2697502))
- **sidebar:** Domain-grouped model list with kind icons and entry counts ([3060b76](https://github.com/Contentrain/studio/commit/3060b76))
- **sidebar:** Collapsible domain groups + fix project nav semantics ([9f88272](https://github.com/Contentrain/studio/commit/9f88272))
- **viewer:** Markdown preview with Tailwind Typography prose classes ([faffe79](https://github.com/Contentrain/studio/commit/faffe79))
- **viewer:** Render nested objects and array-of-objects in field display ([fa62011](https://github.com/Contentrain/studio/commit/fa62011))
- **i18n:** Locale switcher in context panel header ([38e2e49](https://github.com/Contentrain/studio/commit/38e2e49))
- **git:** Implement all GitProvider write operations ([dc6a20d](https://github.com/Contentrain/studio/commit/dc6a20d))
- **engine:** Add Content Engine — validation, serialization, write path ([ede7a51](https://github.com/Contentrain/studio/commit/ede7a51))
- **chat:** Add database migration, encryption, and Anthropic SDK ([0a91f1b](https://github.com/Contentrain/studio/commit/0a91f1b))
- **chat:** Add AIProvider interface, Anthropic impl, and chat SSE endpoint ([42f9998](https://github.com/Contentrain/studio/commit/42f9998))
- **chat:** Add chat UI — composable, bubbles, tool cards, input, panel ([69cd068](https://github.com/Contentrain/studio/commit/69cd068))
- **init:** Implement project initialization flow (Path B) ([a74ce70](https://github.com/Contentrain/studio/commit/a74ce70))
- **edit:** Inline content editing — click field to edit, save creates branch ([2ac0f62](https://github.com/Contentrain/studio/commit/2ac0f62))
- **branches:** Branch management API + sidebar pending changes ([961efe0](https://github.com/Contentrain/studio/commit/961efe0))
- **chat:** Add live project state to system prompt — prevents agent loops ([668d69a](https://github.com/Contentrain/studio/commit/668d69a))
- **chat:** Add context pin + drag system — share content items with the agent ([f3f1a8f](https://github.com/Contentrain/studio/commit/f3f1a8f))
- **agent:** Comprehensive Contentrain architecture in system prompt ([fd36acc](https://github.com/Contentrain/studio/commit/fd36acc))
- **agent:** Load vocabulary + context.json, fix content_path + i18n:false paths ([5ff5688](https://github.com/Contentrain/studio/commit/5ff5688))
- **ui:** Show vocabulary + project stats in content panel overview ([a39e892](https://github.com/Contentrain/studio/commit/a39e892))
- **ui:** Add Radix Vue tooltips to project stats bar ([872308e](https://github.com/Contentrain/studio/commit/872308e))
- **engine:** Meta files, relation integrity, unique constraint, document support ([8e48c92](https://github.com/Contentrain/studio/commit/8e48c92))
- **engine:** Write context.json on every operation, clean meta on delete ([5db2d6b](https://github.com/Contentrain/studio/commit/5db2d6b))
- Entry status badges + document kind write support ([b7c101a](https://github.com/Contentrain/studio/commit/b7c101a))
- **editor:** Modal-based content editor + CRUD chat prompts ([82ce0d0](https://github.com/Contentrain/studio/commit/82ce0d0))
- Branch diff UI, role-based workflow, and GitHub webhook ([4c1ac2b](https://github.com/Contentrain/studio/commit/4c1ac2b))
- **members:** Workspace and project member management UI ([0c241ff](https://github.com/Contentrain/studio/commit/0c241ff))
- Project settings modal, vocabulary editing, and config API ([fc51890](https://github.com/Contentrain/studio/commit/fc51890))
- **chat:** Project switch reset, avatars, context attach to message ([33f669e](https://github.com/Contentrain/studio/commit/33f669e))
- **chat:** Conversation history, model selection, and API endpoints ([7d5d983](https://github.com/Contentrain/studio/commit/7d5d983))
- **ee:** Enterprise edition structure + license feature flags ([cb28512](https://github.com/Contentrain/studio/commit/cb28512))
- **ee:** Comprehensive plan-based feature gating ([226df36](https://github.com/Contentrain/studio/commit/226df36))
- Rate limiting + BYOA key management UI ([8b9b546](https://github.com/Contentrain/studio/commit/8b9b546))
- Copy_locale tool, branch protection PR fallback, command palette ([cfcadd3](https://github.com/Contentrain/studio/commit/cfcadd3))
- Auto-detect GitHub App installation on tab focus ([0902012](https://github.com/Contentrain/studio/commit/0902012))
- **cdn:** Content delivery core infrastructure ([6bc09c7](https://github.com/Contentrain/studio/commit/6bc09c7))
- **cdn:** Project settings CDN management UI ([e3b6ffa](https://github.com/Contentrain/studio/commit/e3b6ffa))
- **cdn:** Usage metering and per-key rate limiting (EE) ([ae1ea1b](https://github.com/Contentrain/studio/commit/ae1ea1b))
- **cdn:** Real-time build progress via SSE ([acc9615](https://github.com/Contentrain/studio/commit/acc9615))
- **ux:** Plan badge on workspace switcher + session persistence ([eb27d6e](https://github.com/Contentrain/studio/commit/eb27d6e))
- Comprehensive command palette with search, commands, and recents ([60985f2](https://github.com/Contentrain/studio/commit/60985f2))
- Content publish workflow + CDN status filtering ([4fb88d9](https://github.com/Contentrain/studio/commit/4fb88d9))
- **ui:** Clickable publish/unpublish status badge in collections ([367038e](https://github.com/Contentrain/studio/commit/367038e))
- Add diff-based stale object cleanup to CDN build pipeline ([c0aa0bd](https://github.com/Contentrain/studio/commit/c0aa0bd))
- Add boot-time config validation via Nitro plugin ([b793365](https://github.com/Contentrain/studio/commit/b793365))
- Add starter kit templates and show repo name without owner prefix ([c845722](https://github.com/Contentrain/studio/commit/c845722))
- Media management infrastructure — provider, migration, variants, helpers ([12dba75](https://github.com/Contentrain/studio/commit/12dba75))
- Media processing pipeline — sharp optimizer, variants, blurhash ([1e87efb](https://github.com/Contentrain/studio/commit/1e87efb))
- Media API routes — upload, list, CRUD, URL import, bulk ops ([43ac6df](https://github.com/Contentrain/studio/commit/43ac6df))
- Media agent tools — search, upload from URL, get metadata ([d400c42](https://github.com/Contentrain/studio/commit/d400c42))
- Asset manager UI — composable, card, uploader, detail, grid panel ([b6977ff](https://github.com/Contentrain/studio/commit/b6977ff))
- Content field media integration — picker and thumbnail preview ([2dcbc19](https://github.com/Contentrain/studio/commit/2dcbc19))
- Cdn media manifest, endpoint media serving, usage tracking ([0283d26](https://github.com/Contentrain/studio/commit/0283d26))
- Add media UI string dictionary entries (37 keys) ([328115c](https://github.com/Contentrain/studio/commit/328115c))
- Full-screen asset manager modal, fix card/detail preview ([328b2e0](https://github.com/Contentrain/studio/commit/328b2e0))
- Modern upload UX with XHR progress bar in drag-drop zone ([82c9234](https://github.com/Contentrain/studio/commit/82c9234))
- Integrate media assets into chat context pin system ([27fee9a](https://github.com/Contentrain/studio/commit/27fee9a))
- Add empty state illustrations, GitHub installation checks, and Pro CTAs ([d8f63aa](https://github.com/Contentrain/studio/commit/d8f63aa))
- Revise plan structure — usage-based pricing, unlimited workspaces ([8bce531](https://github.com/Contentrain/studio/commit/8bce531))
- Finalize pricing strategy — platform fee + AI credits + usage ([bf87437](https://github.com/Contentrain/studio/commit/bf87437))
- Add workspace and project deletion with type-to-confirm dialog ([3a0a0d3](https://github.com/Contentrain/studio/commit/3a0a0d3))
- Add server-side Content Brain cache with tree SHA delta detection ([f5f34a4](https://github.com/Contentrain/studio/commit/f5f34a4))
- Add brain/sync endpoint — unified content sync with delta detection ([7fca3c4](https://github.com/Contentrain/studio/commit/7fca3c4))
- Add Content Brain Web Worker with IndexedDB + FlexSearch ([72e8f9f](https://github.com/Contentrain/studio/commit/72e8f9f))
- Integrate brain cache into chat agent with brain_query and brain_search tools ([29bbbf3](https://github.com/Contentrain/studio/commit/29bbbf3))
- Content brain — agent integration, sync endpoint, client worker ([eea8673](https://github.com/Contentrain/studio/commit/eea8673))
- Add useContentBrain composable — Worker bridge + reactive state ([213741d](https://github.com/Contentrain/studio/commit/213741d))
- Convert useSnapshot + useModelContent to Brain adapters ([32c37c4](https://github.com/Contentrain/studio/commit/32c37c4))
- Rich content index + brain_analyze tool — full project awareness ([2172499](https://github.com/Contentrain/studio/commit/2172499))
- Plan-aware agent — CDN, media, API guidance per tier ([7617598](https://github.com/Contentrain/studio/commit/7617598))
- Rich plan-gated error messages + upgrade guidance rules ([c67c692](https://github.com/Contentrain/studio/commit/c67c692))
- Create content models for agent prompts, messages, and errors ([75d3e07](https://github.com/Contentrain/studio/commit/75d3e07))
- Server-side content string reader for agent/error dictionaries ([26dad43](https://github.com/Contentrain/studio/commit/26dad43))
- Add schema validation + project health dashboard ([0003729](https://github.com/Contentrain/studio/commit/0003729))
- Overhaul invitation system with EmailProvider, auto-accept, and resend ([f77b142](https://github.com/Contentrain/studio/commit/f77b142))
- Add branded magic-link and confirmation email templates ([916d3fa](https://github.com/Contentrain/studio/commit/916d3fa))
- Add forms & submissions — content-in via public form endpoints ([841e274](https://github.com/Contentrain/studio/commit/841e274))
- Add forms UI — submission list, detail modal, content panel tabs ([a5d5ce6](https://github.com/Contentrain/studio/commit/a5d5ce6))
- Add Conversation API + Webhook Outbound (Business+) ([1de3989](https://github.com/Contentrain/studio/commit/1de3989))
- Add UI for Conversation API keys + Webhooks in project settings ([f88aaf6](https://github.com/Contentrain/studio/commit/f88aaf6))
- **ui:** Add context pin, drag-drop, and edit modal to document content view ([1e341a5](https://github.com/Contentrain/studio/commit/1e341a5))
- **ui:** Expand command palette with 22 new commands and refactor into 3 files ([13354e7](https://github.com/Contentrain/studio/commit/13354e7))
- Add profile/account settings page with display name editing and account deletion ([df74c8e](https://github.com/Contentrain/studio/commit/df74c8e))
- Add workspace ownership transfer, avatar upload, and server-persisted theme ([bd41dd9](https://github.com/Contentrain/studio/commit/bd41dd9))
- **forms:** Add FormConfigSection UI and model PATCH endpoint ([52c1343](https://github.com/Contentrain/studio/commit/52c1343))
- Implement plan/package system with trial, Stripe billing, and pricing UI ([f559140](https://github.com/Contentrain/studio/commit/f559140))
- Implement billing system with free tier, Stripe trial, and subscription lifecycle ([45c698f](https://github.com/Contentrain/studio/commit/45c698f))
- **ui:** Add mobile responsive layout with sidebar drawer and tab navigation ([97a8118](https://github.com/Contentrain/studio/commit/97a8118))
- Add GDPR audit logging for destructive operations ([2bba363](https://github.com/Contentrain/studio/commit/2bba363))
- **content:** Add email-templates collection model with Contentrain SDK ([1a17c3e](https://github.com/Contentrain/studio/commit/1a17c3e))
- **webhooks:** Add DLQ email alert for permanently failed deliveries ([38790e7](https://github.com/Contentrain/studio/commit/38790e7))
- **branches:** Add branch health monitoring and auto-cleanup ([03bf3d5](https://github.com/Contentrain/studio/commit/03bf3d5))
- **infra:** Add Redis rate limiting and Docker deployment ([eda7b8a](https://github.com/Contentrain/studio/commit/eda7b8a))

### 🔥 Performance

- **cache:** Add model content caching — memory + IndexedDB ([ecf6867](https://github.com/Contentrain/studio/commit/ecf6867))

### 🩹 Fixes

- Color system to match old CMS tokens, remove surface, add optimizeDeps ([9a02ceb](https://github.com/Contentrain/studio/commit/9a02ceb))
- Replace red-* with danger-* in error messages ([abc97f8](https://github.com/Contentrain/studio/commit/abc97f8))
- **auth:** Fix dark mode panel colors and illustration layout ([1ac7f27](https://github.com/Contentrain/studio/commit/1ac7f27))
- **auth:** Illustration fills right panel, text pinned to bottom ([84d1cef](https://github.com/Contentrain/studio/commit/84d1cef))
- **auth:** Flex-col layout for right panel, illustration and text naturally stacked ([eaa7b67](https://github.com/Contentrain/studio/commit/eaa7b67))
- **auth:** Add min-h-0 to flex-1 illustration container to prevent overflow ([1aacc10](https://github.com/Contentrain/studio/commit/1aacc10))
- **auth:** Sticky h-screen right panel prevents scroll; add email icon to EmailButton ([0f28b29](https://github.com/Contentrain/studio/commit/0f28b29))
- **ui:** Email icon size and alignment — size-5 block to match provider SVGs ([de84f2c](https://github.com/Contentrain/studio/commit/de84f2c))
- **illustration:** Crop viewBox to actual content bounds (63 215 892 594) ([5b67716](https://github.com/Contentrain/studio/commit/5b67716))
- **illustration:** Tighter viewBox crop — y ends at 734 instead of 809 ([f2a71b2](https://github.com/Contentrain/studio/commit/f2a71b2))
- **a11y:** Global cursor-pointer, focus-visible ring, and explicit button type ([fa0832e](https://github.com/Contentrain/studio/commit/fa0832e))
- **i18n:** Replace all hardcoded strings with Contentrain dictionary keys ([6e75320](https://github.com/Contentrain/studio/commit/6e75320))
- **rls:** Resolve infinite recursion in workspace_members policies ([4320165](https://github.com/Contentrain/studio/commit/4320165))
- Resolve RLS recursion, hydration mismatch, and missing routes ([e8dc18c](https://github.com/Contentrain/studio/commit/e8dc18c))
- **ui:** Sidebar logo auto color — dark mode white, light mode colored ([b35ee7e](https://github.com/Contentrain/studio/commit/b35ee7e))
- **toast:** Resolve TypeScript 'possibly undefined' errors in ToastProvider ([e86a56c](https://github.com/Contentrain/studio/commit/e86a56c))
- **slug:** Use slugify library for proper Unicode transliteration ([dac6aca](https://github.com/Contentrain/studio/commit/dac6aca))
- Sidebar layout stability, mobile header, auth security, error pages ([9d8c0a3](https://github.com/Contentrain/studio/commit/9d8c0a3))
- **viewer:** Gray-matter parser, HTML strip, kind icons, document path fix ([5172b35](https://github.com/Contentrain/studio/commit/5172b35))
- **viewer:** Use kind instead of type in context panel, fix TS nullable errors ([f4945e3](https://github.com/Contentrain/studio/commit/f4945e3))
- **sidebar:** Remove workspace initial avatar — redundant with logo above ([91dd05b](https://github.com/Contentrain/studio/commit/91dd05b))
- Model content loads on page refresh with ?model= query param ([9d353e6](https://github.com/Contentrain/studio/commit/9d353e6))
- **i18n:** Replace hardcoded strings with dictionary keys + sanitize v-html ([f4354d1](https://github.com/Contentrain/studio/commit/f4354d1))
- **viewer:** Guard collection view against non-object entries ([b9042bc](https://github.com/Contentrain/studio/commit/b9042bc))
- **chat:** Correct model ID and robust error handling in SSE stream ([96975c6](https://github.com/Contentrain/studio/commit/96975c6))
- **chat:** Move push calls after send() to prevent SSE deadlock ([877ec89](https://github.com/Contentrain/studio/commit/877ec89))
- **chat:** Catch tool execution errors — return error to agent instead of crashing ([3f54f61](https://github.com/Contentrain/studio/commit/3f54f61))
- **chat:** Fix tool continuation — ensure input is object, fix message structure ([666ef60](https://github.com/Contentrain/studio/commit/666ef60))
- **chat:** Use sonnet 4.6 as default model for all tiers ([343dc17](https://github.com/Contentrain/studio/commit/343dc17))
- **chat:** Correct model ID — claude-sonnet-4-20250514 (not 4-6) ([281c5ec](https://github.com/Contentrain/studio/commit/281c5ec))
- **cache:** Invalidate model content cache after chat content changes ([6b59a31](https://github.com/Contentrain/studio/commit/6b59a31))
- **chat:** Remove product marketing from system prompt — concise, project-focused ([2b57ca9](https://github.com/Contentrain/studio/commit/2b57ca9))
- **chat:** Restore userEmail parameter — was incorrectly prefixed as unused ([9d75918](https://github.com/Contentrain/studio/commit/9d75918))
- **chat:** Derive project status from snapshot — show correct empty state for initialized projects ([9f374f1](https://github.com/Contentrain/studio/commit/9f374f1))
- **atoms:** Show selected value in FormSelect via SelectItemText, refine sm size ([fbd0db1](https://github.com/Contentrain/studio/commit/fbd0db1))
- **engine:** Normalize array content to object-map — prevent duplicate entries ([b5839c3](https://github.com/Contentrain/studio/commit/b5839c3))
- **chat:** Use correct cross icon for chip remove, improve button visibility ([1418306](https://github.com/Contentrain/studio/commit/1418306))
- **engine:** Merge-based save — prevent field loss and entry duplication ([ac9be1a](https://github.com/Contentrain/studio/commit/ac9be1a))
- **chat:** Improve context chip dark mode colors ([7ee33ba](https://github.com/Contentrain/studio/commit/7ee33ba))
- **types:** Resolve TypeScript errors in editor and model list components ([0eb8b1f](https://github.com/Contentrain/studio/commit/0eb8b1f))
- Resolve typecheck errors in content engine and serialization ([3899bde](https://github.com/Contentrain/studio/commit/3899bde))
- **ci:** Add packageManager field for pnpm/action-setup@v4 ([7bfaddb](https://github.com/Contentrain/studio/commit/7bfaddb))
- **ci:** Generate contentrain client before build ([f1be599](https://github.com/Contentrain/studio/commit/f1be599))
- **i18n:** Replace remaining hardcoded strings with dictionary keys ([c84d877](https://github.com/Contentrain/studio/commit/c84d877))
- **settings:** Replace free-text locale input with searchable ISO 639-1 picker ([280030f](https://github.com/Contentrain/studio/commit/280030f))
- Add vocabulary to ChatUIContext panelState type ([230aaa7](https://github.com/Contentrain/studio/commit/230aaa7))
- **settings:** Locale search matches by language name and code ([1bd7533](https://github.com/Contentrain/studio/commit/1bd7533))
- **settings:** Locale combobox now filters by name and code ([15aa054](https://github.com/Contentrain/studio/commit/15aa054))
- Resolve normalizeContentRoot import and bad icon names ([7ed36f6](https://github.com/Contentrain/studio/commit/7ed36f6))
- **ui:** Add consistent skeleton loading to all three panels ([336163e](https://github.com/Contentrain/studio/commit/336163e))
- **ui:** Show skeletons during initial page load, not just active fetch ([4264d95](https://github.com/Contentrain/studio/commit/4264d95))
- **ui:** Enforce Syne display font via HeadingText for all headings ([a1e2c02](https://github.com/Contentrain/studio/commit/a1e2c02))
- **ee:** Complete plan gating — limits, UI, hardcoded checks ([1841a87](https://github.com/Contentrain/studio/commit/1841a87))
- Code review fixes + documentation updates ([323440d](https://github.com/Contentrain/studio/commit/323440d))
- Replace non-existent annon--refresh with annon--arrow-swap ([e1cee5c](https://github.com/Contentrain/studio/commit/e1cee5c))
- Make config prop optional in ProjectSettingsModal ([cfb0f00](https://github.com/Contentrain/studio/commit/cfb0f00))
- **cdn:** Inline R2 provider to fix Nitro dynamic import issue ([2bc627c](https://github.com/Contentrain/studio/commit/2bc627c))
- **cdn:** Use static ESM import for S3 SDK (Nitro has no require) ([7231e8a](https://github.com/Contentrain/studio/commit/7231e8a))
- **cdn:** Add error detail to build record creation failure ([5b3cf2d](https://github.com/Contentrain/studio/commit/5b3cf2d))
- **cdn:** Add INSERT and UPDATE RLS policies for cdn_builds ([d6a6044](https://github.com/Contentrain/studio/commit/d6a6044))
- **cdn:** Reload CDN panel data on mount and project change ([1f85365](https://github.com/Contentrain/studio/commit/1f85365))
- **cdn:** Include all content in CDN build (defer status filtering to Phase 6) ([dd97377](https://github.com/Contentrain/studio/commit/dd97377))
- **cdn:** Resolve variable name collision in builder (modelIndex) ([949ac5b](https://github.com/Contentrain/studio/commit/949ac5b))
- **cdn:** Document builder handles content_path override and non-i18n flat files ([1e21711](https://github.com/Contentrain/studio/commit/1e21711))
- **cdn:** Security review fixes — rate limiting, role checks, HTML sanitization ([8400857](https://github.com/Contentrain/studio/commit/8400857))
- **security:** Critical review findings — auth, permissions, data integrity ([2fb0689](https://github.com/Contentrain/studio/commit/2fb0689))
- Path resolution, validation, and CDN enforcement ([a8ebcc0](https://github.com/Contentrain/studio/commit/a8ebcc0))
- **auth:** Add OAuth state token for CSRF protection ([ea66651](https://github.com/Contentrain/studio/commit/ea66651))
- Snapshot path resolution, member RLS, and invite state ([0e6344c](https://github.com/Contentrain/studio/commit/0e6344c))
- Deep review round 2 — branch scope, seat limits, history order, secrets ([bf128cf](https://github.com/Contentrain/studio/commit/bf128cf))
- **cdn:** Use named Marked import instead of marked.Marked ([c51ef70](https://github.com/Contentrain/studio/commit/c51ef70))
- **auth:** Make OAuth state validation truly optional for backward compat ([fb4c2a3](https://github.com/Contentrain/studio/commit/fb4c2a3))
- **auth:** Switch OAuth state to log-only mode for debugging ([821f3b2](https://github.com/Contentrain/studio/commit/821f3b2))
- **auth:** Don't crash on missing session secret, log warning instead ([6dc44c0](https://github.com/Contentrain/studio/commit/6dc44c0))
- **auth:** Handle corrupted session cookie gracefully ([422b80b](https://github.com/Contentrain/studio/commit/422b80b))
- **rls:** Rewrite workspace_members policies to eliminate recursion ([9faf67e](https://github.com/Contentrain/studio/commit/9faf67e))
- **rls:** Eliminate cross-table recursion in workspaces + workspace_members ([6d98cad](https://github.com/Contentrain/studio/commit/6d98cad))
- Connect sidebar Search button to command palette via keyboard event ([b954b03](https://github.com/Contentrain/studio/commit/b954b03))
- Use shared composable for command palette open state ([455de2d](https://github.com/Contentrain/studio/commit/455de2d))
- Command palette TS errors (keywords type, clearChat, implicit any) ([0f224b3](https://github.com/Contentrain/studio/commit/0f224b3))
- **cdn:** Load panel data when workspace becomes available ([6c2f1e7](https://github.com/Contentrain/studio/commit/6c2f1e7))
- **security:** Verify project belongs to workspace in member listing ([ae850b7](https://github.com/Contentrain/studio/commit/ae850b7))
- **security:** Enforce model-scoped access on reads and chat tools ([e211521](https://github.com/Contentrain/studio/commit/e211521))
- **security:** Enforce contentrain/ prefix on all branch operations ([4ebe46d](https://github.com/Contentrain/studio/commit/4ebe46d))
- **security:** Scope conversation routes to projectId ([ef53081](https://github.com/Contentrain/studio/commit/ef53081))
- Config and vocabulary use engine.mergeBranch for PR fallback ([d300171](https://github.com/Contentrain/studio/commit/d300171))
- Reload settings data on workspace slug change ([2d5e697](https://github.com/Contentrain/studio/commit/2d5e697))
- **a11y:** Add switch semantics and button labels ([105e8b9](https://github.com/Contentrain/studio/commit/105e8b9))
- **security:** Validate github installation binding ([c12ae98](https://github.com/Contentrain/studio/commit/c12ae98))
- Project visibility — member sees only assigned projects ([ef953f4](https://github.com/Contentrain/studio/commit/ef953f4))
- **auth:** Don't append state to Supabase OAuth URL ([f612efc](https://github.com/Contentrain/studio/commit/f612efc))
- **auth:** Remove explicit GitHub scopes, let Supabase handle defaults ([9f159c8](https://github.com/Contentrain/studio/commit/9f159c8))
- Make supabase reset migration safe on empty db ([b5e1cd8](https://github.com/Contentrain/studio/commit/b5e1cd8))
- Use manual URL in GitHub App provider to avoid Octokit path encoding ([3efafcc](https://github.com/Contentrain/studio/commit/3efafcc))
- Auth error display, document meta loading, and e2e browser setup ([c395689](https://github.com/Contentrain/studio/commit/c395689))
- Resolve SPA state leak on project/workspace navigation ([11d85f7](https://github.com/Contentrain/studio/commit/11d85f7))
- Improve SPA navigation watcher robustness ([cce9cf6](https://github.com/Contentrain/studio/commit/cce9cf6))
- **a11y:** Add aria-label to ContentModelList icon buttons ([fb444f1](https://github.com/Contentrain/studio/commit/fb444f1))
- Replace require() with static import for media provider in ESM ([ee79ce5](https://github.com/Contentrain/studio/commit/ee79ce5))
- Use non-empty value for Radix Select 'all types' filter option ([a2339fd](https://github.com/Contentrain/studio/commit/a2339fd))
- Initialize media type filter as 'all' to fix empty select display ([8266788](https://github.com/Contentrain/studio/commit/8266788))
- Add pro plan upgrade nudge to asset manager, fix select state ([5fece21](https://github.com/Contentrain/studio/commit/5fece21))
- Simplify sidebar asset panel, move detail to modal only ([812bc49](https://github.com/Contentrain/studio/commit/812bc49))
- Add preview proxy endpoint, fix expand icon, show image previews ([465dafc](https://github.com/Contentrain/studio/commit/465dafc))
- Replace inline SVG with annon--maximize icon for expand button ([8d78f20](https://github.com/Contentrain/studio/commit/8d78f20))
- Improve empty state copy for onboarding and standardize Asset Manager Pro CTA ([297007b](https://github.com/Contentrain/studio/commit/297007b))
- **a11y:** Focus rings, reduced motion, transition performance, and form attributes ([c8300d2](https://github.com/Contentrain/studio/commit/c8300d2))
- Replace hardcoded GitHub SVG with annon icon in settings fallback avatar ([5777bc6](https://github.com/Contentrain/studio/commit/5777bc6))
- Replace $t with useContent().t() in ConfirmDeleteDialog ([a9d71a8](https://github.com/Contentrain/studio/commit/a9d71a8))
- Brain cache — model name fallback, content summary race condition ([b02569c](https://github.com/Contentrain/studio/commit/b02569c))
- Worker URL path + diagnostic logging in brain composable ([dedad41](https://github.com/Contentrain/studio/commit/dedad41))
- Restore missing config assignment in brain sync ([e543c7c](https://github.com/Contentrain/studio/commit/e543c7c))
- Add in-memory content store for instant queryContent ([d0516ee](https://github.com/Contentrain/studio/commit/d0516ee))
- Use Vite ?worker import for proper Worker instantiation ([17b356d](https://github.com/Contentrain/studio/commit/17b356d))
- Restrict treeSha hash to .contentrain/ files only ([6513ffc](https://github.com/Contentrain/studio/commit/6513ffc))
- Agent should save external image URLs directly, not upload_media ([9d46ba8](https://github.com/Contentrain/studio/commit/9d46ba8))
- **test:** Stub agentPrompt global in agent-system-prompt test ([f0afef4](https://github.com/Contentrain/studio/commit/f0afef4))
- **test:** Adapt unit tests for i18n error messages and stub content-string globals ([ebe36b3](https://github.com/Contentrain/studio/commit/ebe36b3))
- Resolve all TypeScript errors across server and client ([a870e13](https://github.com/Contentrain/studio/commit/a870e13))
- Add sidebar health dot and missing dictionary keys ([7654ed0](https://github.com/Contentrain/studio/commit/7654ed0))
- **ui:** Redesign health dashboard and sidebar indicator ([025a189](https://github.com/Contentrain/studio/commit/025a189))
- Remove all type assertion hacks (as any) from UI components ([732fe36](https://github.com/Contentrain/studio/commit/732fe36))
- **security:** Harden forms endpoints — 9 critical issues resolved ([b31bbb1](https://github.com/Contentrain/studio/commit/b31bbb1))
- **security:** Resolve remaining forms audit findings ([650e09f](https://github.com/Contentrain/studio/commit/650e09f))
- Read content from contentrain SSOT branch + sync main→contentrain ([b27387a](https://github.com/Contentrain/studio/commit/b27387a))
- **security:** Enforce workspace-scoped limits and bulk operations ([aa2cad9](https://github.com/Contentrain/studio/commit/aa2cad9))
- Ensure contentrain branch exists before reading from it ([e945d02](https://github.com/Contentrain/studio/commit/e945d02))
- 3 scenario-audit bugs — migration safety, REST auto-merge, cache invalidation ([5a31d9c](https://github.com/Contentrain/studio/commit/5a31d9c))
- Resolve context.json merge conflict from MCP operations ([5470f2c](https://github.com/Contentrain/studio/commit/5470f2c))
- Resolve context.json merge conflict ([5c41c46](https://github.com/Contentrain/studio/commit/5c41c46))
- Resolve props before initialization error in ContentPanel ([2747102](https://github.com/Contentrain/studio/commit/2747102))
- Use correct annon--cross icon in SchemaWarningBanner ([571ff62](https://github.com/Contentrain/studio/commit/571ff62))
- Redirect to valid workspace when project/workspace not found ([da89c76](https://github.com/Contentrain/studio/commit/da89c76))
- **security:** Harden Conversation API + Webhook system — audit fixes ([176376c](https://github.com/Contentrain/studio/commit/176376c))
- **security:** Comprehensive audit — 30+ P1/P2 fixes across auth, RLS, API, media, CDN ([7ada60c](https://github.com/Contentrain/studio/commit/7ada60c))
- **security:** Close remaining audit gaps — project-member boundary, schema, CI, tests ([2241e9b](https://github.com/Contentrain/studio/commit/2241e9b))
- **icons:** Replace missing annon icon names with valid alternatives ([16347b9](https://github.com/Contentrain/studio/commit/16347b9))
- **ui:** Replace native confirm with Radix AlertDialog in content edit modal ([9408220](https://github.com/Contentrain/studio/commit/9408220))
- **ui:** Polish CommandPalette and finalize ProjectSettingsModal ([d8ca265](https://github.com/Contentrain/studio/commit/d8ca265))
- Update command palette icons and fix project context query ([330557b](https://github.com/Contentrain/studio/commit/330557b))
- **forms:** Complete forms system — auto-approve, plan limits, approve→entry ([02db65e](https://github.com/Contentrain/studio/commit/02db65e))
- **i18n:** Replace hardcoded toast strings in useMembers with t() keys ([6287fc1](https://github.com/Contentrain/studio/commit/6287fc1))
- **test:** Add getProjectById mock to db.test.ts ([5c7e746](https://github.com/Contentrain/studio/commit/5c7e746))
- **test:** Add getProfile mock to auth-routes integration test ([a28e7b2](https://github.com/Contentrain/studio/commit/a28e7b2))
- **ui:** Correct invalid annon icon names in FormConfigSection ([2c0e9bb](https://github.com/Contentrain/studio/commit/2c0e9bb))
- **test:** Update use-members test for t() localized toast messages ([bc81757](https://github.com/Contentrain/studio/commit/bc81757))
- **test:** Update RLS seed data plan from 'team' to 'pro' ([ba3de87](https://github.com/Contentrain/studio/commit/ba3de87))
- **billing:** Resolve 5 P1 issues from security review ([d247dee](https://github.com/Contentrain/studio/commit/d247dee))
- **billing:** Standardize plan data via Contentrain, remove hardcoded strings ([bed73ef](https://github.com/Contentrain/studio/commit/bed73ef))
- Atomic monthly limit checks to prevent race conditions ([b55bfb5](https://github.com/Contentrain/studio/commit/b55bfb5))
- Resolve typecheck errors in WorkspaceSwitcher and PlanSelectionModal ([7b48a46](https://github.com/Contentrain/studio/commit/7b48a46))
- Resolve all typecheck errors, test failures, and CI E2E boot crash ([461d1be](https://github.com/Contentrain/studio/commit/461d1be))
- **ci:** Use project playwright-core for browser install and add Supabase env to all E2E setups ([6715ec7](https://github.com/Contentrain/studio/commit/6715ec7))
- **security:** Resolve P1 authz bypass and hardening across 7 findings ([c177763](https://github.com/Contentrain/studio/commit/c177763))
- Sanitize all API error messages shown to users ([063a844](https://github.com/Contentrain/studio/commit/063a844))

### 💅 Refactors

- **auth:** Remove client-side Supabase, implement adapter-compliant auth ([1c37894](https://github.com/Contentrain/studio/commit/1c37894))
- **auth:** Provider-agnostic session layer with encrypted cookies ([d72272e](https://github.com/Contentrain/studio/commit/d72272e))
- **atoms:** Replace GhostButton with BaseButton — 4 variants, fixed alignment ([5298f30](https://github.com/Contentrain/studio/commit/5298f30))
- **ui:** Standardize all loading and empty states ([9684322](https://github.com/Contentrain/studio/commit/9684322))
- **toast:** Replace vue-sonner with Radix Vue Toast — zero extra deps ([0594526](https://github.com/Contentrain/studio/commit/0594526))
- **sidebar:** Merge logo into workspace switcher, clean layout ([c16d12e](https://github.com/Contentrain/studio/commit/c16d12e))
- **sidebar:** Restore STUDIO brand mark, compact project header ([ef0719d](https://github.com/Contentrain/studio/commit/ef0719d))
- **nav:** Merge workspace + project into unified navigation component ([346d6b0](https://github.com/Contentrain/studio/commit/346d6b0))
- **atoms:** Extract SectionLabel, IconButton, SidebarItem from repeated patterns ([5c6618d](https://github.com/Contentrain/studio/commit/5c6618d))
- **viewer:** Schema-aware field rendering — no hardcoded field names ([3afbd48](https://github.com/Contentrain/studio/commit/3afbd48))
- **viewer:** Extract content panel into 6 focused organisms ([c5626a8](https://github.com/Contentrain/studio/commit/c5626a8))
- **chat:** Optimize cost + reliability — 6 critical fixes ([7d478f8](https://github.com/Contentrain/studio/commit/7d478f8))
- **atoms:** Replace raw HTML with Radix Vue primitives + atoms ([3b331c6](https://github.com/Contentrain/studio/commit/3b331c6))
- **components:** Replace remaining raw inputs and buttons with atoms ([64de113](https://github.com/Contentrain/studio/commit/64de113))
- **chat:** Bounded task executor — state machine, context, intent, workflow-aware merge ([11b7f42](https://github.com/Contentrain/studio/commit/11b7f42))
- **vocabulary:** Move from inline overview to sidebar + dedicated panel ([b0f0682](https://github.com/Contentrain/studio/commit/b0f0682))
- **cdn:** Move CDN management from modal to sidebar + content panel ([74d0aad](https://github.com/Contentrain/studio/commit/74d0aad))
- **auth:** Move state management into AuthProvider ([e096548](https://github.com/Contentrain/studio/commit/e096548))
- Remove dead import.meta.server guards after SPA switch ([0dc2b25](https://github.com/Contentrain/studio/commit/0dc2b25))
- Use typed InjectionKey for ContentPanel provide/inject ([e9c08a1](https://github.com/Contentrain/studio/commit/e9c08a1))
- Remove old content endpoints and fallbacks — brain is single source ([8c5c630](https://github.com/Contentrain/studio/commit/8c5c630))
- Replace hardcoded agent prompts with content dictionary ([102661b](https://github.com/Contentrain/studio/commit/102661b))
- Replace hardcoded tool errors with error-messages dictionary ([ac8b246](https://github.com/Contentrain/studio/commit/ac8b246))
- Replace all server-side hardcoded strings with content dictionary SDK ([74da5e9](https://github.com/Contentrain/studio/commit/74da5e9))
- Migrate branch naming to cr/ prefix + SSOT content branch ([69c8bcb](https://github.com/Contentrain/studio/commit/69c8bcb))
- Harden provider and enterprise boundaries ([d7a671e](https://github.com/Contentrain/studio/commit/d7a671e))
- Split content-engine into focused modules ([5033584](https://github.com/Contentrain/studio/commit/5033584))
- **ui:** Extract workspace settings tabs into organism panels ([55dc2f2](https://github.com/Contentrain/studio/commit/55dc2f2))
- **ui:** Extract ContentVocabularyView and ContentStatsBar from ContentPanel ([3eda930](https://github.com/Contentrain/studio/commit/3eda930))
- **ui:** Redesign ProjectSettingsModal with visual hierarchy and CTA compliance ([e2c9137](https://github.com/Contentrain/studio/commit/e2c9137))
- Complete DatabaseProvider abstraction (Faz 0-3) ([ba75732](https://github.com/Contentrain/studio/commit/ba75732))
- Complete provider abstraction — zero Supabase leaks (Faz 4-5) ([cd27349](https://github.com/Contentrain/studio/commit/cd27349))
- **ee:** Align EE layer with starter/pro/enterprise plan structure ([f6a3758](https://github.com/Contentrain/studio/commit/f6a3758))
- Parametrize hardcoded plan prices and limits in dictionary strings ([24b02f6](https://github.com/Contentrain/studio/commit/24b02f6))
- **cache:** Migrate branch health cache to Redis with in-memory fallback ([0b10634](https://github.com/Contentrain/studio/commit/0b10634))

### 📖 Documentation

- Remove templates layer from component architecture ([78823c2](https://github.com/Contentrain/studio/commit/78823c2))
- Update review findings with resolved items and phase assignments ([405f0dc](https://github.com/Contentrain/studio/commit/405f0dc))
- Re-verify all review findings against current codebase ([a391419](https://github.com/Contentrain/studio/commit/a391419))
- Update phase status — Phase 3 completed, deferred items resolved ([bb73ed3](https://github.com/Contentrain/studio/commit/bb73ed3))
- Update CLAUDE.md — Phase 4 completed, roadmap added ([f35677c](https://github.com/Contentrain/studio/commit/f35677c))
- Align all documents — clean IDEAS, update roadmap, mark phases ([30a1016](https://github.com/Contentrain/studio/commit/30a1016))
- Update CLAUDE.md with git-architecture v2 references ([808a843](https://github.com/Contentrain/studio/commit/808a843))
- Update CLAUDE.md with current project state and verified deferred items ([d3fba9b](https://github.com/Contentrain/studio/commit/d3fba9b))
- Remove resolved profile items from deferred TODOs ([4255199](https://github.com/Contentrain/studio/commit/4255199))
- Add open source governance suite ([354b707](https://github.com/Contentrain/studio/commit/354b707))
- Rewrite readme and deployment guides ([7713d60](https://github.com/Contentrain/studio/commit/7713d60))

### 🏡 Chore

- Add eslint with stylistic, lint-staged, editorconfig, and agent skills ([18d041c](https://github.com/Contentrain/studio/commit/18d041c))
- Add eslint with stylistic, lint-staged, editorconfig, and agent skills ([1a6416b](https://github.com/Contentrain/studio/commit/1a6416b))
- Contentrain context after model creation ([a3e5dc2](https://github.com/Contentrain/studio/commit/a3e5dc2))
- Add tailwind 4 theme and contentrain SDK setup ([1e872aa](https://github.com/Contentrain/studio/commit/1e872aa))
- **contentrain:** Update context after auth-marketing model creation ([b3d71b1](https://github.com/Contentrain/studio/commit/b3d71b1))
- Gitignore fix ([083cf28](https://github.com/Contentrain/studio/commit/083cf28))
- Add webhook secret to .env.example ([ce38d56](https://github.com/Contentrain/studio/commit/ce38d56))
- Remove unused stub page and empty templates directory ([68345ed](https://github.com/Contentrain/studio/commit/68345ed))
- Add R2 CDN credentials to .env.example ([7789aaa](https://github.com/Contentrain/studio/commit/7789aaa))
- Update contentrain packages to latest ([dbd2003](https://github.com/Contentrain/studio/commit/dbd2003))
- Remove @contentrain/mcp from project deps (globally installed) ([434fc41](https://github.com/Contentrain/studio/commit/434fc41))
- Untrack generated contentrain client (already gitignored) ([7e874c4](https://github.com/Contentrain/studio/commit/7e874c4))
- Auto-commit contentrain model and content changes ([2b239ec](https://github.com/Contentrain/studio/commit/2b239ec))
- Auto-commit agent-messages model ([aecbe66](https://github.com/Contentrain/studio/commit/aecbe66))
- Auto-commit error-messages model ([e82504f](https://github.com/Contentrain/studio/commit/e82504f))
- Auto-commit agent-prompts content ([ae5029f](https://github.com/Contentrain/studio/commit/ae5029f))
- Auto-commit error-messages content ([a8ddb46](https://github.com/Contentrain/studio/commit/a8ddb46))
- Add vue-tsc as dev dependency ([c5205d0](https://github.com/Contentrain/studio/commit/c5205d0))
- Update context.json after starter kit additions ([50afe9e](https://github.com/Contentrain/studio/commit/50afe9e))
- **release:** Add automated container release flow ([8c3cc7f](https://github.com/Contentrain/studio/commit/8c3cc7f))
- **repo:** Stop tracking internal planning docs ([5b1d918](https://github.com/Contentrain/studio/commit/5b1d918))

### ✅ Tests

- Add vitest and nuxt test foundation ([4a8ab41](https://github.com/Contentrain/studio/commit/4a8ab41))
- Add second-wave production coverage ([3c4d675](https://github.com/Contentrain/studio/commit/3c4d675))
- Expand server coverage for production flows ([428a64d](https://github.com/Contentrain/studio/commit/428a64d))
- Cover chat and content editor flows ([4027056](https://github.com/Contentrain/studio/commit/4027056))
- Cover member and conversation routes ([a2c93b2](https://github.com/Contentrain/studio/commit/a2c93b2))
- Add http integration and rls harness ([3994324](https://github.com/Contentrain/studio/commit/3994324))
- Harden rls contracts and project visibility ([4f8effe](https://github.com/Contentrain/studio/commit/4f8effe))
- Harden ci and add browser coverage ([4f3147c](https://github.com/Contentrain/studio/commit/4f3147c))
- Harden production route coverage ([09e76d2](https://github.com/Contentrain/studio/commit/09e76d2))
- Media variant presets, MIME validation, and license feature gating ([e436049](https://github.com/Contentrain/studio/commit/e436049))
- Comprehensive media pipeline tests — 31 tests across 4 files ([b7fcad5](https://github.com/Contentrain/studio/commit/b7fcad5))
- Close remaining route coverage gaps ([1f8c761](https://github.com/Contentrain/studio/commit/1f8c761))
- Remove deprecated vitest env usage ([cefd337](https://github.com/Contentrain/studio/commit/cefd337))
- Align coverage with provider boundaries ([b792fd8](https://github.com/Contentrain/studio/commit/b792fd8))
- Add test sprint — project access, billing, encryption rotation, brain sync ACL ([e6a98cb](https://github.com/Contentrain/studio/commit/e6a98cb))

### 🎨 Styles

- **layout:** Fix workspace template line breaks and arbitrary width values ([6c41b96](https://github.com/Contentrain/studio/commit/6c41b96))
- Clean up AppSidebar template formatting ([95b0c28](https://github.com/Contentrain/studio/commit/95b0c28))

### 🤖 CI

- Remove e2e from CI pipeline — requires real Supabase + browser ([3d85fa4](https://github.com/Contentrain/studio/commit/3d85fa4))

### ❤️ Contributors

- Contentrain <ai@contentrain.io>
- ABB65 <bayhanbayramoglu@gmail.com>

