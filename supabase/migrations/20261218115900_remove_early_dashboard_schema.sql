/*
  Remove the early (August 2026) RPM dashboard schema before installing the
  ported RPM Sites schema. All 12 tables were confirmed empty on 2026-12-18
  (0 rows, 0 auth users, 0 storage objects). Approved by Jacob Seabridge.
  Aborts if any table has gained rows since.
*/
begin;

do $$
declare
  t text;
  n bigint;
begin
  foreach t in array array['organizations','profiles','organization_members','projects',
    'project_assignments','project_updates','action_items','daily_reports',
    'estimate_imports','estimate_line_items','change_orders','activity_events']
  loop
    if to_regclass('public.' || t) is not null then
      execute format('select count(*) from public.%I', t) into n;
      if n > 0 then
        raise exception 'public.% has % rows; not removing the early dashboard schema', t, n;
      end if;
    end if;
  end loop;
end $$;

drop view if exists public.dashboard_summary;
drop view if exists public.dashboard_project_directory;

drop table if exists
  public.activity_events,
  public.change_orders,
  public.estimate_line_items,
  public.estimate_imports,
  public.daily_reports,
  public.action_items,
  public.project_updates,
  public.project_assignments,
  public.projects,
  public.organization_members,
  public.profiles,
  public.organizations
  cascade;

commit;
