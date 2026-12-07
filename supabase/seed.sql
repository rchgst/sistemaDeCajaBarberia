-- Catálogo de demostración: precios en cero a propósito; la administración debe cargar los precios reales.
insert into public.services (name, price, duration_min, active) values
  ('Corte clásico', 0, 30, true),
  ('Corte + barba', 0, 60, true),
  ('Arreglo de barba', 0, 30, true),
  ('Rapado', 0, 20, true),
  ('Corte infantil', 0, 30, true),
  ('Coloración', 0, 60, true)
on conflict (name) do nothing;
