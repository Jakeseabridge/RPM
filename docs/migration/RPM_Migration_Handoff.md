# RPM migration handoff for Gus

Prepared for Jacob Seabridge and Gus · December 18, 2026. Source: published RPM Site version 78, Git commit `c6b8218affd0a143be4fe3eb45cd85133a6c6d74`. Live D1 table names, columns and row counts were read on this date. No customer records or secret values are included in this handoff.

## 1. Full source code

- `RPM_Site_Source_c6b8218.zip` contains **all 154 files tracked in the published Site source commit, without edits**, under one top-level folder. It contains `package.json`, `package-lock.json`, all app/API/worker/frontend/style files, `.openai/hosting.json`, Drizzle migrations `0000`–`0019` plus snapshots, `db/schema.ts`, Vite/Vinext/TypeScript config, tests, and `public/rhino-restores-logo.png`. The repo itself has no `wrangler.jsonc`; its README says so explicitly. No GitHub repo was created.
- The source ZIP contains no D1 rows, R2 objects, deployment secrets, generated `node_modules`, or `.git` history. Its contents match the published source commit, not a recreated application.
- Original Sites Git source remote: `https://git.chatgpt-team.site/fce22c08-7a3b-4a9c-9a35-1148fb4d223a/appgprj_6a57d4f1f6388191ab5f92e85fa9c16c.git`. The ZIP is the practical transfer; Gus can commit it to the company GitHub repo after review.

## 2. Config and secrets: names only

| Name / service | Purpose | Where defined or referenced |
| --- | --- | --- |
| `DB` (D1 binding) | All relational records | `.openai/hosting.json`; `db/index.ts` |
| `BUCKET` (R2 binding) | Documents, report photos, design images | `.openai/hosting.json`; `db/index.ts` |
| `ASSETS` (Worker binding) | Static asset fetch for image optimization | `worker/index.ts` |
| `IMAGES` (Worker binding) | Cloudflare image transforms | `worker/index.ts` |
| `OPENAI_API_KEY` | Hank Responses API, board photo extraction, dormant Design Studio image edits | `app/api/rhino-ai/route.ts`, `app/api/import-board/route.ts`, `app/api/design-studio/route.ts` |
| ChatGPT sign-in identity headers | Signed-in email/full name, supplied by Sites dispatch | `app/chatgpt-auth.ts`, `lib/server-auth.ts` |
| `CODEX_SANDBOX`, `MINIFLARE_REGISTRY_PATH`, `WRANGLER_LOG_PATH`, `WRANGLER_WRITE_LOGS` | Local preview/build behavior; not business integrations | `vite.config.ts` |
| `SITES_INSTALL_TIMEOUT`, `SITES_INSTALL_KILL_AFTER`, `SITES_BUILD_TIMEOUT`, `SITES_BUILD_KILL_AFTER`, `SITES_NPM_CACHE_SEED`, `SITES_PROJECT_ROOT`, `SITES_RUNTIME_ROOT`, `SITES_ENV_READY` | Build/install helper settings | `scripts/` |
| External APIs | `api.openai.com/v1/responses`, and dormant `api.openai.com/v1/images/edits`; official carrier pages may be fetched for Hank | `app/api/rhino-ai/route.ts`, `app/api/design-studio/route.ts` |

The Sites environment variable listing for this Site returned **zero separately configured entries**. That does not establish whether `OPENAI_API_KEY` is injected another way; the code reads it but its deployed presence was not verified. No KV binding or scheduled task is declared. No Azure, Supabase, Outlook, or XactAnalysis API connection is present in source.

## 3. Database

- The attached `RPM_Schema_Catalog.md` lists **every column, SQLite type, nullability, default, index and declared foreign key** for all **24** source tables. It reconstructs DDL from migrations and lazy API table creation, with the three compatibility additions. The **24 table names and 233 column names** match live D1 inspection. A full D1 dump remains the authority for production column types/indexes. There are no declared application SQL views; reporting is calculated in TypeScript and API queries.
- Tables created outside `db/schema.ts`: `daily_reports`, `daily_report_photos`, `project_milestones`, `ar_import_meta`. `materials`, `change_orders`, `notifications`, and `budgets` are **not separate tables**. Materials derive from `tasks`; change orders are `documents` + `scope_imports` + `tasks.source_type`; budget is 70% of `projects.replacement_cost` with `tasks.budget` as imported line RCV.
- Dashboard cards: `app/page.tsx` `Dashboard` uses `projects` and hardcoded placeholders for open actions/field reports; `Statistics` in `app/statistics.tsx` computes value, budget, costs, completion, reports and overdue milestones from `/api/statistics` (`app/api/statistics/route.ts`), which selects projects/tasks/documents/costs/reports/milestones/imports and filters by access. Directory: `app/page.tsx` plus `app/api/current-jobs/route.ts`. AR: `app/ar-aging.tsx`, `app/api/ar-aging/route.ts`, PDF at `app/api/ar-aging-report/route.ts`.

**Live row counts (read-only pagination, December 18, 2026):**

| Table | Rows | Table | Rows | Table | Rows |
| --- | ---: | --- | ---: | --- | ---: |
| `projects` | 70 | `tasks` | 821 | `documents` | 20 |
| `scope_imports` | 11 | `project_milestones` | 140 | `project_costs` | 3 |
| `project_billing` | 6 | `current_jobs` | 68 | `ar_records` | 120 |
| `ar_import_meta` | 1 | `daily_reports` | 3 | `daily_report_photos` | 6 |
| `schedule_crews` | 17 | `schedule_assignments` | 97 | `schedule_jobs` | 26 |
| `schedule_meta` | 1 | `users` | 5 | `revoked_users` | 5 |
| `user_invitations` | 3 | `project_members` | 0 | `project_portals` | 1 |
| `portal_notes` | 1 | `design_concepts` | 0 | `design_uploads` | 0 |

## 4. Data export

I can read individual D1 rows through Sites, but **cannot run a production D1 dump or enumerate/download the managed R2 bucket** with the available connection. No data export or object manifest has been produced here. The source repo uses placeholder D1 ID and bucket name in `vite.config.ts`, not the production resource identifiers. Do not run export commands against those placeholders.

**If Jacob has access to the Cloudflare account owning the *production* resources:**

1. In Cloudflare Dashboard, open **Storage & databases → D1**, identify the database bound to the published `haggerty-rpms` Worker as `DB`, and record its actual database name/ID. Open **R2 object storage**, identify the actual bucket bound as `BUCKET`. Check both against the Site's live binding configuration with the owner or Sites support; the local placeholder names are not proof.
2. Authenticate Wrangler to that account (`npx wrangler login`). From a separate folder with access to the real resource, export all D1 rows and schema: `npx wrangler d1 export <PRODUCTION_DATABASE_NAME> --remote --output ./d1/all.sql`. For one file per table use `npx wrangler d1 export <PRODUCTION_DATABASE_NAME> --remote --table <TABLE_NAME> --output ./d1/<TABLE_NAME>.sql`, repeating for the 24 table names above. Include `all.sql` even when splitting tables so relationships and DDL remain together. Treat exports as confidential.
3. In Cloudflare Dashboard, open **R2 object storage → Overview → Account Details → Manage next to API Tokens → Create API token**, create read access scoped to the production bucket for the migration. Keep the credentials private. Install `boto3`, then set `R2_ACCOUNT_ID`, `R2_BUCKET_NAME`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY` in a private environment and run `python RPM_R2_Export_Helper.py --d1-sql d1/all.sql --output rpm_export`. The helper lists and downloads **all** bucket objects, writes `r2-manifest.csv` with key/size/content type/project/record linkage, and reports missing referenced keys. It reads `documents`, `daily_report_photos`, `design_uploads`, and `design_concepts` from the D1 dump.
4. Verify the exported table counts against section 3 and investigate any differences due to intervening writes. Verify downloaded object count against the bucket listing and inspect `missing-referenced-keys.txt`.

**If the Site's managed Cloudflare resources do not appear in Jacob's Cloudflare dashboard:** Jacob must ask the Site owner/hosting support to supply the production D1 export and R2 bucket export or grant access to those resources. The visible Sites connector does not expose a complete export or R2 listing action; the Wrangler commands above will not work without the actual Cloudflare account and resource names. There is no honest click path in RPM itself that exports the complete D1 database or R2 bucket.

## 5. How it works: business rules and source references

| Workflow | Actual behavior | Source |
| --- | --- | --- |
| Estimate import | Browser `parseXactimatePdf` uses PDF.js positioned text; recognizes common Xactimate layouts and summary RCV/ACV/measurements. CSV/text import has a separate parser. `classifyTrade` maps CAT codes, MEP description patterns, then general text. Per line, quantity/price/tax/O&P/RCV/depreciation/ACV are parsed when present; incomplete PDF layouts fall back to total with tax/O&P/depreciation zero and ACV=total. RCV prefers PDF summary, then recap, then sum of scope; ACV prefers summary, then recap, then line ACV. PDF must have searchable text. | `app/page.tsx:365` (`parseXactimatePdf`), `lib/trades.ts:39` (`classifyTrade`), `app/api/rpms/route.ts:609` (`POST`) |
| Change order | Uploaded document is parsed and imported through `scope_imports`; line items get `source_type='Change Order'` and update project value/scope. Separate formal approval ledger or enforced 50/50 billing rule is absent. | `app/api/documents/route.ts`, `app/api/scope-imports/route.ts:104` |
| Milestones / dates | `buildTradePlan` groups scope by trade and sorts by `TRADE_SEQUENCE`; duration usually 1–4 working days, max 6, based on trade and item count. Sequential dates skip weekends from project `target_start`; milestone seeding uses task dates. Date is a project input, not a global July 22 constant. **65 of 70 live projects currently have `target_start=2026-07-22`**, likely imported or set together; reason is not proved by source. | `app/api/rpms/route.ts:340-440`, `app/api/milestones/route.ts:67` |
| Production budget | Project field budget = 70% of `replacement_cost`; trade caps allocated in cents by trade scope weights. Costs UI counts Material + Subcontractor Bid as net production spend; Statistics counts every cost except Credit. A Credit reduces project value once and affects 70% budget; deletion restores it. | `app/page.tsx:246`, `app/page.tsx:5040`, `app/project-costs.tsx:16`, `app/statistics.tsx:120-135`, `app/api/project-costs/route.ts:75-120` |
| AR aging | Workbook parser selects best header among first 20 rows; requires document/PO/invoice number to retain a row; carries forward customer name; handles .xlsx/.xlsb/.xls/.csv, spreadsheet rows replace nonbilling AR rows. Buckets Current, 1–30, 31–60, 61–90, 90+, Unscheduled from supplied aging days or due date. Billing creates/updates separate `project-billing:<id>` AR rows while balance remains. PDF uses filtered rows. Fictional format example supplied. | `lib/ar-import.ts:15-49`, `app/api/ar-aging/route.ts`, `app/api/project-billing/route.ts:56-57`, `app/api/ar-aging-report/route.ts` |
| Board / look-ahead | Board keeps crews/jobs/assignments separately from projects, merges directory by job number on read. Drag/drop changes crew/date via assignment PATCH; 2 or 4 workweek (10/20 weekday) views; board PDF. Project look-ahead reads `tasks`, groups by trade, shows 21 calendar days with optional weekend hiding; email button uses native share or downloads PDF and opens `mailto:` draft—no mail service sends it. | `app/schedule-board.tsx:127,214,598-714`, `app/api/schedule-board/route.ts:80-170`, `app/page.tsx:2110-2190`, `app/api/schedule-report/route.ts:66` |
| Users/access | Roles: Office Admin, Operations Manager, Project Manager, Superintendent, Field Crew. First three are manager roles with all-project access; only Office Admin uses `/api/users`; others see project memberships or matching superintendent ID. New users are inactive Field Crew until approved/invited; invitation lasts 7 days. Bootstrap owner `jacob@haggertybuilds.com` is forced active Office Admin and cannot be removed. Site audience invitations are a separate outer layer. | `lib/access-policy.ts`, `lib/server-auth.ts:43-142`, `app/api/users/route.ts`, `app/api/user-invitations/route.ts` |
| Hank | Server assembles authorized records from projects/tasks/documents/costs/billing/milestones/reports/current jobs/imports; AR only for manager roles. Rules-first answer; when needed calls OpenAI Responses API model `gpt-5.6` with a system prompt and ranked authorized record snippets. Carrier research may fetch official pages. Full prompts and schemas are in the source; there is no separate GPT configuration file. | `app/api/rhino-ai/route.ts:896-1010,1393,1945-2020,2060-2260,2334` |
| Current Jobs import | `.xlsx/.xlsb/.xls` parser expects Project Manager sheet columns A PM, B superintendent, C client, D valuation, F progress, G update, H LOD, I supplement, J change order, K payment type; optional second Superintendent sheet A super, B client, C valuation, D location, E priority, F notes. Upserts by normalized client key and syncs project records. Fictional example supplied. | `lib/current-job-import.ts:13`, `app/api/current-jobs/route.ts:30-50` |
| Notifications/scheduled work | No persisted notification table, email queue, cron trigger or configured Site automation observed. Open-action and weekly field-report metrics on Company dashboard are static labels. | `.openai/hosting.json`, `app/page.tsx:1330-1355` |

## 6. Screen inventory

| Screen/tab | Renderer | Main data / API |
| --- | --- | --- |
| Sign-in / invite | `app/page.tsx`, `app/chatgpt-auth.ts` | ChatGPT identity, `users`, `user_invitations` |
| Company dashboard; My Projects | `app/page.tsx` `Dashboard`, `MyProjects` | `projects`, `current_jobs`, `/api/rpms`, `/api/current-jobs` |
| Statistics & Reports | `app/statistics.tsx` | `/api/statistics`: `projects`, `tasks`, `documents`, `project_costs`, `daily_reports`, `project_milestones`, `scope_imports` |
| Schedule Board (Schedule, Jobs) | `app/schedule-board.tsx` | `/api/schedule-board`: `schedule_crews`, `schedule_jobs`, `schedule_assignments`, `schedule_meta`, `projects` |
| Design Studio (dormant) | `app/design-studio.tsx` | `/api/design-studio`, `/api/design-studio-uploads`: `design_concepts`, `design_uploads`, R2 |
| AR Aging | `app/ar-aging.tsx` | `/api/ar-aging`, `/api/ar-aging-report`: `ar_records`, `ar_import_meta` |
| Users & Access | `app/user-management.tsx` | `/api/users`, `/api/user-invitations`: `users`, `project_members`, `revoked_users`, `user_invitations` |
| Add Project | `app/page.tsx` `ProjectImport` | `/api/rpms`: `projects`, `tasks`, `project_milestones`, `current_jobs` |
| Today / superintendent | `app/page.tsx` `Superintendent` | `/api/rpms`: projects/tasks, `/api/daily-reports` |
| 3-week look-ahead | `app/page.tsx` `Lookahead` | `tasks`, `projects`; `/api/rpms` updates; `/api/schedule-report` PDF |
| Mitigation; Tool Check Out | `app/page.tsx` `CheckoutPlaceholder` | No tables or backend yet |
| Current Project | `app/page.tsx` `Project` | `projects`, `tasks`, plus tab APIs below |
| Project → Milestones / Scope | `app/page.tsx` `ProjectMilestones`, `Project` | `/api/milestones` → `project_milestones`; `/api/rpms` → `tasks` |
| Project → Materials / Schedule | `app/project-materials.tsx`, `app/page.tsx` `ProjectSchedule` | Derive materials from `tasks`; `/api/rpms` task dates; `/api/materials-report`, `/api/schedule-report` |
| Project → Budget / Costs | `app/project-budget.tsx`, `app/project-costs.tsx` | `projects`, `tasks`, `/api/project-costs` → `project_costs` |
| Project → Billing & Payments | `app/project-billing.tsx` | `/api/project-billing` → `project_billing`, synced `ar_records` |
| Project → Change Orders / Documents | `app/page.tsx` `ProjectDocuments` | `/api/documents`, `/api/scope-imports` → `documents`, `scope_imports`, `tasks`; R2 |
| Project → Daily Reports / External Portals | `app/page.tsx` `ProjectReports`, `app/project-portals.tsx` | `/api/daily-reports` → `daily_reports`, `daily_report_photos`; `/api/project-portals` → `project_portals`, `portal_notes` |
| Daily Report form | `app/page.tsx` `DailyReport` | `/api/daily-reports` + R2 photos |
| External customer/vendor portal | `app/portal/page.tsx` | `/api/external-portal` → portal permissions/notes, selected project records/documents |
| Hank overlay | `app/page.tsx` | `/api/rhino-ai` reads access-scoped records; no Hank chat table |

## 7. Known issues and unfinished parts

- **Added date bug:** `shortDate` in `app/page.tsx:269` appends `T12:00:00` to any nonempty input. `project.importedAt` is already a timestamp; `shortDate(project.importedAt)` at line 1675 produces `Invalid Date`. Fix separately during Gus's port.
- **July 22:** 65 live `projects.target_start` values equal `2026-07-22`; project import requires a start date and scheduling uses it. Investigate the original import/input before treating that value as intended.
- **Placeholders:** Company dashboard hardcodes `Open actions = 8`, `3 need attention`, and `Field reports = 0 / 5` in `app/page.tsx:1340-1343`. Mitigation and Tool Check Out are `CheckoutPlaceholder` screens in `app/page.tsx:6743-6754`.
- **Disabled:** `DESIGN_STUDIO_ENABLED=false` in `lib/design-studio-feature.ts`; routes return 404. Its zero-row tables and code are present.
- **Reporting gaps:** no separate notification or automated email subsystem; look-ahead email opens a share sheet or mail draft. Green Folder plugin automation and fillable production packet storage do not exist in this Site source.
- **Model of project membership:** live `project_members` has zero rows; non-manager access may depend on superintendent display-name matching. Site audience access and app roles are separate. Review before cutover.
- **Data consistency risks:** Some schema changes are applied lazily by API calls, not migration snapshots; `current_jobs` sync can update project valuation; AR spreadsheet import deletes and replaces prior spreadsheet rows; credit handling mutates project value. Preserve transaction boundaries and test before production switch.

**Deliverables:** exact source ZIP, source/live schema catalog, two fictional import workbooks, and an optional R2 export helper. The latter needs real owner-controlled R2 access. No D1 customer-data dump or R2 object export is attached because this environment does not provide bulk access to the managed resources.
