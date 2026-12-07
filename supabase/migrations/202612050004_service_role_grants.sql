-- Ensure service_role has explicit privileges on public schema objects for admin/seed scripts.
grant usage on schema public to service_role;
grant select, insert, update, delete on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to service_role;
