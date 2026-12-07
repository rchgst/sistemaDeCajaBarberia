-- Scheduling, point-of-sale, cash control, administration and product stock.

create view public.client_barber_names as
select b.id, b.display_name
from public.barbers b
where (select private.is_client());

revoke all on public.client_barber_names from public, anon, authenticated;
grant select on public.client_barber_names to authenticated;

create or replace function public.get_cancellation_min_hours()
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select private.cancellation_min_hours();
$$;
revoke all on function public.get_cancellation_min_hours() from public, anon;
grant execute on function public.get_cancellation_min_hours() to authenticated;

alter table public.payments add column commission_pct_snapshot numeric(5,2) not null default 0
  check (commission_pct_snapshot between 0 and 100);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  sku text unique,
  name text not null check (char_length(trim(name)) between 2 and 120),
  description text,
  price numeric(12,2) not null check (price >= 0),
  stock integer not null default 0 check (stock >= 0),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.payment_items add column product_id uuid references public.products(id) on delete set null;
alter table public.payment_items add column quantity integer not null default 1 check (quantity > 0);
alter table public.payment_items add constraint payment_items_one_catalog_item
  check (num_nonnulls(service_id, product_id) = 1);

alter table public.cash_closings drop constraint if exists cash_closings_date_key;
alter table public.cash_closings add column reopened_at timestamptz;
alter table public.cash_closings add column reopened_by uuid references public.profiles(id) on delete restrict;
alter table public.cash_closings add column reopen_reason text;
alter table public.cash_closings add constraint cash_closings_reopen_fields
  check ((reopened_at is null and reopened_by is null and reopen_reason is null)
    or (reopened_at is not null and reopened_by is not null and char_length(trim(reopen_reason)) > 0));
create unique index cash_closings_one_open_per_day on public.cash_closings (date) where reopened_at is null;

create index payments_active_by_date_idx on public.payments ((created_at at time zone 'America/Argentina/Buenos_Aires')) where voided_at is null;
create unique index payments_one_active_per_appointment on public.payments (appointment_id)
  where appointment_id is not null and voided_at is null;
create index products_active_name_idx on public.products (name) where active;

alter table public.products enable row level security;

drop policy services_read_active on public.services;
create policy services_read_active on public.services
  for select to authenticated using (
    active
    or (select private.is_admin())
    or exists (
      select 1 from public.appointments a
      where a.service_id = services.id
        and (a.client_id = (select auth.uid()) or a.barber_id = (select private.current_barber_id()))
    )
  );

create policy products_read_active on public.products
  for select to authenticated using (
    (active and (select private.current_barber_id()) is not null)
    or (select private.is_admin())
  );
create policy products_admin_manage on public.products
  for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));

create or replace function public.save_barber(
  p_profile_id uuid,
  p_display_name text,
  p_commission_pct numeric,
  p_active boolean
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  barber_id uuid;
  target_role public.user_role;
begin
  if not private.is_admin() then raise exception 'Solo administración puede guardar barberos'; end if;
  if char_length(trim(coalesce(p_display_name, ''))) < 2 or p_commission_pct < 0 or p_commission_pct > 100 then
    raise exception 'Revisá el nombre y la comisión';
  end if;
  select p.role into target_role from public.profiles p where p.id = p_profile_id for update;
  if not found or target_role = 'admin' then raise exception 'Elegí una cuenta de cliente o barbero'; end if;
  update public.profiles set role = 'barber', active = p_active where id = p_profile_id;
  insert into public.barbers (profile_id, display_name, commission_pct, active)
  values (p_profile_id, trim(p_display_name), p_commission_pct, p_active)
  on conflict (profile_id) do update set
    display_name = excluded.display_name,
    commission_pct = excluded.commission_pct,
    active = excluded.active
  returning id into barber_id;
  return barber_id;
end;
$$;
grant execute on function public.save_barber(uuid, text, numeric, boolean) to authenticated;

create or replace function public.guard_payment_update()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  payment_date date;
begin
  if current_setting('app.payment_rpc', true) = 'on' then
    return new;
  end if;
  if not private.is_admin() then
    raise exception 'Solo administración puede anular cobros';
  end if;
  if old.voided_at is not null or new.voided_at is null or new.void_reason is null
     or char_length(trim(new.void_reason)) < 3
     or new.id is distinct from old.id
     or new.appointment_id is distinct from old.appointment_id
     or new.barber_id is distinct from old.barber_id
     or new.method is distinct from old.method
     or new.subtotal is distinct from old.subtotal
     or new.tip is distinct from old.tip
     or new.commission_pct_snapshot is distinct from old.commission_pct_snapshot
     or new.created_by is distinct from old.created_by
     or new.created_at is distinct from old.created_at then
    raise exception 'El cobro solo puede anularse una vez e indicando un motivo';
  end if;
  payment_date := (old.created_at at time zone 'America/Argentina/Buenos_Aires')::date;
  perform pg_advisory_xact_lock(hashtext(payment_date::text));
  if exists (select 1 from public.cash_closings c where c.date = payment_date and c.reopened_at is null) then
    raise exception 'Reabrí el cierre de caja de ese día antes de anular el cobro';
  end if;
  update public.products p
  set stock = p.stock + items.quantity, updated_at = now()
  from (
    select pi.product_id, sum(pi.quantity)::integer as quantity
    from public.payment_items pi
    where pi.payment_id = old.id and pi.product_id is not null
    group by pi.product_id
  ) items
  where p.id = items.product_id;
  new.voided_at := now();
  return new;
end;
$$;

create trigger payments_guard_update
before update on public.payments
for each row execute function public.guard_payment_update();

create trigger payments_audit
  after insert or update on public.payments
  for each row execute function public.write_catalog_audit();

create or replace function public.guard_cash_movement_insert()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  movement_date date;
begin
  if not private.is_admin() then
    raise exception 'Solo administración puede registrar movimientos de caja';
  end if;
  new.created_by := auth.uid();
  new.created_at := now();
  movement_date := (new.created_at at time zone 'America/Argentina/Buenos_Aires')::date;
  perform pg_advisory_xact_lock(hashtext(movement_date::text));
  if exists (select 1 from public.cash_closings c where c.date = movement_date and c.reopened_at is null) then
    raise exception 'La caja de ese día ya está cerrada';
  end if;
  return new;
end;
$$;
create trigger cash_movements_guard_insert
before insert on public.cash_movements
for each row execute function public.guard_cash_movement_insert();

create or replace function public.record_payment(
  p_method public.payment_method,
  p_tip numeric default 0,
  p_items jsonb default '[]'::jsonb,
  p_appointment_id uuid default null,
  p_barber_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  payment_id uuid := gen_random_uuid();
  actual_barber_id uuid;
  appointment_service_id uuid;
  appointment_status public.appointment_status;
  appointment_starts_at timestamptz;
  item jsonb;
  item_type text;
  item_id uuid;
  item_quantity integer;
  commission_snapshot numeric(5,2) := 0;
  service_row record;
  product_row record;
  line_total numeric(12,2);
  subtotal_value numeric(12,2) := 0;
  has_line boolean := false;
  business_date date := (now() at time zone 'America/Argentina/Buenos_Aires')::date;
begin
  if not private.is_admin() and private.current_barber_id() is null then
    raise exception 'No tenés permiso para registrar cobros';
  end if;
  if p_tip is null or p_tip < 0 or jsonb_typeof(p_items) <> 'array' then
    raise exception 'Revisá los servicios, productos y propina';
  end if;

  perform pg_advisory_xact_lock(hashtext(business_date::text));
  if exists (select 1 from public.cash_closings c where c.date = business_date and c.reopened_at is null) then
    raise exception 'La caja de hoy ya está cerrada';
  end if;

  if p_appointment_id is not null then
    select a.barber_id, a.service_id, a.status, a.starts_at
      into actual_barber_id, appointment_service_id, appointment_status, appointment_starts_at
    from public.appointments a where a.id = p_appointment_id for update;
    if not found or appointment_status <> 'confirmed' then
      raise exception 'El turno no existe o no está confirmado';
    end if;
    if appointment_starts_at > now() then raise exception 'No se puede cobrar un turno que todavía no empezó'; end if;
    if not private.is_admin() and actual_barber_id <> private.current_barber_id() then
      raise exception 'Solo podés cobrar tus propios turnos';
    end if;
    if exists (select 1 from public.payments p where p.appointment_id = p_appointment_id and p.voided_at is null) then
      raise exception 'El turno ya tiene un cobro vigente';
    end if;
  else
    actual_barber_id := case when private.is_admin() then p_barber_id else private.current_barber_id() end;
    if not private.is_admin() and p_barber_id is not null and p_barber_id <> actual_barber_id then
      raise exception 'Solo podés registrar cobros a tu nombre';
    end if;
  end if;

  if actual_barber_id is not null then
    select b.commission_pct into commission_snapshot from public.barbers b where b.id = actual_barber_id;
    commission_snapshot := coalesce(commission_snapshot, 0);
  end if;
  perform set_config('app.payment_rpc', 'on', true);
  insert into public.payments (id, appointment_id, barber_id, method, subtotal, tip, commission_pct_snapshot, created_by)
  values (payment_id, p_appointment_id, actual_barber_id, p_method, 0, p_tip, commission_snapshot, auth.uid());

  if appointment_service_id is not null then
    select s.name, s.price into service_row from public.services s where s.id = appointment_service_id;
    insert into public.payment_items (payment_id, service_id, name_snapshot, price_snapshot, quantity)
    values (payment_id, appointment_service_id, service_row.name, service_row.price, 1);
    subtotal_value := subtotal_value + service_row.price;
    has_line := true;
  end if;

  for item in select value from jsonb_array_elements(p_items)
  loop
    item_type := item ->> 'type';
    item_id := (item ->> 'id')::uuid;
    item_quantity := coalesce((item ->> 'quantity')::integer, 1);
    if item_quantity < 1 or item_quantity > 99 then
      raise exception 'La cantidad debe estar entre 1 y 99';
    end if;

    if item_type = 'service' then
      select s.id, s.name, s.price into service_row
      from public.services s where s.id = item_id and s.active;
      if not found then raise exception 'Uno de los servicios ya no está disponible'; end if;
      insert into public.payment_items (payment_id, service_id, name_snapshot, price_snapshot, quantity)
      values (payment_id, service_row.id, service_row.name, service_row.price, item_quantity);
      subtotal_value := subtotal_value + service_row.price * item_quantity;
      has_line := true;
    elsif item_type = 'product' then
      select p.id, p.name, p.price, p.stock into product_row
      from public.products p where p.id = item_id and p.active for update;
      if not found then raise exception 'Uno de los productos ya no está disponible'; end if;
      if product_row.stock < item_quantity then raise exception 'No hay stock suficiente de %', product_row.name; end if;
      update public.products set stock = stock - item_quantity, updated_at = now() where id = product_row.id;
      insert into public.payment_items (payment_id, product_id, name_snapshot, price_snapshot, quantity)
      values (payment_id, product_row.id, product_row.name, product_row.price, item_quantity);
      subtotal_value := subtotal_value + product_row.price * item_quantity;
      has_line := true;
    else
      raise exception 'El tipo de artículo no es válido';
    end if;
  end loop;

  if not has_line then
    raise exception 'Agregá al menos un servicio o producto';
  end if;
  update public.payments set subtotal = subtotal_value where id = payment_id;
  if p_appointment_id is not null then
    update public.appointments set status = 'completed', updated_at = now() where id = p_appointment_id;
  end if;
  return payment_id;
end;
$$;

create or replace function public.void_payment(p_payment_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'Solo administración puede anular cobros'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Indicá el motivo de la anulación'; end if;
  update public.payments
  set voided_at = now(), void_reason = trim(p_reason)
  where id = p_payment_id and voided_at is null;
  if not found then raise exception 'El cobro no existe o ya fue anulado'; end if;
end;
$$;

create or replace function public.record_cash_movement(
  p_type public.cash_movement_type,
  p_amount numeric,
  p_description text,
  p_barber_id uuid default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  new_id uuid;
begin
  if not private.is_admin() then raise exception 'Solo administración puede registrar movimientos de caja'; end if;
  if p_amount is null or p_amount <= 0 or char_length(trim(coalesce(p_description, ''))) < 2 then
    raise exception 'Revisá el monto y la descripción';
  end if;
  insert into public.cash_movements (type, amount, description, barber_id, created_by)
  values (p_type, p_amount, trim(p_description), p_barber_id, auth.uid())
  returning id into new_id;
  return new_id;
end;
$$;

create or replace function public.close_cash_day(p_date date, p_opening_float numeric, p_counted_cash numeric, p_notes text default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  cash_total numeric(12,2);
  movement_total numeric(12,2);
  expected_total numeric(12,2);
  closing_id uuid;
begin
  if not private.is_admin() then raise exception 'Solo administración puede cerrar caja'; end if;
  if p_date <> (now() at time zone 'America/Argentina/Buenos_Aires')::date then
    raise exception 'Solo se puede cerrar la caja del día de hoy';
  end if;
  if p_opening_float < 0 or p_counted_cash < 0 then raise exception 'Los montos no pueden ser negativos'; end if;
  perform pg_advisory_xact_lock(hashtext(p_date::text));
  if exists (select 1 from public.cash_closings c where c.date = p_date and c.reopened_at is null) then
    raise exception 'La caja de ese día ya está cerrada';
  end if;
  select coalesce(sum(p.total), 0) into cash_total
  from public.payments p
  where p.method = 'cash' and p.voided_at is null
    and (p.created_at at time zone 'America/Argentina/Buenos_Aires')::date = p_date;
  select coalesce(sum(m.amount), 0) into movement_total
  from public.cash_movements m
  where (m.created_at at time zone 'America/Argentina/Buenos_Aires')::date = p_date;
  expected_total := p_opening_float + cash_total - movement_total;
  insert into public.cash_closings (date, opening_float, expected_cash, counted_cash, closed_by, notes)
  values (p_date, p_opening_float, expected_total, p_counted_cash, auth.uid(), nullif(trim(p_notes), ''))
  returning id into closing_id;
  return closing_id;
end;
$$;

create or replace function public.reopen_cash_day(p_date date, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not private.is_admin() then raise exception 'Solo administración puede reabrir caja'; end if;
  if char_length(trim(coalesce(p_reason, ''))) < 3 then raise exception 'Indicá el motivo de reapertura'; end if;
  perform pg_advisory_xact_lock(hashtext(p_date::text));
  update public.cash_closings
  set reopened_at = now(), reopened_by = auth.uid(), reopen_reason = trim(p_reason)
  where date = p_date and reopened_at is null;
  if not found then raise exception 'No hay un cierre vigente para ese día'; end if;
end;
$$;

create or replace function public.guard_product_delete()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'El producto no se puede borrar; desactivalo para conservar el historial';
end;
$$;
create trigger products_no_delete before delete on public.products
for each row execute function public.guard_product_delete();

create trigger products_audit after insert or update on public.products
for each row execute function public.write_catalog_audit();
create trigger cash_closings_audit after insert or update on public.cash_closings
for each row execute function public.write_catalog_audit();

create policy cash_closings_admin_read on public.cash_closings
  for select to authenticated using ((select private.is_admin()));
drop policy cash_closings_admin_only on public.cash_closings;
drop policy payments_barber_create on public.payments;
drop policy payments_admin_manage on public.payments;
drop policy payment_items_create_barber_or_admin on public.payment_items;
drop policy cash_movements_admin_manage on public.cash_movements;
create policy cash_movements_admin_insert on public.cash_movements
  for insert to authenticated with check ((select private.is_admin()));

revoke all on public.products from public, anon, authenticated;
revoke insert, update, delete on public.payments from authenticated;
revoke insert, update, delete on public.payment_items from authenticated;
revoke insert, update, delete on public.cash_closings from authenticated;
revoke update, delete on public.cash_movements from authenticated;
grant select, insert, update on public.products to authenticated;
grant select on public.payments, public.payment_items, public.cash_closings to authenticated;
grant select, insert on public.cash_movements to authenticated;

revoke all on function public.record_payment(public.payment_method, numeric, jsonb, uuid, uuid) from public, anon;
revoke all on function public.void_payment(uuid, text) from public, anon;
revoke all on function public.record_cash_movement(public.cash_movement_type, numeric, text, uuid) from public, anon;
revoke all on function public.close_cash_day(date, numeric, numeric, text) from public, anon;
revoke all on function public.reopen_cash_day(date, text) from public, anon;
revoke all on function public.save_barber(uuid, text, numeric, boolean) from public, anon;
grant execute on function public.record_payment(public.payment_method, numeric, jsonb, uuid, uuid) to authenticated;
grant execute on function public.void_payment(uuid, text) to authenticated;
grant execute on function public.record_cash_movement(public.cash_movement_type, numeric, text, uuid) to authenticated;
grant execute on function public.close_cash_day(date, numeric, numeric, text) to authenticated;
grant execute on function public.reopen_cash_day(date, text) to authenticated;
grant execute on function public.save_barber(uuid, text, numeric, boolean) to authenticated;
revoke all on function public.guard_payment_update() from public, anon, authenticated;
revoke all on function public.guard_cash_movement_insert() from public, anon, authenticated;
revoke all on function public.guard_product_delete() from public, anon, authenticated;
