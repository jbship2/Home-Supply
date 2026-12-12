-- Home Supply Phase 3: automated shopping-list and reminder support.
-- Keeps the reminder worker's usage-log scan efficient.
create index if not exists usage_logs_user_item_date_idx
  on public.usage_logs(user_id, item_id, logged_at desc);
