import { createClient } from "npm:@supabase/supabase-js@2";
import * as webpush from "npm:web-push@4.0.0";

const cors = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type, x-cron-secret" };

function localParts(date: Date, timezone: string) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", hourCycle: "h23"
  }).formatToParts(date);
  const p: Record<string,string> = {};
  for (const x of parts) p[x.type] = x.value;
  return { date: p.year + "-" + p.month + "-" + p.day, time: p.hour + ":" + p.minute };
}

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
  const now = new Date();
  const cutoff = new Date(now.getTime() - 30 * 86400000).toISOString();

  const [itemResult, subResult, settingsResult, usageResult] = await Promise.all([
    supabase.from("items").select("*"),
    supabase.from("push_subscriptions").select("*"),
    supabase.from("user_settings").select("*"),
    supabase.from("usage_logs").select("item_id,quantity_used,logged_at").gte("logged_at", cutoff).order("logged_at")
  ]);
  if (itemResult.error) return new Response(itemResult.error.message, { status: 500, headers: cors });
  if (subResult.error) return new Response(subResult.error.message, { status: 500, headers: cors });
  if (settingsResult.error) return new Response(settingsResult.error.message, { status: 500, headers: cors });
  if (usageResult.error) return new Response(usageResult.error.message, { status: 500, headers: cors });

  const settingsByUser = new Map<string, any>();
  for (const s of settingsResult.data || []) settingsByUser.set(s.user_id, s);
  const usageByItem = new Map<string, any[]>();
  for (const u of usageResult.data || []) usageByItem.set(u.item_id, [...(usageByItem.get(u.item_id) || []), u]);

  const byUser = new Map<string, { date: string; items: any[] }>();
  let notScheduled = 0, disabled = 0;
  for (const item of itemResult.data || []) {
    const setting = settingsByUser.get(item.user_id) || { timezone: "America/Chicago", reminder_enabled: true, reminder_time: "09:00" };
    if (setting.reminder_enabled === false) { disabled++; continue; }
    const timezone = setting.timezone || "America/Chicago";
    let local;
    try { local = localParts(now, timezone); }
    catch { local = localParts(now, "America/Chicago"); }
    const localMinute = Number(local.time.slice(0, 2)) * 60 + Number(local.time.slice(3, 5));
    const reminderText = String(setting.reminder_time || "09:00").slice(0, 5);
    const reminderMinute = Number(reminderText.slice(0, 2)) * 60 + Number(reminderText.slice(3, 5));
    const minutesAfterReminder = localMinute - reminderMinute;
    if (minutesAfterReminder < 0 || minutesAfterReminder > 15) { notScheduled++; continue; }

    const logs = usageByItem.get(item.id) || [];
    let daysPerUnit = Number(item.days_per_unit);
    if (logs.length) {
      const totalUsed = logs.reduce((n: number, x: any) => n + Number(x.quantity_used || 0), 0);
      const first = new Date(logs[0].logged_at);
      const elapsed = Math.max(1, Math.min(30, Math.ceil((now.getTime() - first.getTime()) / 86400000)));
      if (totalUsed >= 2 && elapsed >= 7) daysPerUnit = elapsed / totalUsed;
    }
    const daysRemaining = Math.max(0, Number(item.quantity) * daysPerUnit);
    const due = daysRemaining <= Number(item.lead_days) || item.shopping;
    if (due) {
      const existing = byUser.get(item.user_id) || { date: local.date, items: [] };
      existing.items.push(item);
      byUser.set(item.user_id, existing);
    }
  }

  let sent = 0, skipped = 0, removed = 0;
  for (const [userId, batch] of byUser) {
    const { data: prior, error: priorError } = await supabase.from("reminder_runs").select("user_id").eq("user_id", userId).eq("reminder_date", batch.date).maybeSingle();
    if (priorError) { console.error("Reminder history lookup failed", priorError); skipped++; continue; }
    if (prior) { skipped++; continue; }
    const subs = (subResult.data || []).filter((s: any) => s.user_id === userId);
    if (!subs.length) { skipped++; continue; }
    const names = batch.items.map((i: any) => i.name);
    const body = names.length <= 4 ? names.join(" · ") : names.slice(0, 4).join(" · ") + " · +" + (names.length - 4) + " more";
    let success = false;
    for (const sub of subs) {
      try {
        await webpush.sendNotification(sub.subscription, JSON.stringify({
          title: "Home Supply: " + names.length + " item" + (names.length === 1 ? "" : "s") + " to check",
          body, url: "/Home-Supply/"
        }));
        success = true; sent++;
      } catch (e) {
        const status = (e as any)?.statusCode;
        if (status === 404 || status === 410) {
          await supabase.from("push_subscriptions").delete().eq("id", sub.id); removed++;
        } else console.error("Push delivery failed", e);
      }
    }
    if (success) {
      const saved = await supabase.from("reminder_runs").upsert({ user_id: userId, reminder_date: batch.date }, { onConflict: "user_id,reminder_date" });
      if (saved.error) console.error("Reminder history write failed", saved.error);
    }
  }
  return new Response(JSON.stringify({
    date: now.toISOString().slice(0, 10), usersDue: byUser.size, notificationsSent: sent,
    skipped, disabled, notScheduled, expiredSubscriptionsRemoved: removed
  }), { headers: { ...cors, "Content-Type": "application/json" } });
});
