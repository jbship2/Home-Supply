-- Home Supply cloud schema. Run in Supabase SQL Editor.
create extension if not exists pgcrypto;

create table if not exists public.items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  name text not null,
  category text not null default 'Household',
  emoji text not null default '📦',
  quantity numeric not null default 1 check (quantity >= 0),
  unit text not null default 'packs',
  days_per_unit numeric not null default 7 check (days_per_unit > 0),
  lead_days integer not null default 2 check (lead_days between 0 and 30),
  last_restocked date not null default current_date,
  shopping boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create index if not exists items_user_id_idx on public.items(user_id);
alter table public.items enable row level security;
drop policy if exists "Users manage their own items" on public.items;
create policy "Users manage their own items" on public.items
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

create table if not exists public.push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  endpoint text not null unique,
  subscription jsonb not null,
  created_at timestamptz not null default now()
);
create index if not exists push_subscriptions_user_id_idx on public.push_subscriptions(user_id);
alter table public.push_subscriptions enable row level security;
drop policy if exists "Users manage their own push subscriptions" on public.push_subscriptions;
create policy "Users manage their own push subscriptions" on public.push_subscriptions
  for all to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);

-- Service-role-only idempotency ledger: one grouped notification per user per local date.
create table if not exists public.reminder_runs (
  user_id uuid not null references auth.users(id) on delete cascade,
  reminder_date date not null,
  sent_at timestamptz not null default now(),
  primary key (user_id, reminder_date)
);
alter table public.reminder_runs enable row level security;
revoke all on public.reminder_runs from anon, authenticated;
