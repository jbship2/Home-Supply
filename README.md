# Home Supply — cloud-connected V1

A responsive PWA with Supabase Auth, cloud inventory, RLS-protected per-user data, and a scheduled grouped push reminder Edge Function.

## 1. Repository / hosting
Enable GitHub Pages for this repository (Settings → Pages → Deploy from a branch → main → /root). The app is static and uses the Supabase JS client from esm.sh.

## 2. Supabase database
Open the Supabase SQL Editor and run both migrations in order:\n1. `supabase/migrations/202612060001_home_supply.sql`\n2. `supabase/migrations/202612060002_usage_logs.sql`\n3. `supabase/migrations/202612060003_realtime_and_rls_hardening.sql`

Users create an account in the app. Supabase Auth may require email confirmation depending on project settings. Inventory rows are isolated by Row Level Security. The public publishable key in index.html is intended for browser use; never put a service-role key in frontend code.

## 3. Push keys
Generate Web Push VAPID keys on a trusted local machine:
```bash
npx web-push generate-vapid-keys
```
Set the public key in `index.html` by replacing `REPLACE_WITH_VAPID_PUBLIC_KEY`.
The `send-reminders` Edge Function has been deployed. In Supabase Dashboard → Edge Functions → Secrets, set:
- `VAPID_PUBLIC_KEY` = same public key
- `VAPID_PRIVATE_KEY` = private key (secret; never commit it)
- `VAPID_SUBJECT` = mailto:your-email@example.com
- `CRON_SECRET` = a long random secret
Supabase provides `SUPABASE_URL` and `SUPABASE_SERVICE_ROLE_KEY` to Edge Functions automatically. Do not expose the service-role key.

## 4. Deploy Edge Function
Install Supabase CLI, link this project, then deploy:
```bash
supabase login
supabase link --project-ref cersthnlvcfgbbcuehtb
supabase functions deploy send-reminders --no-verify-jwt
``

## 5. Schedule one daily grouped reminder
The project has pg_cron and pg_net enabled. In Supabase SQL Editor, schedule the function after setting the Edge Function secrets. Replace the URL and secret reference if your project ref changes. Store the cron secret in Vault rather than hard-coding it:
```sql
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
select vault.create_secret('YOUR_LONG_CRON_SECRET', 'home_supply_cron_secret');
select cron.schedule(
  'home-supply-daily-reminders',
  '0 15 * * *',
  $$
  select net.http_post(
    url := 'https://cersthnlvcfgbbcuehtb.supabase.co/functions/v1/send-reminders',
    headers := jsonb_build_object(
      'Content-Type', 'application/json',
      'x-cron-secret', (select decrypted_secret from vault.decrypted_secrets where name = 'home_supply_cron_secret' limit 1)
    ),
    body := '{}'::jsonb
  );
  $$
);
```
The schedule above runs at 15:00 UTC (9:00 AM Central Standard Time; adjust for daylight saving time). The function groups all items due for a user into one push notification and records one successful notification per user per date. If no subscription exists, it skips that user.

## 6. Install and enable push
After GitHub Pages is live, open the site on each device, sign in, and press **Enable reminders**. Allow notifications. Each device registers its own push subscription. On Android, install the PWA from Chrome's menu for the best app-like experience.

## Current limitations / next steps
- Current sharing is per account. Household invitations and shared household roles are a later schema/UI addition.
- Scheduled function uses UTC date for its daily ledger and check comparison; for household-local timezones, add a household timezone setting before broad family rollout.
- GitHub Pages hosts the frontend; Supabase hosts auth, database, and the scheduled Edge Function.
- The app estimates remaining days as quantity × days per unit from last restock. Check Inventory sets the entered remaining quantity and resets the date.\n- Log usage records each amount used in `usage_logs` and subtracts it from on-hand quantity. The history is stored for future consumption-rate analysis; the current version does not yet automatically adjust the rate.\n- Shopping list entries can be added independently. Checking one off asks for the purchased quantity, resets the restock date, updates inventory, and removes it from the shopping list.
- For production, consider rate limits, notification preferences, and a dedicated household table with membership and RLS.
