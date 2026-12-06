-- Home Supply production hardening: realtime, grants, and efficient RLS predicates.
alter policy "Users manage their own items" on public.items
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

alter policy "Users manage their own push subscriptions" on public.push_subscriptions
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users manage their own usage logs" on public.usage_logs;
create policy "Users manage their own usage logs" on public.usage_logs
  for all to authenticated
  using ((select auth.uid()) = user_id)
  with check (
    (select auth.uid()) = user_id
    and exists (
      select 1 from public.items
      where items.id = usage_logs.item_id
        and items.user_id = (select auth.uid())
    )
  );

grant select, insert, update, delete on public.items, public.push_subscriptions, public.usage_logs to authenticated;
grant select, insert, update, delete on public.items, public.push_subscriptions, public.usage_logs to service_role;

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime'
      and schemaname = 'public'
      and tablename = 'items'
  ) then
    alter publication supabase_realtime add table public.items;
  end if;
end $$;

create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
