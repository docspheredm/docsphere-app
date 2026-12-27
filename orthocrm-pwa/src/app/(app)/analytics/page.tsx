import Link from "next/link";
import { requireContext } from "@/lib/tenant";
import { PATHWAY_LABEL } from "@/lib/care-planner/rules";

export const metadata = { title: "Analytics" };

type Summary = {
  footfall: { total: number; new: number; follow_up: number; procedure: number; by_day: { date: string; total: number }[] };
  referral_sources: { source: string; count: number }[];
  turnaround_hours: Record<string, { avg: number | null; received: number; pending: number }>;
  mri_conversion: { mri_patients: number; recommended_biologics: number; converted_biologics: number; recommended_surgery: number; converted_surgery: number };
  consult_conversion: { new_patients: number; converted: number };
  care_plans: Record<string, number>;
};

const RANGES = { "7": 7, "30": 30, "90": 90, "365": 365 } as const;
const pct = (n: number, d: number) => (d > 0 ? `${Math.round((n / d) * 100)}%` : "—");
const KIND_LABEL: Record<string, string> = { blood: "Blood", xray: "X-ray", mri: "MRI", ct: "CT", usg: "Ultrasound", other: "Other" };

function isoDate(d: Date) {
  return d.toISOString().slice(0, 10);
}

export default async function AnalyticsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  const ctx = await requireContext();
  const { range } = await searchParams;
  const days = RANGES[(range ?? "30") as keyof typeof RANGES] ?? 30;
  const to = new Date();
  const from = new Date(to.getTime() - (days - 1) * 86400_000);

  const { data, error } = await ctx.supabase.rpc("analytics_summary", { p_tenant: ctx.tenant.id, p_from: isoDate(from), p_to: isoDate(to) });
  if (error || !data) return <p className="card">Analytics are unavailable right now.</p>;
  const s = data as Summary;

  // Fill missing days so the bar chart has a continuous time axis.
  const byDay = new Map(s.footfall.by_day.map((d) => [d.date, d.total]));
  const series = Array.from({ length: days }, (_, i) => {
    const d = isoDate(new Date(from.getTime() + i * 86400_000));
    return { date: d, total: byDay.get(d) ?? 0 };
  });
  const maxDay = Math.max(1, ...series.map((d) => d.total));
  const maxRef = Math.max(1, ...s.referral_sources.map((r) => r.count));

  // Top referring doctors: new patients added in this range, by who referred them.
  const { data: referred } = await ctx.supabase
    .from("patients")
    .select("referring_doctor_name")
    .eq("tenant_id", ctx.tenant.id)
    .is("deleted_at", null)
    .not("referring_doctor_name", "is", null)
    .gte("created_at", `${isoDate(from)}T00:00:00Z`)
    .lte("created_at", `${isoDate(to)}T23:59:59Z`)
    .limit(5000);
  const refCounts = new Map<string, number>();
  for (const r of referred ?? []) {
    const k = String(r.referring_doctor_name).trim();
    if (k) refCounts.set(k, (refCounts.get(k) ?? 0) + 1);
  }
  const topReferrers = [...refCounts].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const maxReferrer = Math.max(1, ...topReferrers.map(([, n]) => n));
  const mri = s.mri_conversion;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">Growth &amp; footfall</h1>
          <p className="text-sm text-slate-500">{from.toLocaleDateString()} – {to.toLocaleDateString()}</p>
        </div>
        <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm" role="group" aria-label="Date range">
          {Object.keys(RANGES).map((r) => (
            <Link key={r} href={`/analytics?range=${r}`} className={`rounded-md px-3 py-1 ${String(days) === r ? "bg-white font-medium shadow-sm" : "text-slate-500"}`}>
              {r === "365" ? "1y" : `${r}d`}
            </Link>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Total footfall" value={s.footfall.total} />
        <Stat label="New : follow-up" value={`${s.footfall.new} : ${s.footfall.follow_up}`} sub={s.footfall.follow_up ? `ratio ${(s.footfall.new / s.footfall.follow_up).toFixed(2)}` : undefined} />
        <Stat label="Consult → procedure" value={pct(s.consult_conversion.converted, s.consult_conversion.new_patients)} sub={`${s.consult_conversion.converted} of ${s.consult_conversion.new_patients} new patients`} />
        <Stat label="MRI → PRP/biologics" value={pct(mri.converted_biologics, mri.mri_patients)} sub={`${mri.converted_biologics} booked/done of ${mri.mri_patients} MRI patients`} />
      </div>

      <section className="card space-y-3">
        <h2 className="font-semibold">Daily footfall</h2>
        <div className="flex h-40 items-end gap-[2px]" role="img" aria-label={`Daily visits, peak ${maxDay}`}>
          {series.map((d) => (
            <div key={d.date} className="group relative flex h-full flex-1 items-end" title={`${d.date}: ${d.total} visit${d.total === 1 ? "" : "s"}`}>
              <div className="w-full rounded-t-[4px] bg-brand transition-opacity group-hover:opacity-70" style={{ height: `${(d.total / maxDay) * 100}%`, minHeight: d.total ? 2 : 0 }} />
            </div>
          ))}
        </div>
        <div className="flex justify-between text-xs text-slate-500">
          <span>{series[0].date}</span>
          <span>peak {maxDay}/day</span>
          <span>{series[series.length - 1].date}</span>
        </div>
      </section>

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card space-y-3">
          <h2 className="font-semibold">Referral sources (new patients)</h2>
          {s.referral_sources.length === 0 && <p className="text-sm text-slate-500">No new-patient visits in this range.</p>}
          <ul className="space-y-2">
            {s.referral_sources.map((r) => (
              <li key={r.source} className="grid grid-cols-[120px_1fr_40px] items-center gap-2 text-sm">
                <span className="truncate text-slate-700" title={r.source}>{r.source}</span>
                <span className="h-3 rounded-r-[4px] bg-brand" style={{ width: `${(r.count / maxRef) * 100}%` }} />
                <span className="text-right tabular-nums text-slate-700">{r.count}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="card space-y-3">
          <h2 className="font-semibold">Top referring doctors (new patients)</h2>
          {topReferrers.length === 0 && <p className="text-sm text-slate-500">No doctor referrals recorded in this range.</p>}
          <ul className="space-y-2">
            {topReferrers.map(([name, n]) => (
              <li key={name} className="grid grid-cols-[160px_1fr_40px] items-center gap-2 text-sm">
                <span className="truncate text-slate-700" title={name}>{name}</span>
                <span className="h-3 rounded-r-[4px] bg-brand" style={{ width: `${(n / maxReferrer) * 100}%` }} />
                <span className="text-right tabular-nums text-slate-700">{n}</span>
              </li>
            ))}
          </ul>
        </section>

        <section className="card space-y-3">
          <h2 className="font-semibold">Diagnostic turnaround</h2>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500"><tr><th className="py-1">Test</th><th>Avg (hours)</th><th>Received</th><th>Pending</th></tr></thead>
            <tbody>
              {Object.entries(s.turnaround_hours).map(([k, v]) => (
                <tr key={k} className="border-t border-slate-100">
                  <td className="py-1.5">{KIND_LABEL[k] ?? k}</td>
                  <td className="tabular-nums">{v.avg ?? "—"}{v.avg !== null && v.avg > 24 && <span className="text-slate-500"> ({(v.avg / 24).toFixed(1)}d)</span>}</td>
                  <td className="tabular-nums">{v.received}</td>
                  <td className="tabular-nums">{v.pending}</td>
                </tr>
              ))}
              {Object.keys(s.turnaround_hours).length === 0 && <tr><td colSpan={4} className="py-2 text-slate-500">No tests ordered in this range.</td></tr>}
            </tbody>
          </table>
        </section>

        <section className="card space-y-3">
          <h2 className="font-semibold">MRI → procedure funnel</h2>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-slate-500"><tr><th className="py-1">Stage</th><th>PRP / biologics</th><th>Surgery</th></tr></thead>
            <tbody>
              <tr className="border-t border-slate-100"><td className="py-1.5">Patients with MRI</td><td className="tabular-nums">{mri.mri_patients}</td><td className="tabular-nums">{mri.mri_patients}</td></tr>
              <tr className="border-t border-slate-100"><td className="py-1.5">Recommended</td><td className="tabular-nums">{mri.recommended_biologics} ({pct(mri.recommended_biologics, mri.mri_patients)})</td><td className="tabular-nums">{mri.recommended_surgery} ({pct(mri.recommended_surgery, mri.mri_patients)})</td></tr>
              <tr className="border-t border-slate-100"><td className="py-1.5">Booked / done</td><td className="tabular-nums">{mri.converted_biologics} ({pct(mri.converted_biologics, mri.recommended_biologics)} of rec.)</td><td className="tabular-nums">{mri.converted_surgery} ({pct(mri.converted_surgery, mri.recommended_surgery)} of rec.)</td></tr>
            </tbody>
          </table>
        </section>

        <section className="card space-y-3">
          <h2 className="font-semibold">Signed-off care plans</h2>
          <ul className="space-y-1 text-sm">
            {(Object.keys(PATHWAY_LABEL) as (keyof typeof PATHWAY_LABEL)[]).map((p) => (
              <li key={p} className="flex justify-between border-b border-slate-100 py-1"><span>{PATHWAY_LABEL[p]}</span><span className="tabular-nums">{s.care_plans[p] ?? 0}</span></li>
            ))}
          </ul>
          <p className="text-xs text-slate-500">Visit mix: {s.footfall.new} new · {s.footfall.follow_up} follow-up/review · {s.footfall.procedure} procedure</p>
        </section>
      </div>
    </div>
  );
}

function Stat({ label, value, sub }: { label: string; value: string | number; sub?: string }) {
  return (
    <div className="card">
      <div className="text-xs font-medium uppercase tracking-wide text-slate-500">{label}</div>
      <div className="mt-1 text-2xl font-semibold tabular-nums">{value}</div>
      {sub && <div className="text-xs text-slate-500">{sub}</div>}
    </div>
  );
}
