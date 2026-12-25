-- NIC retention policy: clear profiles.nic_number 30 days after the student's
-- most recent industry visit has ended, unless they are registered for an
-- upcoming industry visit.
-- Apply in the Supabase SQL Editor (as the postgres role) after schema.sql.
-- Safe to re-run.

create or replace function public.clear_expired_nic_numbers(p_retention_days integer default 30)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  cleared_count integer := 0;
  cutoff timestamptz;
begin
  if p_retention_days is null or p_retention_days < 1 then
    raise exception 'p_retention_days must be at least 1' using errcode = '22023';
  end if;

  cutoff := now() - make_interval(days => p_retention_days);

  update public.profiles p
  set nic_number = null
  where p.nic_number is not null
    and not exists (
      select 1
      from public.event_registrations r
      join public.events e on e.id = r.event_id
      where r.user_id = p.id
        and r.status in ('registered', 'confirmed', 'pending')
        and e.type = 'industry_visit'
        and coalesce(e.end_at, e.start_at) > cutoff
    )
    and (
      exists (
        select 1
        from public.event_registrations r
        join public.events e on e.id = r.event_id
        where r.user_id = p.id
          and r.status in ('registered', 'confirmed', 'pending')
          and e.type = 'industry_visit'
      )
      or p.updated_at <= cutoff
    );

  get diagnostics cleared_count = row_count;
  return cleared_count;
end;
$$;

revoke all on function public.clear_expired_nic_numbers(integer) from public, anon, authenticated;

-- Schedule a daily cleanup at 03:00 UTC using pg_cron when available.
do $$
begin
  create extension if not exists pg_cron;
  if exists (select 1 from cron.job where jobname = 'clear-expired-nic-numbers') then
    perform cron.unschedule('clear-expired-nic-numbers');
  end if;
  perform cron.schedule(
    'clear-expired-nic-numbers',
    '0 3 * * *',
    'select public.clear_expired_nic_numbers(30);'
  );
exception
  when insufficient_privilege or undefined_file or invalid_schema_name or undefined_table then
    raise notice 'pg_cron is not available; schedule public.clear_expired_nic_numbers(30) manually.';
end $$;

notify pgrst, 'reload schema';
