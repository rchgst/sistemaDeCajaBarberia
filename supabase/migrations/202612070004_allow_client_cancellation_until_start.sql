update public.app_settings
set cancellation_min_hours = 0,
    updated_at = now()
where id = true;
