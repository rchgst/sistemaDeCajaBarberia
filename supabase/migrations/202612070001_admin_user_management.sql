-- Allow administration to remove schedules and time off while RLS keeps the actions admin-only.
grant delete on public.barber_schedules, public.time_off to authenticated;

create or replace function public.demote_barber(p_profile_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Solo administración puede cambiar roles de barberos';
  end if;

  update public.profiles
  set role = 'client'
  where id = p_profile_id and role = 'barber';
  if not found then
    raise exception 'No encontramos una cuenta de barbero';
  end if;

  update public.barbers
  set active = false
  where profile_id = p_profile_id;
end;
$$;

revoke all on function public.demote_barber(uuid) from public, anon;
grant execute on function public.demote_barber(uuid) to authenticated;
