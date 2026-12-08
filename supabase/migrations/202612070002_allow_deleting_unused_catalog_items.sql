create or replace function public.guard_service_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.appointments where service_id = old.id)
    or exists (select 1 from public.payment_items where service_id = old.id) then
    raise exception 'El servicio tiene turnos o cobros asociados; desactivalo para conservar el historial';
  end if;
  return old;
end;
$$;

revoke all on function public.guard_service_delete() from public, anon, authenticated;
drop trigger if exists services_no_delete on public.services;
create trigger services_no_delete
  before delete on public.services
  for each row execute function public.guard_service_delete();

grant delete on public.services to authenticated;

create or replace function public.guard_product_delete()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.payment_items where product_id = old.id) then
    raise exception 'El producto tiene cobros asociados; desactivalo para conservar el historial';
  end if;
  return old;
end;
$$;

revoke all on function public.guard_product_delete() from public, anon, authenticated;
drop trigger if exists products_no_delete on public.products;
create trigger products_no_delete
  before delete on public.products
  for each row execute function public.guard_product_delete();

grant delete on public.products to authenticated;

drop trigger if exists products_audit on public.products;
create trigger products_audit
  after insert or update or delete on public.products
  for each row execute function public.write_catalog_audit();
