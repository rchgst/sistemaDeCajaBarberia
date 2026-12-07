-- Reassert current guards independently of the original schema migration version.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, phone, role, active)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), 'Usuario'),
    nullif(trim(new.raw_user_meta_data ->> 'phone'), ''),
    'client',
    true
  );
  return new;
end;
$$;
revoke all on function public.handle_new_user() from public, anon, authenticated;

create or replace function public.guard_appointment_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  service_duration integer;
  local_start timestamp;
  local_end timestamp;
  local_date date;
  local_weekday smallint;
begin
  if private.is_admin() then return new; end if;
  if not exists (
    select 1 from public.profiles p
    where p.id = auth.uid() and p.role = 'client' and p.active
  ) then raise exception 'Solo una cuenta de cliente activa puede solicitar turnos'; end if;
  if not private.is_active_barber(new.barber_id) then raise exception 'El barbero no está disponible para nuevas reservas'; end if;
  select s.duration_min into service_duration from public.services s where s.id = new.service_id and s.active;
  if service_duration is null then raise exception 'El servicio no está disponible'; end if;
  if new.starts_at <= now() or new.ends_at <> new.starts_at + make_interval(mins => service_duration) then
    raise exception 'El horario del turno no coincide con la duración del servicio';
  end if;
  local_start := new.starts_at at time zone 'America/Argentina/Buenos_Aires';
  local_end := new.ends_at at time zone 'America/Argentina/Buenos_Aires';
  local_date := local_start::date;
  local_weekday := extract(dow from local_start)::smallint;
  if not exists (
    select 1 from public.barber_schedules s
    where s.barber_id = new.barber_id and s.weekday = local_weekday
      and s.start_time <= local_start::time and s.end_time >= local_end::time
  ) then raise exception 'El barbero no atiende en ese horario'; end if;
  if exists (
    select 1 from public.time_off t
    where t.barber_id = new.barber_id and local_date between t.date_from and t.date_to
  ) then raise exception 'El barbero no está disponible ese día'; end if;
  return new;
end;
$$;
drop trigger if exists guard_appointment_insert on public.appointments;
create trigger guard_appointment_insert before insert on public.appointments
for each row execute function public.guard_appointment_insert();
revoke all on function public.guard_appointment_insert() from public, anon, authenticated;

create or replace function public.guard_appointment_updates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  min_hours integer := private.cancellation_min_hours();
begin
  new.updated_at := now();
  if private.is_admin() then return new; end if;

  if old.client_id = auth.uid() then
    if old.status not in ('pending', 'confirmed')
       or new.status <> 'cancelled'
       or new.id is distinct from old.id
       or new.client_id is distinct from old.client_id
       or new.barber_id is distinct from old.barber_id
       or new.service_id is distinct from old.service_id
       or new.starts_at is distinct from old.starts_at
       or new.ends_at is distinct from old.ends_at
       or new.notes is distinct from old.notes then
      raise exception 'El cliente solo puede cancelar sus turnos pendientes o confirmados';
    end if;
    if old.starts_at <= now() + make_interval(hours => min_hours) then
      raise exception 'El turno solo se puede cancelar con al menos % horas de anticipación', min_hours;
    end if;
    return new;
  end if;

  if old.barber_id = private.current_barber_id() then
    if old.status not in ('pending', 'confirmed')
       or new.status not in ('confirmed', 'rejected', 'completed', 'no_show')
       or (new.status = 'completed' and coalesce(current_setting('app.payment_rpc', true), '') <> 'on')
       or (new.status = 'no_show' and (old.status <> 'confirmed' or old.starts_at > now()))
       or new.id is distinct from old.id
       or new.client_id is distinct from old.client_id
       or new.barber_id is distinct from old.barber_id
       or new.service_id is distinct from old.service_id
       or new.starts_at is distinct from old.starts_at
       or new.ends_at is distinct from old.ends_at then
      raise exception 'El barbero no puede modificar estos datos del turno';
    end if;
    return new;
  end if;

  raise exception 'No tenés permiso para modificar este turno';
end;
$$;
drop trigger if exists guard_appointment_updates on public.appointments;
create trigger guard_appointment_updates before update on public.appointments
for each row execute function public.guard_appointment_updates();
revoke all on function public.guard_appointment_updates() from public, anon, authenticated;
