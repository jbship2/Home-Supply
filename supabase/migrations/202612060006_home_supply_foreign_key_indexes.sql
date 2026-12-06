create index if not exists inventory_events_item_id_idx on public.inventory_events(item_id);
create index if not exists usage_logs_item_id_idx on public.usage_logs(item_id);
create index if not exists purchases_item_id_idx on public.purchases(item_id);
create index if not exists purchases_receipt_id_idx on public.purchases(receipt_id);