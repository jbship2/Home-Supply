alter table public.items
  add column if not exists brand text,
  add column if not exists barcode text,
  add column if not exists target_stock_days integer not null default 14 check (target_stock_days between 1 and 365);

create table if not exists public.receipts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  storage_path text,
  merchant text,
  purchased_at timestamptz not null default now(),
  total numeric(12,2) check (total is null or total >= 0),
  ocr_text text,
  created_at timestamptz not null default now()
);
create index if not exists receipts_user_date_idx on public.receipts(user_id,purchased_at desc);

create table if not exists public.purchases (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  item_id uuid references public.items(id) on delete set null,
  receipt_id uuid references public.receipts(id) on delete set null,
  product_name text not null,
  quantity numeric(12,3) not null check (quantity > 0),
  unit text not null default 'each',
  unit_price numeric(12,4) check (unit_price is null or unit_price >= 0),
  total_price numeric(12,2) not null check (total_price >= 0),
  merchant text,
  purchased_at timestamptz not null default now(),
  notes text,
  created_at timestamptz not null default now()
);
create index if not exists purchases_user_date_idx on public.purchases(user_id,purchased_at desc);
create index if not exists purchases_user_item_date_idx on public.purchases(user_id,item_id,purchased_at desc);

create table if not exists public.user_settings (
  user_id uuid primary key references auth.users(id) on delete cascade,
  timezone text not null default 'America/Chicago',
  reminder_enabled boolean not null default true,
  reminder_time time not null default '09:00',
  reorder_buffer_days integer not null default 14 check (reorder_buffer_days between 1 and 90),
  updated_at timestamptz not null default now()
);

alter table public.receipts enable row level security;
drop policy if exists "Users manage their own receipts" on public.receipts;
create policy "Users manage their own receipts" on public.receipts
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.receipts to authenticated;

alter table public.purchases enable row level security;
drop policy if exists "Users manage their own purchases" on public.purchases;
create policy "Users manage their own purchases" on public.purchases
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and (item_id is null or exists (
      select 1 from public.items where items.id = purchases.item_id and items.user_id = (select auth.uid())
    ))
    and (receipt_id is null or exists (
      select 1 from public.receipts where receipts.id = purchases.receipt_id and receipts.user_id = (select auth.uid())
    ))
  );
grant select, insert, update, delete on public.purchases to authenticated;

alter table public.user_settings enable row level security;
drop policy if exists "Users manage their own settings" on public.user_settings;
create policy "Users manage their own settings" on public.user_settings
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);
grant select, insert, update, delete on public.user_settings to authenticated;

insert into storage.buckets (id,name,public,file_size_limit,allowed_mime_types)
values ('home-supply-receipts','home-supply-receipts',false,10485760,array['image/jpeg','image/png','image/webp','application/pdf'])
on conflict (id) do update set public=false,file_size_limit=10485760,allowed_mime_types=array['image/jpeg','image/png','image/webp','application/pdf'];

drop policy if exists "Users upload their own Home Supply receipts" on storage.objects;
create policy "Users upload their own Home Supply receipts" on storage.objects
  for insert to authenticated
  with check (bucket_id='home-supply-receipts' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists "Users read their own Home Supply receipts" on storage.objects;
create policy "Users read their own Home Supply receipts" on storage.objects
  for select to authenticated
  using (bucket_id='home-supply-receipts' and (storage.foldername(name))[1]=(select auth.uid())::text);
drop policy if exists "Users delete their own Home Supply receipts" on storage.objects;
create policy "Users delete their own Home Supply receipts" on storage.objects
  for delete to authenticated
  using (bucket_id='home-supply-receipts' and (storage.foldername(name))[1]=(select auth.uid())::text);
