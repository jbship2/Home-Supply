# Home Supply — cloud-connected V2

A responsive household inventory PWA with Supabase Auth, cloud-synced inventory, grocery shopping workflows, usage-based stock forecasts, expiration dates, storage locations, purchase history, and scheduled grouped push reminders.

## 1. Hosting
Enable GitHub Pages for this repository: Settings → Pages → Deploy from a branch → main → /root. The app uses the Supabase JS client from esm.sh.

## 2. Supabase database
The Phase 2 migration is applied to the connected Supabase project. For a fresh environment, apply the SQL files in timestamp order from `supabase/migrations/`:
1. `202612060001_home_supply.sql`
2. `202612060002_usage_logs.sql`
3. `202612060003_realtime_and_rls_hardening.sql`
4. `202612060004_home_supply_inventory_events.sql`
5. `202612060005_home_supply_purchases_receipts_settings.sql`
6. `202612060006_home_supply_foreign_key_indexes.sql`
7. `202612110001_home_supply_phase_2.sql`
8. `202612110002_home_supply_phase_3.sql`

The browser uses a publishable key. Never put a Supabase service-role key in frontend code.

## 3. Phase 2 inventory intelligence
- Usage-based stock forecasts analyze up to 90 days of usage logs. The app requires at least 3 usage entries spanning 14 days before using the measured rate; otherwise it uses the item's configured days-per-unit estimate.
- Item cards show estimated days remaining, forecast runout date, suggested reorder quantity, and reorder-by date using lead time and the configured reorder buffer.
- Each item can store a storage location and its next known expiration / best-before date.
- The Expiration tab sorts known dates and flags expired items and items expiring within 30 days.
- Expiration is currently a single next-known date per item, not batch/lot-level tracking. Update it when a newer batch becomes the next one to expire.

## 4. Push notifications
Generate Web Push VAPID keys on a trusted local machine with `npx web-push generate-vapid-keys`. Configure the public key in `index.html` and the public/private keys, subject, and cron secret in Supabase Edge Function secrets. Never commit the private key or service-role key.

The `send-reminders` Edge Function sends grouped reminders. The schedule uses UTC; adjust its cron time for daylight saving changes if you require a fixed local delivery time.

## 5. Phase 3 household automation
- The `send-reminders` Edge Function runs from the existing 15-minute Supabase Cron job.
- Active inventory is automatically added to the shopping list when forecast stock reaches lead time plus the account reorder buffer.
- One grouped daily push can include low-stock items and items already expired or expiring within 30 days.
- Reminder delivery respects the account time zone, reminder time, reminder-enabled setting, and once-per-day delivery record.
- Each device must opt in with **Enable reminders**. The worker requires the existing Supabase cron secret, VAPID keys, and service-role access.
- The worker checks every 15 minutes and delivers within the 15-minute window after the configured local reminder time.

## 6. Current limitations
- Inventory is currently private per account. Household invitations and shared household roles are a later phase.
- Consumption forecasts depend on consistently logging usage. Until enough history exists, the app clearly falls back to the configured estimate.
- Expiration tracking stores one next-known date per item; multiple lots and quantities with different expiry dates are not yet modeled.
- Receipt OCR and purchase history remain separate from inventory forecasting.
