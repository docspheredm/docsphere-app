import Link from "next/link";
import { Camera, ClipboardList, Stethoscope } from "lucide-react";
import { requireContext } from "@/lib/tenant";
import { FOLLOWUP_LABEL } from "@/lib/templates";
import type { FollowupKind } from "@/lib/types";

type Digest = { open_followups: number; by_kind: Partial<Record<FollowupKind, number>>; procedures_today: number; footfall_yesterday: number; reports_pending: number; post_op_reviews_today?: number; post_op_reviews_overdue?: number; awaiting_surgery?: number; surgeries_today?: number };

export default async function TodayPage() {
  const ctx = await requireContext();
  const tz = ctx.settings.timezone || "UTC";
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
  const { data } = await ctx.supabase.rpc("build_digest", { p_tenant: ctx.tenant.id, p_date: today });
  const d = (data ?? { open_followups: 0, by_kind: {}, procedures_today: 0, footfall_yesterday: 0, reports_pending: 0 }) as Digest;

  const { data: booked } = await ctx.supabase
    .from("procedures")
    .select("id, kind, body_region, booked_for, patient_id, patients(full_name)")
    .eq("tenant_id", ctx.tenant.id)
    .eq("status", "booked")
    .gte("booked_for", `${today}T00:00:00`)
    .lte("booked_for", `${today}T23:59:59`)
    .order("booked_for");

  const hour = Number(new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", hour12: false }).format(new Date()));
  const greet = hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-semibold">{greet}{ctx.displayName ? `, ${ctx.displayName}` : ""}</h1>
        <p className="text-sm text-slate-500">{new Date().toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "long", timeZone: tz })}</p>
      </div>

      <div className="grid grid-cols-3 gap-3">
        <Link href="/capture" className="card flex flex-col items-center gap-2 py-5 text-center hover:border-brand"><Camera className="text-brand" />Capture</Link>
        <Link href="/followups" className="card flex flex-col items-center gap-2 py-5 text-center hover:border-brand"><ClipboardList className="text-brand" />Follow-ups</Link>
        <Link href="/care-planner" className="card flex flex-col items-center gap-2 py-5 text-center hover:border-brand"><Stethoscope className="text-brand" />Care planner</Link>
      </div>

      <Link href="/surgery" className="card grid grid-cols-2 gap-3 hover:border-brand sm:grid-cols-4">
        <Tile label="Post-op reviews today" value={d.post_op_reviews_today ?? 0} />
        <Tile label="Reviews overdue" value={d.post_op_reviews_overdue ?? 0} />
        <Tile label="Waiting for surgery" value={d.awaiting_surgery ?? 0} />
        <Tile label="Surgeries today" value={d.surgeries_today ?? 0} />
      </Link>

      <section className="card space-y-3">
        <h2 className="font-semibold">Morning digest</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Tile label="Open follow-ups" value={d.open_followups} />
          <Tile label="Reports pending" value={d.reports_pending} />
          <Tile label="Procedures today" value={d.procedures_today} />
          <Tile label="Footfall yesterday" value={d.footfall_yesterday} />
        </div>
        {Object.keys(d.by_kind).length > 0 && (
          <ul className="flex flex-wrap gap-2 text-sm">
            {(Object.entries(d.by_kind) as [FollowupKind, number][]).map(([k, n]) => (
              <li key={k}>
                <Link href={`/followups?kind=${k}`} className="chip border border-slate-300 bg-white px-3 py-1 text-slate-700 hover:border-brand">
                  {FOLLOWUP_LABEL[k]} · {n}
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="card space-y-2">
        <h2 className="font-semibold">Today&apos;s procedures</h2>
        {(booked ?? []).length === 0 && <p className="text-sm text-slate-500">None booked for today.</p>}
        <ul className="divide-y divide-slate-100 text-sm">
          {(booked ?? []).map((b) => (
            <li key={b.id} className="flex justify-between py-2">
              <Link href={`/patients/${b.patient_id}`} className="font-medium hover:underline">{(b.patients as unknown as { full_name: string })?.full_name}</Link>
              <span className="text-slate-500">
                {b.kind.toUpperCase()} {b.body_region ?? ""} · {new Date(b.booked_for!).toLocaleTimeString(undefined, { hour: "2-digit", minute: "2-digit", timeZone: tz })}
              </span>
            </li>
          ))}
        </ul>
      </section>
    </div>
  );
}

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg bg-slate-50 p-3">
      <div className="text-xs text-slate-500">{label}</div>
      <div className="text-2xl font-semibold tabular-nums">{value}</div>
    </div>
  );
}
