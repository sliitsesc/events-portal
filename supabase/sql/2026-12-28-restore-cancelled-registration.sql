-- Issue #97. Apply after 2026-12-22-safe-remaining-seat-counts.sql
-- (or the current schema.sql). The existing capacity trigger counts both
-- registered and confirmed seats. Lock the event before changing a registration,
-- just like cancel_event_registration, so competing seat changes are serialized.

create or replace function public.restore_event_registration(p_registration_id uuid)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  actor_id uuid := (select auth.uid());
  target_event_id uuid;
  target_status public.event_status;
  closes_at timestamptz;
begin
  if actor_id is null or not public.is_current_user_admin() then
    raise exception 'NOT_AUTHORIZED' using errcode = '42501';
  end if;

  select r.event_id into target_event_id
  from public.event_registrations r
  where r.id = p_registration_id
    and r.status = 'cancelled';

  if target_event_id is null then
    return false;
  end if;

  select e.status, coalesce(e.end_at, e.start_at)
  into target_status, closes_at
  from public.events e
  where e.id = target_event_id
  for update;

  -- Same rule as self-registration: only published events that have not ended.
  if target_status <> 'published' or closes_at <= now() then
    raise exception 'REGISTRATION_CLOSED' using errcode = 'P0001';
  end if;

  -- The capacity trigger enforces the seat limit atomically and raises EVENT_FULL.
  -- Recheck the cancelled status after locking: a competing restore may have won.
  update public.event_registrations r
  set status = 'registered'
  where r.id = p_registration_id
    and r.event_id = target_event_id
    and r.status = 'cancelled';

  if not found then
    return false;
  end if;

  -- In the same transaction: an audit failure also rolls back the restore.
  insert into public.audit_logs (admin_id, action_description)
  values (
    actor_id,
    jsonb_build_object(
      'at', now(),
      'action', 'REGISTRATION_RESTORED',
      'targetType', 'registration',
      'targetId', p_registration_id,
      'details', jsonb_build_object(
        'eventId', target_event_id,
        'previousStatus', 'cancelled',
        'newStatus', 'registered'
      )
    )::text
  );

  return true;
end;
$$;

revoke all on function public.restore_event_registration(uuid) from public, anon, authenticated;
grant execute on function public.restore_event_registration(uuid) to authenticated;

-- Direct REST updates must not bypass the restore transaction/audit. A
-- SECURITY DEFINER restore runs as the database function owner, not the API role.
create or replace function public.require_restore_registration_rpc()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if current_user in ('authenticated', 'anon') then
    raise exception 'Use restore_event_registration to restore cancelled registrations'
      using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists event_registrations_require_restore_rpc on public.event_registrations;
create trigger event_registrations_require_restore_rpc
before update of status on public.event_registrations
for each row
when (old.status = 'cancelled' and new.status = 'registered')
execute function public.require_restore_registration_rpc();


notify pgrst, 'reload schema';
