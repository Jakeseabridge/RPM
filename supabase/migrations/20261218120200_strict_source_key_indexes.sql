-- RPM Sites upserts with ON CONFLICT (source_key), which needs a plain (not
-- partial) unique index, matching the original D1 indexes.
drop index if exists public.ar_records_source_idx;
create unique index ar_records_source_idx on public.ar_records (source_key);
drop index if exists public.current_jobs_source_idx;
create unique index current_jobs_source_idx on public.current_jobs (source_key);
