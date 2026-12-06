-- Per-item inventory activity history for Home Supply.
create table if not exists public.inventory_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  event_type text not null check (event_type in ('restock','adjustment','quick_adjustment','usage')),
  quantity_before numeric not null check (quantity_before >= 0),
  quantity_after numeric not null check (quantity_after >= 0),
  note text,
  logged_at timestamptz not null default now()
);
create index if not exists inventory_events_user_item_date_idx
  on public.inventory_events(user_id, item_id, logged_at desc);
alter table public.inventory_events enable row level security;
drop policy if exists "Users manage their own inventory events" on public.inventory_events;
create policy "Users manage their own inventory events"
  on public.inventory_events for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.items
      where items.id = inventory_events.item_id
        and items.user_id = (select auth.uid())
    )
  );
grant select, insert, update, delete on public.inventory_events to authenticated;
