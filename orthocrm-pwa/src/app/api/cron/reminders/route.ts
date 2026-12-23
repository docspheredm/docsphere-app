import { NextResponse, type NextRequest } from "next/server";
import { timingSafeEqual } from "node:crypto";
import { createAdminClient } from "@/lib/supabase/admin";

export const runtime = "nodejs";
export const maxDuration = 300;

function authorized(req: NextRequest) {
  const secret = process.env.CRON_SECRET;
  if (!secret) return false;
  const got = Buffer.from(req.headers.get("authorization") ?? "");
  const want = Buffer.from(`Bearer ${secret}`);
  return got.length === want.length && timingSafeEqual(got, want);
}

function localParts(tz: string) {
  const parts = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hour12: false }).formatToParts(new Date());
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  return { date: `${get("year")}-${get("month")}-${get("day")}`, hour: Number(get("hour")) % 24 };
}

/**
 * Reminder engine (Vercel Cron hourly on Pro, or daily on Hobby):
 *  - regenerates follow-ups for every tenant (overdue blood/X-ray/MRI, post-PRP
 *    check-ins, 30-day unbooked leads, snooze wake-ups)
 *  - once each tenant's local digest hour has passed, builds the morning digest (counts only)
 *    and optionally POSTs it to the tenant's webhook.
 * Uses the service role, always scoped to one explicit tenant per call.
 */
export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const admin = createAdminClient();
  const { data: tenants, error } = await admin.from("tenant_settings").select("tenant_id, digest_hour, timezone, digest_webhook_url");
  if (error) return NextResponse.json({ error: "db" }, { status: 500 });

  let created = 0;
  let digests = 0;
  let failures = 0;
  for (const t of tenants ?? []) {
    try {
      const { data: n, error: gErr } = await admin.rpc("generate_followups", { p_tenant: t.tenant_id });
      if (gErr) throw gErr;
      created += (n as number) ?? 0;

      const { date, hour } = localParts(t.timezone || "UTC");
      // ">=" so a once-a-day cron (Vercel Hobby) still delivers; hourly runs send once per day.
      if (hour >= t.digest_hour) {
        const { data: existing } = await admin.from("digests").select("id, delivered_at").eq("tenant_id", t.tenant_id).eq("digest_date", date).maybeSingle();
        if (!existing?.delivered_at) {
          const { data: counts, error: dErr } = await admin.rpc("build_digest", { p_tenant: t.tenant_id, p_date: date });
          if (dErr) throw dErr;
          if (t.digest_webhook_url) {
            await fetch(t.digest_webhook_url, {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ type: "orthocrm.daily_digest", ...counts }), // counts only — no PHI
              signal: AbortSignal.timeout(10_000),
            }).catch(() => undefined);
          }
          await admin.from("digests").update({ delivered_at: new Date().toISOString() }).eq("tenant_id", t.tenant_id).eq("digest_date", date);
          digests++;
        }
      }
    } catch {
      failures++;
      console.error(`[orthocrm] cron tenant=${t.tenant_id} failed`); // opaque id only
    }
  }
  return NextResponse.json({ tenants: tenants?.length ?? 0, created, digests, failures });
}
