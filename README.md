# Rhino Project Management

RPM is a Vite-based company dashboard connected to the RPM Supabase project. It uses Supabase Auth for email/password sign-in and relies on the database row-level security policies for organization access.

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
