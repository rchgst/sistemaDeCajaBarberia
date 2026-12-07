create extension if not exists btree_gist;

create schema if not exists private;

create type public.user_role as enum ('client', 'barber', 'admin');
create type public.appointment_status as enum ('pending', 'confirmed', 'rejected', 'cancelled', 'completed', 'no_show');
create type public.payment_method as enum ('cash', 'transfer', 'debit', 'qr');
create type public.cash_movement_type as enum ('expense', 'withdrawal', 'advance');

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(trim(full_name)) between 2 and 100),
  phone text,
  role public.user_role not null default 'client',
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.barbers (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null unique references public.profiles(id) on delete restrict,
  display_name text not null check (char_length(trim(display_name)) between 2 and 100),
  commission_pct numeric(5,2) not null default 0 check (commission_pct between 0 and 100),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.services (
  id uuid primary key default gen_random_uuid(),
  name text not null unique check (char_length(trim(name)) between 2 and 100),
  price numeric(12,2) not null check (price >= 0),
  duration_min integer not null check (duration_min between 5 and 480),
  active boolean not null default true,
  created_at timestamptz not null default now()
);

create table public.barber_schedules (
  id uuid primary key default gen_random_uuid(),
  barber_id uuid not null references public.barbers(id) on delete restrict,
  weekday smallint not null check (weekday between 0 and 6),
  start_time time not null,
  end_time time not null,
  check (start_time < end_time),
  unique (barber_id, weekday, start_time, end_time)
);

create table public.time_off (
  id uuid primary key default gen_random_uuid(),
  barber_id uuid not null references public.barbers(id) on delete restrict,
  date_from date not null,
  date_to date not null,
  reason text,
  check (date_from <= date_to)
);

create table public.appointments (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null references public.profiles(id) on delete restrict,
  barber_id uuid not null references public.barbers(id) on delete restrict,
  service_id uuid not null references public.services(id) on delete restrict,
  starts_at timestamptz not null,
  ends_at timestamptz not null,
  status public.appointment_status not null default 'pending',
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (starts_at < ends_at),
  constraint appointments_no_barber_overlap
    exclude using gist (
      barber_id with =,
      tstzrange(starts_at, ends_at, '[)') with &&
    ) where (status in ('pending', 'confirmed'))
);

create table public.payments (
  id uuid primary key default gen_random_uuid(),
  appointment_id uuid references public.appointments(id) on delete restrict,
  barber_id uuid references public.barbers(id) on delete restrict,
  method public.payment_method not null,
  subtotal numeric(12,2) not null check (subtotal >= 0),
  tip numeric(12,2) not null default 0 check (tip >= 0),
  total numeric(12,2) generated always as (subtotal + tip) stored,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now(),
  voided_at timestamptz,
  void_reason text,
  check ((voided_at is null and void_reason is null) or (voided_at is not null and char_length(trim(void_reason)) > 0))
);

create table public.payment_items (
  id uuid primary key default gen_random_uuid(),
  payment_id uuid not null references public.payments(id) on delete restrict,
  service_id uuid references public.services(id) on delete set null,
  name_snapshot text not null,
  price_snapshot numeric(12,2) not null check (price_snapshot >= 0),
  created_at timestamptz not null default now()
);

create table public.cash_closings (
  id uuid primary key default gen_random_uuid(),
  date date not null unique,
  opening_float numeric(12,2) not null default 0 check (opening_float >= 0),
  expected_cash numeric(12,2) not null default 0,
  counted_cash numeric(12,2) not null check (counted_cash >= 0),
  difference numeric(12,2) generated always as (counted_cash - expected_cash) stored,
  closed_by uuid not null references public.profiles(id) on delete restrict,
  closed_at timestamptz not null default now(),
  notes text
);

create table public.cash_movements (
  id uuid primary key default gen_random_uuid(),
  type public.cash_movement_type not null,
  amount numeric(12,2) not null check (amount > 0),
  description text not null check (char_length(trim(description)) between 2 and 300),
  barber_id uuid references public.barbers(id) on delete restrict,
  created_by uuid not null references public.profiles(id) on delete restrict,
  created_at timestamptz not null default now()
);

create table public.audit_log (
  id bigint generated always as identity primary key,
  user_id uuid references public.profiles(id) on delete set null,
  action text not null,
  entity text not null,
  entity_id text not null,
  before jsonb,
  after jsonb,
  created_at timestamptz not null default now()
);

create table public.app_settings (
  id boolean primary key default true check (id),
  cancellation_min_hours smallint not null default 2 check (cancellation_min_hours between 0 and 48),
  updated_at timestamptz not null default now()
);
insert into public.app_settings (id) values (true);

create index appointments_client_starts_idx on public.appointments (client_id, starts_at desc);
create index appointments_barber_starts_idx on public.appointments (barber_id, starts_at);
create index payments_created_at_idx on public.payments (created_at);
create index payments_barber_created_idx on public.payments (barber_id, created_at);
create index cash_movements_created_at_idx on public.cash_movements (created_at);
create index audit_log_entity_created_idx on public.audit_log (entity, entity_id, created_at desc);

create or replace function private.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'admin' and p.active
  );
$$;

create or replace function private.current_barber_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select b.id
  from public.barbers b
  join public.profiles p on p.id = b.profile_id
  where p.id = (select auth.uid()) and p.role = 'barber' and p.active and b.active
  limit 1;
$$;

create or replace function private.is_client()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles p
    where p.id = (select auth.uid()) and p.role = 'client' and p.active
  );
$$;

create or replace function private.is_active_barber(target_barber_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.barbers b
    join public.profiles p on p.id = b.profile_id
    where b.id = target_barber_id and b.active and p.role = 'barber' and p.active
  );
$$;

create or replace function private.cancellation_min_hours()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select s.cancellation_min_hours::integer from public.app_settings s where s.id), 2);
$$;

grant usage on schema private to authenticated;
grant execute on function private.is_admin() to authenticated;
grant execute on function private.current_barber_id() to authenticated;
grant execute on function private.is_client() to authenticated;
grant execute on function private.is_active_barber(uuid) to authenticated;
grant execute on function private.cancellation_min_hours() to authenticated;

create view public.available_barbers as
select b.id, b.display_name
from public.barbers b
where (select private.is_active_barber(b.id)) and (select private.is_client());

create view public.available_barber_time_off as
select t.barber_id, t.date_from, t.date_to
from public.time_off t
join public.barbers b on b.id = t.barber_id
where (select private.is_active_barber(b.id)) and (select private.is_client());

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, role, active)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), 'Usuario'),
    'client',
    true
  );
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

create or replace function public.protect_profile_privileges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() = old.id and not private.is_admin() then
    if new.role is distinct from old.role or new.active is distinct from old.active then
      raise exception 'No se puede modificar el rol ni la habilitación de la cuenta';
    end if;
  end if;
  new.updated_at := now();
  return new;
end;
$$;

create trigger protect_profile_privileges
before update on public.profiles
for each row execute function public.protect_profile_privileges();

create or replace function public.guard_appointment_updates()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  min_hours integer := private.cancellation_min_hours();
begin
  if private.is_admin() then
    return new;
  end if;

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

create trigger guard_appointment_updates
before update on public.appointments
for each row execute function public.guard_appointment_updates();

create or replace function public.write_catalog_audit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  old_row jsonb;
  new_row jsonb;
  row_id text;
begin
  if tg_op <> 'INSERT' then old_row := to_jsonb(old); end if;
  if tg_op <> 'DELETE' then new_row := to_jsonb(new); end if;
  row_id := coalesce(new_row ->> 'id', old_row ->> 'id');
  insert into public.audit_log (user_id, action, entity, entity_id, before, after)
  values (auth.uid(), tg_op, tg_table_name, row_id, old_row, new_row);
  if tg_op = 'DELETE' then
    return old;
  end if;
  return new;
end;
$$;

create or replace function public.prevent_historical_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'Este registro no se puede borrar; desactivalo o anulalo para conservar el historial';
end;
$$;

create trigger services_no_delete
  before delete on public.services
  for each row execute function public.prevent_historical_delete();
create trigger barbers_no_delete
  before delete on public.barbers
  for each row execute function public.prevent_historical_delete();
create trigger payments_no_delete
  before delete on public.payments
  for each row execute function public.prevent_historical_delete();

create trigger services_audit
  after insert or update or delete on public.services
  for each row execute function public.write_catalog_audit();
create trigger barbers_audit
  after insert or update or delete on public.barbers
  for each row execute function public.write_catalog_audit();

alter table public.profiles enable row level security;
alter table public.barbers enable row level security;
alter table public.services enable row level security;
alter table public.barber_schedules enable row level security;
alter table public.time_off enable row level security;
alter table public.appointments enable row level security;
alter table public.payments enable row level security;
alter table public.payment_items enable row level security;
alter table public.cash_closings enable row level security;
alter table public.cash_movements enable row level security;
alter table public.audit_log enable row level security;
alter table public.app_settings enable row level security;

create policy profiles_read_self_or_admin on public.profiles
  for select to authenticated using (
    id = (select auth.uid())
    or (select private.is_admin())
    or exists (
      select 1 from public.appointments a
      where a.client_id = profiles.id and a.barber_id = (select private.current_barber_id())
    )
  );
create policy profiles_update_self_or_admin on public.profiles
  for update to authenticated using (id = (select auth.uid()) or (select private.is_admin()))
  with check (id = (select auth.uid()) or (select private.is_admin()));
create policy profiles_admin_insert on public.profiles
  for insert to authenticated with check ((select private.is_admin()));

create policy barbers_read on public.barbers
  for select to authenticated using (
    profile_id = (select auth.uid()) or (select private.is_admin())
  );
create policy barbers_admin_manage on public.barbers
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy services_read_active on public.services
  for select to authenticated using (active or (select private.is_admin()));
create policy services_admin_manage on public.services
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy barber_schedules_read on public.barber_schedules
  for select to authenticated using (
    barber_id = (select private.current_barber_id())
    or (select private.is_admin())
    or (
      (select private.is_client())
      and (select private.is_active_barber(barber_id))
    )
  );
create policy barber_schedules_admin_manage on public.barber_schedules
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy time_off_read on public.time_off
  for select to authenticated using (
    barber_id = (select private.current_barber_id()) or (select private.is_admin())
  );
create policy time_off_admin_manage on public.time_off
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy appointments_read_client_barber_admin on public.appointments
  for select to authenticated using (
    client_id = (select auth.uid())
    or barber_id = (select private.current_barber_id())
    or (select private.is_admin())
  );
create policy appointments_client_create on public.appointments
  for insert to authenticated with check (
    client_id = (select auth.uid()) and status = 'pending'
  );
create policy appointments_client_cancel on public.appointments
  for update to authenticated using (
    client_id = (select auth.uid()) and status in ('pending', 'confirmed')
  ) with check (client_id = (select auth.uid()) and status = 'cancelled');
create policy appointments_barber_update on public.appointments
  for update to authenticated using (
    barber_id = (select private.current_barber_id()) and status in ('pending', 'confirmed')
  ) with check (
    barber_id = (select private.current_barber_id())
    and status in ('confirmed', 'rejected', 'completed', 'no_show')
  );
create policy appointments_admin_manage on public.appointments
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create policy payments_read_barber_or_admin on public.payments
  for select to authenticated using (
    barber_id = (select private.current_barber_id()) or (select private.is_admin())
  );
create policy payments_barber_create on public.payments
  for insert to authenticated with check (
    created_by = (select auth.uid())
    and barber_id = (select private.current_barber_id())
  );
create policy payments_admin_manage on public.payments
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy payment_items_read_barber_or_admin on public.payment_items
  for select to authenticated using (
    exists (
      select 1 from public.payments p
      where p.id = payment_id
        and (p.barber_id = (select private.current_barber_id()) or (select private.is_admin()))
    )
  );
create policy payment_items_create_barber_or_admin on public.payment_items
  for insert to authenticated with check (
    exists (
      select 1 from public.payments p
      where p.id = payment_id
        and (p.barber_id = (select private.current_barber_id()) or (select private.is_admin()))
    )
  );

create policy cash_closings_admin_only on public.cash_closings
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy cash_movements_read_owner_or_admin on public.cash_movements
  for select to authenticated using (
    (barber_id = (select private.current_barber_id())) or (select private.is_admin())
  );
create policy cash_movements_admin_manage on public.cash_movements
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy audit_log_admin_read on public.audit_log
  for select to authenticated using ((select private.is_admin()));
create policy app_settings_admin_manage on public.app_settings
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

revoke all on all tables in schema public from anon, authenticated;
grant select, update on public.profiles to authenticated;
grant insert on public.profiles to authenticated;
grant select, insert, update on public.barbers, public.services, public.barber_schedules, public.time_off to authenticated;
grant select, insert, update on public.appointments to authenticated;
grant select, insert, update on public.payments to authenticated;
grant select, insert on public.payment_items to authenticated;
grant select, insert, update on public.cash_closings, public.cash_movements to authenticated;
grant select on public.audit_log to authenticated;
grant select on public.available_barbers, public.available_barber_time_off to authenticated;
grant select, update on public.app_settings to authenticated;

revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.protect_profile_privileges() from public, anon, authenticated;
revoke all on function public.guard_appointment_updates() from public, anon, authenticated;
revoke all on function public.write_catalog_audit() from public, anon, authenticated;
revoke all on function public.prevent_historical_delete() from public, anon, authenticated;
