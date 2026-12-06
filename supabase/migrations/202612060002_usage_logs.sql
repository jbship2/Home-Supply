-- Usage history for Home Supply. Run this in Supabase SQL Editor.
create table if not exists public.usage_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid not null references public.items(id) on delete cascade,
  quantity_used numeric not null check (quantity_used > 0),
  logged_at timestamptz not null default now()
);
create index if not exists usage_logs_user_item_date_idx
  on public.usage_logs(user_id, item_id, logged_at desc);
alter table public.usage_logs enable row level security;
drop policy if exists "Users manage their own usage logs" on public.usage_logs;
create policy "Users manage their own usage logs" on public.usage_logs
  for all to authenticated
  using (auth.uid() = user_id)
  with check (
    auth.uid() = user_id
    and exists (
      select 1 from public.items
      where items.id = usage_logs.item_id
        and items.user_id = auth.uid()
    )
  );
