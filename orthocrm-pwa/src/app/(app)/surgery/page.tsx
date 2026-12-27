import Link from "next/link";
import { requireContext } from "@/lib/tenant";
import { DEFAULT_TEMPLATES, renderTemplate } from "@/lib/templates";
import { ReviewRow, WaitingRow } from "./rows";

export const metadata = { title: "Surgery" };

type ReviewItem = {
  id: string; due_date: string; label: string; status: string; notes: string | null; surgery_id: string; patient_id: string;
  patients: { full_name: string; phone: string | null; clinic_patient_id: string | null } | null;
  surgeries: { procedure_name: string | null; laterality: string | null; surgery_date: string | null } | null;
};
type SurgeryItem = {
  id: string; status: string; advised_at: string; scheduled_for: string | null; procedure_name: string | null; body_region: string | null;
  laterality: string | null; pre_op_diagnosis: string | null; patient_id: string;
  patients: { full_name: string; phone: string | null; clinic_patient_id: string | null } | null;
};

export default async function SurgeryPage() {
  const ctx = await requireContext();
  const db = ctx.supabase;
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: ctx.settings.timezone || "UTC" }).format(new Date());
  const horizon = new Date(Date.now() + 14 * 86400_000).toISOString().slice(0, 10);
  await db.rpc("generate_followups", { p_tenant: ctx.tenant.id });

  const [{ data: reviews }, { data: waiting }] = await Promise.all([
    db.from("surgery_reviews")
      .select("id, due_date, label, status, notes, surgery_id, patient_id, patients(full_name, phone, clinic_patient_id), surgeries(procedure_name, laterality, surgery_date)")
      .eq("tenant_id", ctx.tenant.id).eq("status", "due").lte("due_date", horizon).order("due_date").limit(300),
    db.from("surgeries")
      .select("id, status, advised_at, scheduled_for, procedure_name, body_region, laterality, pre_op_diagnosis, patient_id, patients(full_name, phone, clinic_patient_id)")
      .eq("tenant_id", ctx.tenant.id).in("status", ["advised", "scheduled"]).order("advised_at").limit(300),
  ]);
  const rv = (reviews ?? []) as unknown as ReviewItem[];
  const wt = (waiting ?? []) as unknown as SurgeryItem[];
  const overdue = rv.filter((r) => r.due_date < today), dueToday = rv.filter((r) => r.due_date === today), upcoming = rv.filter((r) => r.due_date > today);
  const advised = wt.filter((s) => s.status === "advised"), scheduled = wt.filter((s) => s.status === "scheduled");
  const templates = { ...DEFAULT_TEMPLATES, ...(ctx.settings.outreach_templates ?? {}) };
  const msg = (kind: "post_op_review" | "surgery_pending", name: string) =>
    renderTemplate(templates[kind], { fullName: name, clinicName: ctx.tenant.name, clinicPhone: ctx.tenant.clinic_phone });

  const Tile = ({ n, label, tone }: { n: number; label: string; tone: string }) => (
    <div className={`card ${tone}`}><div className="text-3xl font-bold tabular-nums">{n}</div><div className="text-sm">{label}</div></div>
  );

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold">Surgery</h1>
        <p className="text-sm text-slate-500">Post-operative reviews from your discharge plans, and patients advised surgery who haven&apos;t had it yet.</p>
      </div>
      <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
        <Tile n={dueToday.length} label="Post-op reviews today" tone="border-l-4 border-l-brand" />
        <Tile n={overdue.length} label="Reviews overdue" tone="border-l-4 border-l-red-400" />
        <Tile n={advised.length} label="Advised, not scheduled" tone="border-l-4 border-l-amber-400" />
        <Tile n={scheduled.length} label="Scheduled" tone="border-l-4 border-l-slate-400" />
      </div>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Post-op reviews</h2>
        {rv.length === 0 && <p className="card text-sm text-slate-500">No reviews due in the next 14 days. Add review dates on a surgery record, or capture a discharge summary.</p>}
        {[["Overdue", overdue], ["Today", dueToday], ["Next 14 days", upcoming]].map(([title, list]) =>
          (list as ReviewItem[]).length ? (
            <div key={title as string} className="space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">{title as string}</h3>
              <ul className="space-y-2">
                {(list as ReviewItem[]).map((r) => (
                  <ReviewRow key={r.id} r={{ id: r.id, due_date: r.due_date, label: r.label, surgery_id: r.surgery_id, patient_id: r.patient_id,
                    name: r.patients?.full_name ?? "Patient", phone: r.patients?.phone ?? null, uhid: r.patients?.clinic_patient_id ?? null,
                    procedure: [r.surgeries?.procedure_name, r.surgeries?.laterality && r.surgeries.laterality !== "na" ? r.surgeries.laterality : null].filter(Boolean).join(" · "),
                    surgery_date: r.surgeries?.surgery_date ?? null, overdue: r.due_date < today }}
                    message={msg("post_op_review", r.patients?.full_name ?? "")} />
                ))}
              </ul>
            </div>
          ) : null,
        )}
      </section>

      <section className="space-y-3">
        <h2 className="text-lg font-semibold">Waiting for surgery</h2>
        {wt.length === 0 && <p className="card text-sm text-slate-500">No patients waiting. Advise surgery from a patient&apos;s page or the care planner.</p>}
        <ul className="space-y-2">
          {wt.map((s) => (
            <WaitingRow key={s.id} s={{ id: s.id, status: s.status, advised_at: s.advised_at, scheduled_for: s.scheduled_for, patient_id: s.patient_id,
              name: s.patients?.full_name ?? "Patient", phone: s.patients?.phone ?? null, uhid: s.patients?.clinic_patient_id ?? null,
              what: [s.procedure_name || "Surgery (procedure not set)", s.body_region, s.laterality && s.laterality !== "na" ? s.laterality : null].filter(Boolean).join(" · "),
              diagnosis: s.pre_op_diagnosis }}
              message={msg("surgery_pending", s.patients?.full_name ?? "")} />
          ))}
        </ul>
      </section>
      <p className="text-xs text-slate-500">Reminder after surgery is advised but not scheduled: {ctx.settings.surgery_pending_days ?? 14} days (change in <Link href="/settings" className="underline">Settings</Link>).</p>
    </div>
  );
}
