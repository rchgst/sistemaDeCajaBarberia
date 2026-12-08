create or replace function public.delete_client_account(p_profile_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then
    raise exception 'Solo administración puede eliminar cuentas cliente';
  end if;

  if not exists (
    select 1 from public.profiles
    where id = p_profile_id and role = 'client'
  ) then
    raise exception 'No encontramos esa cuenta cliente';
  end if;

  if exists (select 1 from public.appointments where client_id = p_profile_id) then
    raise exception 'No se puede borrar una cuenta con turnos asociados; desactivala para conservar el historial';
  end if;

  if exists (select 1 from public.barbers where profile_id = p_profile_id) then
    raise exception 'No se puede borrar una cuenta vinculada a un historial de barbero';
  end if;

  delete from auth.users where id = p_profile_id;
  if not found then
    raise exception 'No encontramos el usuario de autenticación';
  end if;
end;
$$;

revoke all on function public.delete_client_account(uuid) from public, anon;
grant execute on function public.delete_client_account(uuid) to authenticated;
