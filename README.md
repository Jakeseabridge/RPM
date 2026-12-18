# Rhino Project Management

RPM is a Vite-based company dashboard connected to the RPM Supabase project. It uses Supabase Auth for email/password sign-in and relies on the database row-level security policies for organization access.

## Stack: GitHub + Supabase only

| Need | Where it lives |
| --- | --- |
| Code, history, reviews | GitHub (this repo) |
| Website hosting | GitHub Pages, deployed by `.github/workflows/deploy-pages.yml` on every push to `main` |
| Database | Supabase Postgres. Schema in `supabase/migrations/` |
| Sign-in | Supabase Auth |
| Job files (estimates, photos, PDFs) | Supabase Storage, private bucket `rpm-files`, path `<project_id>/<file>` |
| Database changes | `supabase/migrations/`, applied by the manual `supabase-migrations.yml` workflow (or the Supabase SQL Editor) |

No Cloudflare. The old RPM Sites data (D1 rows, R2 files) is exported once and imported using the `legacy_*` columns.

### One-time GitHub setup

1. Settings → Pages → Source: **GitHub Actions**.
2. Settings → Secrets and variables → Actions → **Variables**: `VITE_SUPABASE_URL`, `VITE_SUPABASE_PUBLISHABLE_KEY`.
3. Same page → **Secrets** (only for the migrations workflow): `SUPABASE_ACCESS_TOKEN`, `SUPABASE_DB_PASSWORD`.
4. Supabase → Authentication → URL Configuration: add `https://jakeseabridge.github.io/RPM/` as the Site URL / redirect URL.

### Who sees what (enforced in the database)

- **Office Admin, Operations Manager, Project Manager**: every job, AR, and Current Jobs. Only Office Admin manages users.
- **Superintendent**: jobs where they are the assigned superintendent (`users.superintendent_id`).
- **Field Crew**: only jobs they are added to (`project_members`).
- New sign-ups start as inactive Field Crew until an Office Admin approves them. The owner account (`jacob@haggertybuilds.com`) can't be demoted, deactivated or revoked.

### Migration status

The ported RPM Sites database (22 tables) is in `supabase/migrations/`. The screens are still being ported from the RPM Sites source (see `docs/migration/`). Until that's done, the old dashboard code in `src/` does not match the new tables.

## Local setup

1. Install Node.js 22.13 or newer.
2. Run `npm install`.
3. Copy `.env.example` to `.env.local`.
4. Replace the placeholder with the RPM Supabase publishable key.
5. Run `npm run dev`.

The publishable key is intended for the browser. Never place a Supabase secret or legacy service-role key in this repository or any `VITE_` variable.

## Required Supabase records

Before a user can open the dashboard, the account must exist in Supabase Auth and have:

- a matching row in `public.profiles`;
- an active membership in `public.organization_members`;
- a role of `admin`, `office`, `project_manager`, `superintendent`, or `field`.

The first organization and administrator must be provisioned through a trusted backend or the Supabase dashboard.

## Data sources

- `dashboard_summary` supplies the metric cards.
- `dashboard_project_directory` supplies the project table and attention state.
- `action_items` supplies open actions.
- `activity_events` supplies the audit trail.
- `profiles` and `organization_members` supply user and assignment choices.

Excel upload, project workspaces, and Rhino AI remain disabled until their backend workflows are implemented.

## Verification

- `npm run build` verifies the production bundle.
- Test all five RPM roles against the Supabase RLS policies before importing live customer data.
