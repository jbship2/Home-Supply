import { createClient } from "npm:@supabase/supabase-js@2";
import * as webpush from "npm:web-push@4.0.0";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret" };
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  const expected = Deno.env.get("CRON_SECRET");
  if (!expected || req.headers.get("x-cron-secret") !== expected) return new Response("Unauthorized", { status: 401, headers: cors });
  const url = Deno.env.get("SUPABASE_URL")!;
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
  const pub = Deno.env.get("VAPID_PUBLIC_KEY")!;
  const priv = Deno.env.get("VAPID_PRIVATE_KEY")!;
  webpush.setVapidDetails(Deno.env.get("VAPID_SUBJECT") || "mailto:admin@example.com", pub, priv);
  const supabase = createClient(url, serviceKey);
  const today = new Date().toISOString().slice(0, 10);
  const { data: allItems, error: itemError } = await supabase.from("items").select("*");
  if (itemError) return new Response(itemError.message, { status: 500, headers: cors });
  const { data: allSubs, error: subError } = await supabase.from("push_subscriptions").select("*");
  if (subError) return new Response(subError.message, { status: 500, headers: cors });
  const byUser = new Map<string, any[]>();
  for (const item of allItems || []) {
    const depletion = new Date(item.last_restocked + "T12:00:00Z");
    depletion.setUTCDate(depletion.getUTCDate() + Math.max(0, Number(item.quantity) * Number(item.days_per_unit)));
    const check = new Date(depletion);
    check.setUTCDate(check.getUTCDate() - Number(item.lead_days));
    const due = check.toISOString().slice(0, 10) <= today || item.shopping;
    if (due) byUser.set(item.user_id, [...(byUser.get(item.user_id) || []), item]);
  }
  let sent = 0, skipped = 0, removed = 0;
  for (const [userId, dueItems] of byUser) {
    const { data: prior } = await supabase.from("reminder_runs").select("user_id").eq("user_id", userId).eq("reminder_date", today).maybeSingle();
    if (prior) { skipped++; continue; }
    const subs = (allSubs || []).filter((s: any) => s.user_id === userId);
    if (!subs.length) { skipped++; continue; }
    const names = dueItems.map((i: any) => i.name);
    const body = names.length <= 4 ? names.join(" · ") : names.slice(0, 4).join(" · ") + ` · +${names.length - 4} more`;
    let success = false;
    for (const sub of subs) {
      try {
        await webpush.sendNotification(sub.subscription, JSON.stringify({ title: `Home Supply: ${names.length} item${names.length === 1 ? "" : "s"} to check`, body, url: "/" }));
        success = true; sent++;
      } catch (e) {
        const status = (e as any)?.statusCode;
        if (status === 404 || status === 410) {
          await supabase.from("push_subscriptions").delete().eq("id", sub.id); removed++;
        } else console.error("Push delivery failed", e);
      }
    }
    if (success) await supabase.from("reminder_runs").upsert({ user_id: userId, reminder_date: today }, { onConflict: "user_id,reminder_date" });
  }
  return new Response(JSON.stringify({ date: today, usersDue: byUser.size, notificationsSent: sent, skipped, expiredSubscriptionsRemoved: removed }), { headers: { ...cors, "Content-Type": "application/json" } });
});