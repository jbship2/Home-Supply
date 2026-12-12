-- Home Supply Phase 2: consumption forecasting support, expiration tracking, and storage locations.
-- Usage forecasts are calculated from usage_logs in the client; no derived rate is persisted.
alter table public.items
  add column if not exists storage_location text,
  add column if not exists expires_on date;

create index if not exists items_user_expiration_idx
  on public.items(user_id, expires_on)
  where expires_on is not null;
