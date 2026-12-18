-- Supabase advisor fixes after the core schema went live (2026-12-18).
create index schedule_assignments_crew_idx on public.schedule_assignments (crew_id);

drop policy users_admin_write on public.users;
create policy users_admin_insert on public.users for insert to authenticated with check (public.rpm_is_office_admin());
create policy users_admin_update on public.users for update to authenticated using (public.rpm_is_office_admin()) with check (public.rpm_is_office_admin());
create policy users_admin_delete on public.users for delete to authenticated using (public.rpm_is_office_admin());

drop policy members_admin_write on public.project_members;
create policy members_admin_insert on public.project_members for insert to authenticated with check (public.rpm_is_office_admin());
create policy members_admin_update on public.project_members for update to authenticated using (public.rpm_is_office_admin()) with check (public.rpm_is_office_admin());
create policy members_admin_delete on public.project_members for delete to authenticated using (public.rpm_is_office_admin());
