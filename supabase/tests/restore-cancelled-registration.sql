-- Issue #97 regression tests. Run ONLY on your own development database,
-- after applying the baseline schema and restore migration. All fixtures and
-- changes are rolled back; an assertion failure aborts the transaction.
begin;

insert into auth.users (id, email)
values
  ('97000000-0000-4000-8000-000000000001', 'restore-admin@example.invalid'),
  ('97000000-0000-4000-8000-000000000002', 'restore-student@example.invalid'),
  ('97000000-0000-4000-8000-000000000003', 'restore-volunteer@example.invalid'),
  ('97000000-0000-4000-8000-000000000004', 'restore-other@example.invalid');

insert into public.profiles (id, email, is_admin, is_volunteer)
values
  ('97000000-0000-4000-8000-000000000001', 'restore-admin@example.invalid', true, false),
  ('97000000-0000-4000-8000-000000000002', 'restore-student@example.invalid', false, false),
  ('97000000-0000-4000-8000-000000000003', 'restore-volunteer@example.invalid', false, true),
  ('97000000-0000-4000-8000-000000000004', 'restore-other@example.invalid', false, false);

insert into public.events (id, slug, title, description, start_at, capacity, status)
values
  ('97000000-0000-4000-8000-000000000011', 'restore-test-free', 'Free seat', 'Test', now() + interval '2 days', 1, 'published'),
  ('97000000-0000-4000-8000-000000000012', 'restore-test-full', 'Full event', 'Test', now() + interval '2 days', 1, 'published'),
  ('97000000-0000-4000-8000-000000000013', 'restore-test-unlimited', 'Unlimited', 'Test', now() + interval '2 days', null, 'published'),
  ('97000000-0000-4000-8000-000000000014', 'restore-test-ended', 'Ended', 'Test', now() - interval '2 days', null, 'published'),
  ('97000000-0000-4000-8000-000000000015', 'restore-test-draft', 'Draft', 'Test', now() + interval '2 days', null, 'draft'),
  ('97000000-0000-4000-8000-000000000016', 'restore-test-archived', 'Archived', 'Test', now() + interval '2 days', null, 'archived');

insert into public.event_registrations (id, event_id, user_id, status)
values
  ('97000000-0000-4000-8000-000000000021', '97000000-0000-4000-8000-000000000011', '97000000-0000-4000-8000-000000000002', 'cancelled'),
  ('97000000-0000-4000-8000-000000000022', '97000000-0000-4000-8000-000000000012', '97000000-0000-4000-8000-000000000002', 'cancelled'),
  ('97000000-0000-4000-8000-000000000023', '97000000-0000-4000-8000-000000000012', '97000000-0000-4000-8000-000000000004', 'confirmed'),
  ('97000000-0000-4000-8000-000000000024', '97000000-0000-4000-8000-000000000013', '97000000-0000-4000-8000-000000000002', 'cancelled'),
  ('97000000-0000-4000-8000-000000000025', '97000000-0000-4000-8000-000000000013', '97000000-0000-4000-8000-000000000004', 'pending'),
  ('97000000-0000-4000-8000-000000000026', '97000000-0000-4000-8000-000000000013', '97000000-0000-4000-8000-000000000003', 'cancelled'),
  ('97000000-0000-4000-8000-000000000027', '97000000-0000-4000-8000-000000000011', '97000000-0000-4000-8000-000000000004', 'cancelled'),
  ('97000000-0000-4000-8000-000000000028', '97000000-0000-4000-8000-000000000014', '97000000-0000-4000-8000-000000000002', 'cancelled'),
  ('97000000-0000-4000-8000-000000000029', '97000000-0000-4000-8000-000000000015', '97000000-0000-4000-8000-000000000002', 'cancelled'),
  ('97000000-0000-4000-8000-000000000030', '97000000-0000-4000-8000-000000000016', '97000000-0000-4000-8000-000000000002', 'cancelled');

-- Test actual API database roles, not just a SQL editor owner session.
set local role anon;
do $$ begin
  perform public.restore_event_registration('97000000-0000-4000-8000-000000000021');
  raise exception 'Anonymous restore unexpectedly succeeded';
exception when insufficient_privilege then null;
end $$;
reset role;

set local role authenticated;
select set_config('request.jwt.claim.sub', '', true);
do $$ begin
  perform public.restore_event_registration('97000000-0000-4000-8000-000000000021');
  raise exception 'Unauthenticated caller unexpectedly restored registration';
exception when insufficient_privilege then null;
end $$;

select set_config('request.jwt.claim.sub', '97000000-0000-4000-8000-000000000002', true);
do $$ begin
  perform public.restore_event_registration('97000000-0000-4000-8000-000000000021');
  raise exception 'Student restore unexpectedly succeeded';
exception when insufficient_privilege then null;
end $$;

select set_config('request.jwt.claim.sub', '97000000-0000-4000-8000-000000000003', true);
do $$ begin
  perform public.restore_event_registration('97000000-0000-4000-8000-000000000021');
  raise exception 'Volunteer restore unexpectedly succeeded';
exception when insufficient_privilege then null;
end $$;
do $$ begin
  update public.event_registrations set status = 'registered'
  where id = '97000000-0000-4000-8000-000000000021';
  raise exception 'Volunteer direct update unexpectedly succeeded';
exception when insufficient_privilege then null;
end $$;

select set_config('request.jwt.claim.sub', '97000000-0000-4000-8000-000000000001', true);
do $$ begin
  update public.event_registrations set status = 'registered'
  where id = '97000000-0000-4000-8000-000000000021';
  raise exception 'Admin bypassed restore RPC';
exception when insufficient_privilege then null;
end $$;

do $$ begin
  if public.restore_event_registration('97000000-0000-4000-8000-000000000021') is distinct from true then
    raise exception 'Available seat restore failed';
  end if;
  if public.restore_event_registration('97000000-0000-4000-8000-000000000021') is distinct from false then
    raise exception 'Repeated restore should return false';
  end if;
  if public.restore_event_registration('97000000-0000-4000-8000-000000000025') is distinct from false then
    raise exception 'Pending registration should not restore';
  end if;
  if public.restore_event_registration('97000000-0000-4000-8000-000000000099') is distinct from false then
    raise exception 'Missing registration should not restore';
  end if;
  if public.restore_event_registration('97000000-0000-4000-8000-000000000024') is distinct from true then
    raise exception 'Unlimited event restore failed';
  end if;
end $$;

do $$ begin
  perform public.restore_event_registration('97000000-0000-4000-8000-000000000022');
  raise exception 'Full event restore unexpectedly succeeded';
exception when raise_exception then
  if sqlerrm <> 'EVENT_FULL' then raise; end if;
end $$;

do $$ begin
  perform public.restore_event_registration('97000000-0000-4000-8000-000000000027');
  raise exception 'Registered seat must consume capacity';
exception when raise_exception then
  if sqlerrm <> 'EVENT_FULL' then raise; end if;
end $$;

-- Restores follow the self-registration rule: published events that have not ended.
do $$ begin
  perform public.restore_event_registration('97000000-0000-4000-8000-000000000028');
  raise exception 'Ended event restore unexpectedly succeeded';
exception when raise_exception then
  if sqlerrm <> 'REGISTRATION_CLOSED' then raise; end if;
end $$;

do $$ begin
  perform public.restore_event_registration('97000000-0000-4000-8000-000000000029');
  raise exception 'Draft event restore unexpectedly succeeded';
exception when raise_exception then
  if sqlerrm <> 'REGISTRATION_CLOSED' then raise; end if;
end $$;

do $$ begin
  perform public.restore_event_registration('97000000-0000-4000-8000-000000000030');
  raise exception 'Archived event restore unexpectedly succeeded';
exception when raise_exception then
  if sqlerrm <> 'REGISTRATION_CLOSED' then raise; end if;
end $$;

reset role;
select set_config('request.jwt.claim.sub', '', true);

-- Simulate a failed audit insert; neither the restore nor its audit may persist.
create function pg_temp.reject_restore_audit()
returns trigger language plpgsql as $$
begin
  if new.action_description::jsonb ->> 'targetId' = '97000000-0000-4000-8000-000000000026' then
    raise exception 'TEST_AUDIT_FAILURE';
  end if;
  return new;
end;
$$;

create trigger issue97_test_audit_failure before insert on public.audit_logs
for each row execute function pg_temp.reject_restore_audit();

set local role authenticated;
select set_config('request.jwt.claim.sub', '97000000-0000-4000-8000-000000000001', true);
do $$ begin
  perform public.restore_event_registration('97000000-0000-4000-8000-000000000026');
  raise exception 'Restore should roll back when audit fails';
exception when raise_exception then
  if sqlerrm <> 'TEST_AUDIT_FAILURE' then raise; end if;
end $$;
reset role;

do $$ begin
  if (select count(*) from public.event_registrations
      where id in ('97000000-0000-4000-8000-000000000021',
                   '97000000-0000-4000-8000-000000000024')
        and status = 'registered' and attended = false) <> 2 then
    raise exception 'Restored ticket IDs or status/attendance were not preserved';
  end if;

  if (select count(*) from public.event_registrations
      where id in ('97000000-0000-4000-8000-000000000022',
                   '97000000-0000-4000-8000-000000000026',
                   '97000000-0000-4000-8000-000000000027',
                   '97000000-0000-4000-8000-000000000028',
                   '97000000-0000-4000-8000-000000000029',
                   '97000000-0000-4000-8000-000000000030')
        and status = 'cancelled') <> 6 then
    raise exception 'Refused or failed audit restore changed a registration';
  end if;

  if (with fixture_logs as materialized (
        select action_description::jsonb as entry
        from public.audit_logs
        where admin_id = '97000000-0000-4000-8000-000000000001'
      )
      select count(*) from fixture_logs
      where entry ->> 'action' = 'REGISTRATION_RESTORED'
        and entry ->> 'targetType' = 'registration'
        and entry -> 'details' ->> 'previousStatus' = 'cancelled'
        and entry -> 'details' ->> 'newStatus' = 'registered') <> 2 then
    raise exception 'Expected exactly two successful restore audit entries';
  end if;

  if exists (
    select r.id from public.event_registrations r
    where r.id in ('97000000-0000-4000-8000-000000000021',
                   '97000000-0000-4000-8000-000000000024')
      and (select count(*) from public.audit_logs a
           where a.admin_id = '97000000-0000-4000-8000-000000000001'
             and a.action_description like '%' || r.id::text || '%'
             and a.action_description like '%' || r.event_id::text || '%') <> 1
  ) then
    raise exception 'Expected one audit entry per restored registration and event';
  end if;

  if exists (select 1 from public.audit_logs
      where action_description like '%97000000-0000-4000-8000-000000000022%'
         or action_description like '%97000000-0000-4000-8000-000000000026%'
         or action_description like '%97000000-0000-4000-8000-000000000027%'
         or action_description like '%97000000-0000-4000-8000-000000000028%'
         or action_description like '%97000000-0000-4000-8000-000000000029%'
         or action_description like '%97000000-0000-4000-8000-000000000030%') then
    raise exception 'Failed restore must not have an audit entry';
  end if;
end $$;

rollback;
select 'Issue #97 SQL regression tests passed; fixtures rolled back.' as result;
