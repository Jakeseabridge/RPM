/*
  RPM (Rhino Project Management): Supabase schema, ported from RPM Sites
  (ChatGPT Site, commit c6b8218, Cloudflare D1/R2).

  Faithful to the live D1 structure: same 22 table names, same column names,
  same TEXT ids, so the D1 rows import 1:1 and Frank's screens keep working.
  Dormant Design Studio tables (design_concepts, design_uploads; 0 rows) are
  not carried over.

  Changes from SQLite, and why:
    * REAL money          -> numeric(19,4)   exact cents, no float drift
    * TEXT dates          -> date / timestamptz; '' becomes NULL on import
    * INTEGER 0/1 flags   -> boolean
    * JSON stored as TEXT -> jsonb
    * Sign-in             -> Supabase Auth (email link). The users table stays
                             keyed by email, exactly like Frank's model.
    * Access              -> Frank's lib/server-auth.ts + access-policy.ts rules,
                             enforced in the database with Row Level Security,
                             because the website is public and talks to the
                             database directly.
    * users.superintendent_id: explicit link between a login and a
                             superintendent, replacing display-name matching.
*/

begin;

do $$
begin
  if to_regclass('public.projects') is not null then
    raise exception 'public.projects already exists. Inspect the database and write a delta migration instead.';
  end if;
end $$;

-- ===========================================================================
-- People and access
-- ===========================================================================
create table public.users (
  email             text primary key check (email = lower(email)),
  display_name      text not null,
  role              text not null default 'Field Crew'
                      check (role in ('Office Admin','Operations Manager','Project Manager','Superintendent','Field Crew')),
  active            boolean not null default true,
  superintendent_id text,                         -- e.g. 'sergio-olivas'
  created_at        timestamptz not null default now()
);

create table public.revoked_users (
  email         text primary key check (email = lower(email)),
  display_name  text not null default '',
  revoked_by    text not null default '',
  revoked_at    timestamptz not null default now()
);

create table public.user_invitations (
  email            text primary key references public.users(email) on delete cascade,
  token_hash       text not null unique,
  invitation_code  text not null,
  expires_at       timestamptz not null,
  created_by       text not null,
  created_at       timestamptz not null default now(),
  used_at          timestamptz
);

-- ===========================================================================
-- Projects
-- ===========================================================================
create table public.projects (
  id                 text primary key,
  job_number         text not null default '',
  claim_number       text not null default '',
  carrier            text not null default '',
  name               text not null,
  address            text not null default '',
  loss_type          text not null default '',
  status             text not null default 'Pre-construction',
  replacement_cost   numeric(19,4) not null default 0,
  actual_cash_value  numeric(19,4) not null default 0,
  measurements       jsonb not null default '{}'::jsonb,
  superintendent_id  text not null default '',
  project_managers   jsonb not null default '[]'::jsonb,   -- list of PM ids
  current_job_id     text not null default '',
  target_start       date,
  imported_at        timestamptz not null default now()
);
create index projects_job_idx    on public.projects (job_number);
create index projects_super_idx  on public.projects (superintendent_id);
create index projects_status_idx on public.projects (status, imported_at);
create index projects_pms_idx    on public.projects using gin (project_managers);

create table public.project_members (
  project_id    text not null references public.projects(id) on delete cascade,
  email         text not null references public.users(email) on delete cascade,
  access_level  text not null default 'Field',
  assigned_at   timestamptz not null default now(),
  primary key (project_id, email)
);
create index project_members_email_idx on public.project_members (email);

-- ===========================================================================
-- Scope, documents, imports
-- ===========================================================================
create table public.documents (
  id            text primary key,
  project_id    text not null references public.projects(id) on delete cascade,
  category      text not null,
  title         text not null,
  file_name     text not null,
  storage_key   text not null,          -- Supabase Storage path: '<project_id>/...'
  content_type  text not null default 'application/octet-stream',
  size          bigint not null default 0,
  uploaded_by   text not null,
  uploaded_at   timestamptz not null default now()
);
create index documents_project_idx on public.documents (project_id, uploaded_at);

create table public.scope_imports (
  id                 text primary key,
  project_id         text not null references public.projects(id) on delete cascade,
  document_id        text not null unique references public.documents(id) on delete cascade,
  import_type        text not null,
  replacement_cost   numeric(19,4) not null default 0,
  actual_cash_value  numeric(19,4) not null default 0,
  item_count         integer not null default 0,
  imported_by        text not null,
  imported_at        timestamptz not null default now()
);
create index scope_imports_project_idx on public.scope_imports (project_id, import_type);

create table public.tasks (
  id                  text primary key,
  project_id          text not null references public.projects(id) on delete cascade,
  source_document_id  text not null default '',
  source_type         text not null default 'Estimate',     -- 'Estimate' | 'Change Order'
  source_line_item    integer not null,
  room                text not null,
  trade               text not null,
  description         text not null,
  quantity            numeric(18,4),
  unit                text not null default '',
  unit_price          numeric(19,4) not null default 0,
  tax                 numeric(19,4) not null default 0,
  overhead_profit     numeric(19,4) not null default 0,
  budget              numeric(19,4) not null default 0,     -- line RCV
  depreciation        numeric(19,4) not null default 0,
  actual_cash_value   numeric(19,4) not null default 0,
  status              text not null default 'Not Started',
  priority            text not null default 'Normal',
  assigned_to         text not null default '',
  planned_start       date,
  planned_finish      date,
  updated_by          text not null default '',
  updated_at          timestamptz not null default now()
);
create index tasks_project_trade_idx on public.tasks (project_id, trade, status);
create index tasks_source_idx        on public.tasks (project_id, source_document_id, source_line_item);

create table public.project_milestones (
  id           text primary key,
  project_id   text not null references public.projects(id) on delete cascade,
  trade        text not null default '',
  title        text not null,
  target_date  date,
  status       text not null default 'Not Started',
  notes        text not null default '',
  sort_order   integer not null default 0,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index project_milestones_project_idx on public.project_milestones (project_id, sort_order);

-- ===========================================================================
-- Money: costs, billing, AR
-- ===========================================================================
create table public.project_costs (
  id                text primary key,
  project_id        text not null references public.projects(id) on delete cascade,
  cost_type         text not null,          -- Material, Subcontractor Bid, Credit, ...
  trade             text not null default '',
  vendor            text not null default '',
  description       text not null,
  amount            numeric(19,4) not null,
  cost_date         date not null,
  status            text not null default 'Committed',
  contract_applied  boolean not null default false,
  created_by        text not null,
  created_at        timestamptz not null default now()
);
create index project_costs_type_idx    on public.project_costs (project_id, cost_type);
create index project_costs_project_idx on public.project_costs (project_id, cost_date);

create table public.project_billing (
  id             text primary key,
  project_id     text not null references public.projects(id) on delete cascade,
  entry_type     text not null default 'Billing',
  reference      text not null default '',
  description    text not null,
  billed_amount  numeric(19,4) not null default 0,
  paid_amount    numeric(19,4) not null default 0,
  issue_date     date not null,
  due_date       date,
  paid_date      date,
  document_id    text not null default '',
  created_by     text not null,
  created_at     timestamptz not null default now(),
  updated_at     timestamptz not null default now()
);
create index project_billing_project_idx on public.project_billing (project_id, issue_date);

create table public.ar_records (
  id                  text primary key,
  source_key          text not null default '',      -- 'project-billing:<id>' for synced rows
  customer            text not null default '',
  invoice_number      text not null default '',
  project             text not null default '',
  project_manager_id  text not null default '',
  invoice_date        date,
  due_date            date,
  original_amount     numeric(19,4) not null default 0,
  balance             numeric(19,4) not null default 0,
  paid_amount         numeric(19,4) not null default 0,
  status              text not null default '',
  aging_bucket        text not null default '',
  data_json           jsonb not null default '{}'::jsonb,
  created_at          timestamptz not null default now(),
  updated_at          timestamptz not null default now()
);
create unique index ar_records_source_idx on public.ar_records (source_key) where source_key <> '';

create table public.ar_import_meta (
  id            text primary key,
  columns_json  jsonb not null default '[]'::jsonb,
  file_name     text not null default '',
  sheet_name    text not null default '',
  imported_at   timestamptz not null default now()
);

-- ===========================================================================
-- Current jobs (Excel import)
-- ===========================================================================
create table public.current_jobs (
  id                 text primary key,
  project_managers   jsonb not null default '[]'::jsonb,
  superintendent_id  text not null default '',
  client_name        text not null,
  valuation          numeric(19,4) not null default 0,
  progress           numeric(7,2) not null default 0,
  job_update         text not null default '',
  lod                text not null default '',
  supplement_needed  text not null default '',
  change_order       text not null default '',
  payment_type       text not null default '',
  location           text not null default '',
  priority           text not null default '',
  source_key         text not null default '',
  project_id         text not null default '',
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now()
);
create index current_jobs_superintendent_idx on public.current_jobs (superintendent_id);
create unique index current_jobs_source_idx on public.current_jobs (source_key) where source_key <> '';

-- ===========================================================================
-- Field: daily reports
-- ===========================================================================
create table public.daily_reports (
  id              text primary key,
  project_id      text not null references public.projects(id) on delete cascade,
  report_date     date not null,
  weather         text not null default '',
  temperature     text not null default '',
  crew_count      integer not null default 0,
  work_performed  text not null default '',
  deliveries      text not null default '',
  issues          text not null default '',
  safety_clear    boolean not null default true,
  submitted_by    text not null,
  submitted_at    timestamptz not null default now()
);
create index daily_reports_project_idx on public.daily_reports (project_id, report_date);

create table public.daily_report_photos (
  id            text primary key,
  report_id     text not null references public.daily_reports(id) on delete cascade,
  project_id    text not null references public.projects(id) on delete cascade,
  file_name     text not null,
  storage_key   text not null,
  content_type  text not null default 'image/jpeg',
  size          bigint not null default 0,
  uploaded_at   timestamptz not null default now()
);
create index daily_report_photos_project_idx on public.daily_report_photos (project_id);
create index daily_report_photos_report_idx  on public.daily_report_photos (report_id);

-- ===========================================================================
-- Schedule board
-- ===========================================================================
create table public.schedule_crews (
  id          text primary key,
  name        text not null,
  trade       text not null default 'Field crew',
  sort_order  integer not null default 0
);

create table public.schedule_jobs (
  id             text primary key,
  job_number     text not null unique,
  customer_name  text not null default '',
  address        text not null default ''
);

create table public.schedule_assignments (
  id          text primary key,
  job_number  text not null,
  customer    text not null default '',
  trade       text not null default 'OTHER',
  crew_id     text references public.schedule_crews(id) on delete set null,
  start_date  date,
  duration    integer not null default 1 check (duration >= 1),
  scheduler   text not null default 'Unassigned',
  color       text not null default 'OTHER',
  notes       text not null default ''
);
create index schedule_assignments_job_idx  on public.schedule_assignments (job_number);
create index schedule_assignments_date_idx on public.schedule_assignments (start_date, crew_id);

create table public.schedule_meta (
  key    text primary key,
  value  text not null default ''
);

-- ===========================================================================
-- External portals (adjuster / customer)
-- ===========================================================================
create table public.project_portals (
  id                text primary key,
  project_id        text not null references public.projects(id) on delete cascade,
  portal_type       text not null check (portal_type in ('Adjuster','Customer')),
  recipient_name    text not null default '',
  recipient_email   text not null default '',
  token_hash        text not null unique,
  permissions_json  jsonb not null default '{}'::jsonb,
  active            boolean not null default true,
  expires_at        timestamptz,
  created_by        text not null,
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now(),
  last_accessed_at  timestamptz,
  unique (project_id, portal_type)
);

create table public.portal_notes (
  id           text primary key,
  project_id   text not null references public.projects(id) on delete cascade,
  channel      text not null,
  author_type  text not null,
  author_name  text not null,
  body         text not null,
  created_at   timestamptz not null default now(),
  updated_at   timestamptz not null default now()
);
create index portal_notes_project_channel_idx on public.portal_notes (project_id, channel, created_at);

-- ===========================================================================
-- updated_at maintenance
-- ===========================================================================
create or replace function public.touch_updated_at()
returns trigger language plpgsql set search_path = '' as $$
begin new.updated_at := now(); return new; end $$;

create trigger tasks_touch              before update on public.tasks              for each row execute function public.touch_updated_at();
create trigger project_milestones_touch before update on public.project_milestones for each row execute function public.touch_updated_at();
create trigger project_billing_touch    before update on public.project_billing    for each row execute function public.touch_updated_at();
create trigger ar_records_touch         before update on public.ar_records         for each row execute function public.touch_updated_at();
create trigger current_jobs_touch       before update on public.current_jobs       for each row execute function public.touch_updated_at();
create trigger project_portals_touch    before update on public.project_portals    for each row execute function public.touch_updated_at();
create trigger portal_notes_touch       before update on public.portal_notes       for each row execute function public.touch_updated_at();

-- ===========================================================================
-- Access rules (port of lib/server-auth.ts + lib/access-policy.ts)
-- ===========================================================================
create or replace function public.rpm_email()
returns text language sql stable set search_path = '' as $$
  select lower(coalesce(auth.jwt() ->> 'email', ''))
$$;

-- Active, non-revoked role of the signed-in person, or NULL.
-- The bootstrap owner is always an active Office Admin (Frank's rule).
create or replace function public.rpm_role()
returns text language sql stable security definer set search_path = '' as $$
  select case
    when public.rpm_email() = 'jacob@haggertybuilds.com' then 'Office Admin'
    else (
      select u.role from public.users u
      where u.email = public.rpm_email()
        and u.active
        and not exists (select 1 from public.revoked_users r where r.email = u.email)
    )
  end
$$;

create or replace function public.rpm_is_manager()
returns boolean language sql stable set search_path = '' as $$
  select coalesce(public.rpm_role() in ('Office Admin','Operations Manager','Project Manager'), false)
$$;

create or replace function public.rpm_is_office_admin()
returns boolean language sql stable set search_path = '' as $$
  select coalesce(public.rpm_role() = 'Office Admin', false)
$$;

-- Managers: every project. Others: projects they're a member of, or where
-- they are the assigned superintendent.
create or replace function public.rpm_can_access(p_project_id text, p_super_id text default null)
returns boolean language sql stable security definer set search_path = '' as $$
  select case
    when public.rpm_role() is null then false
    when public.rpm_is_manager() then true
    else exists (select 1 from public.project_members m
                 where m.project_id = p_project_id and m.email = public.rpm_email())
      or exists (select 1 from public.users u
                 where u.email = public.rpm_email()
                   and coalesce(u.superintendent_id, '') <> ''
                   and u.superintendent_id = coalesce(
                         p_super_id,
                         (select p.superintendent_id from public.projects p where p.id = p_project_id)))
  end
$$;

revoke all on function public.rpm_role(), public.rpm_can_access(text, text) from public, anon;
grant execute on function public.rpm_role(), public.rpm_can_access(text, text) to authenticated;

-- First sign-in: create the users row, like requireAppUser() did.
-- New people start as inactive Field Crew until an Office Admin approves them.
create or replace function public.rpm_register()
returns public.users language plpgsql security definer set search_path = '' as $$
declare
  v_email text := public.rpm_email();
  v_name  text := coalesce(nullif(auth.jwt() -> 'user_metadata' ->> 'full_name', ''), split_part(v_email, '@', 1));
  v_row   public.users;
begin
  if v_email = '' then raise exception 'Sign in required'; end if;
  if exists (select 1 from public.revoked_users where email = v_email)
     and v_email <> 'jacob@haggertybuilds.com' then
    raise exception 'Your RPM dashboard access has been removed by an administrator';
  end if;
  insert into public.users (email, display_name, role, active)
  values (v_email, v_name,
          case when v_email = 'jacob@haggertybuilds.com' then 'Office Admin' else 'Field Crew' end,
          v_email = 'jacob@haggertybuilds.com')
  on conflict (email) do nothing;
  if v_email = 'jacob@haggertybuilds.com' then
    update public.users set role = 'Office Admin', active = true where email = v_email;
  end if;
  select * into v_row from public.users where email = v_email;
  return v_row;
end $$;
revoke all on function public.rpm_register() from public, anon;
grant execute on function public.rpm_register() to authenticated;

-- Owner can't be demoted, deactivated, revoked or deleted.
create or replace function public.protect_owner()
returns trigger language plpgsql set search_path = '' as $$
begin
  if tg_op = 'DELETE' and old.email = 'jacob@haggertybuilds.com' then
    raise exception 'The owner account cannot be removed';
  end if;
  if tg_op = 'UPDATE' and old.email = 'jacob@haggertybuilds.com'
     and (new.role <> 'Office Admin' or not new.active or new.email <> old.email) then
    raise exception 'The owner account cannot be demoted or deactivated';
  end if;
  return case when tg_op = 'DELETE' then old else new end;
end $$;
create trigger users_protect_owner before update or delete on public.users
  for each row execute function public.protect_owner();

create or replace function public.protect_owner_revocation()
returns trigger language plpgsql set search_path = '' as $$
begin
  if new.email = 'jacob@haggertybuilds.com' then raise exception 'The owner account cannot be revoked'; end if;
  return new;
end $$;
create trigger revoked_protect_owner before insert or update on public.revoked_users
  for each row execute function public.protect_owner_revocation();

-- ===========================================================================
-- Row Level Security
-- ===========================================================================
do $$
declare t text;
begin
  foreach t in array array['users','revoked_users','user_invitations','projects','project_members',
    'documents','scope_imports','tasks','project_milestones','project_costs','project_billing',
    'ar_records','ar_import_meta','current_jobs','daily_reports','daily_report_photos',
    'schedule_crews','schedule_jobs','schedule_assignments','schedule_meta',
    'project_portals','portal_notes']
  loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Users & access: Office Admin manages; everyone can read their own row;
-- managers can read the staff list (for assignment pickers).
create policy users_read on public.users for select to authenticated
  using (email = public.rpm_email() or public.rpm_is_manager());
create policy users_admin_write on public.users for all to authenticated
  using (public.rpm_is_office_admin()) with check (public.rpm_is_office_admin());

create policy revoked_admin on public.revoked_users for all to authenticated
  using (public.rpm_is_office_admin()) with check (public.rpm_is_office_admin());
create policy invitations_admin on public.user_invitations for all to authenticated
  using (public.rpm_is_office_admin()) with check (public.rpm_is_office_admin());

create policy members_read on public.project_members for select to authenticated
  using (email = public.rpm_email() or public.rpm_is_manager());
create policy members_admin_write on public.project_members for all to authenticated
  using (public.rpm_is_office_admin()) with check (public.rpm_is_office_admin());

-- Projects: anyone with access reads/updates; managers create and delete.
-- (Read uses the row's own superintendent_id so a fresh insert can be read back.)
create policy projects_read on public.projects for select to authenticated
  using (public.rpm_can_access(id, superintendent_id));
create policy projects_update on public.projects for update to authenticated
  using (public.rpm_can_access(id, superintendent_id));
create policy projects_insert on public.projects for insert to authenticated
  with check (public.rpm_is_manager());
create policy projects_delete on public.projects for delete to authenticated
  using (public.rpm_is_manager());

-- Project-scoped tables: full access for anyone who can open the project
-- (matches requireProjectAccess in Frank's routes).
do $$
declare t text;
begin
  foreach t in array array['documents','scope_imports','tasks','project_milestones','project_costs',
                           'project_billing','daily_reports','daily_report_photos']
  loop
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (public.rpm_can_access(project_id)) with check (public.rpm_can_access(project_id))',
      t || '_project_access', t);
  end loop;
end $$;

-- Portals: managers with project access (external visitors go through a server function).
create policy portals_manager on public.project_portals for all to authenticated
  using (public.rpm_is_manager() and public.rpm_can_access(project_id))
  with check (public.rpm_is_manager() and public.rpm_can_access(project_id));
create policy portal_notes_manager on public.portal_notes for all to authenticated
  using (public.rpm_is_manager() and public.rpm_can_access(project_id))
  with check (public.rpm_is_manager() and public.rpm_can_access(project_id));

-- AR and Current Jobs: managers only (requireManager).
create policy ar_records_manager on public.ar_records for all to authenticated
  using (public.rpm_is_manager()) with check (public.rpm_is_manager());
create policy ar_meta_manager on public.ar_import_meta for all to authenticated
  using (public.rpm_is_manager()) with check (public.rpm_is_manager());
create policy current_jobs_manager on public.current_jobs for all to authenticated
  using (public.rpm_is_manager()) with check (public.rpm_is_manager());

-- Schedule board: any approved RPM user (requireAppUser).
do $$
declare t text;
begin
  foreach t in array array['schedule_crews','schedule_jobs','schedule_assignments','schedule_meta']
  loop
    execute format(
      'create policy %I on public.%I for all to authenticated
         using (public.rpm_role() is not null) with check (public.rpm_role() is not null)',
      t || '_app_users', t);
  end loop;
end $$;

-- ===========================================================================
-- Storage (replaces R2): private bucket, path '<project_id>/<file>'
-- ===========================================================================
insert into storage.buckets (id, name, public, file_size_limit)
values ('rpm-files', 'rpm-files', false, 52428800)
on conflict (id) do nothing;

create policy rpm_files_read on storage.objects for select to authenticated
  using (bucket_id = 'rpm-files' and public.rpm_can_access(split_part(name, '/', 1)));
create policy rpm_files_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'rpm-files' and public.rpm_can_access(split_part(name, '/', 1)));
create policy rpm_files_delete on storage.objects for delete to authenticated
  using (bucket_id = 'rpm-files' and public.rpm_can_access(split_part(name, '/', 1)));

commit;
