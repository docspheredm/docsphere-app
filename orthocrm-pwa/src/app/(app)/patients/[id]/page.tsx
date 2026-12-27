import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireContext } from "@/lib/tenant";
import { FOLLOWUP_LABEL } from "@/lib/templates";
import type { FollowupKind } from "@/lib/types";
import { AdviseSurgery } from "../../surgery/advise";
import { PatientActions, DiagnosticStatus, ProcedureStatus } from "./patient-actions";

export const metadata = { title: "Patient" };

const fmt = (s: string | null) => (s ? new Date(s).toLocaleDateString(undefined, { day: "numeric", month: "short", year: "numeric" }) : "—");

export default async function PatientPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const ctx = await requireContext();
  const db = ctx.supabase;

  const { data: p } = await db.from("patients").select("*").eq("id", id).is("deleted_at", null).maybeSingle();
  if (!p) notFound();
  await db.rpc("log_phi_access", { p_tenant: ctx.tenant.id, p_table: "patients", p_record: id, p_action: "READ" });

  const [visits, diagnostics, procedures, plans, followups, surgeries] = await Promise.all([
    db.from("visits").select("id, visit_date, visit_type").eq("patient_id", id).order("visit_date", { ascending: false }).limit(50),
    db.from("diagnostics").select("id, kind, body_region, laterality, status, ordered_at, received_at, impression, findings").eq("patient_id", id).order("ordered_at", { ascending: false }),
    db.from("procedures").select("id, kind, body_region, status, recommended_at, booked_for, performed_at, session_number").eq("patient_id", id).order("recommended_at", { ascending: false }),
    db.from("care_plans").select("id, status, selected_pathway, created_at, signed_off_at").eq("patient_id", id).order("created_at", { ascending: false }),
    db.from("followups").select("id, kind, status, due_at").eq("patient_id", id).in("status", ["open", "snoozed"]).order("due_at"),
    db.from("surgeries").select("id, status, procedure_name, body_region, laterality, advised_at, scheduled_for, surgery_date, surgery_reviews(due_date, status)").eq("patient_id", id).order("advised_at", { ascending: false }),
  ]);

  return (
    <div className="space-y-4">
      <div className="card flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{p.full_name}</h1>
          <p className="text-sm text-slate-500">
            {[p.clinic_patient_id && `UHID ${p.clinic_patient_id}`, p.age_years && `${p.age_years}y`, p.sex, p.phone, p.referral_source && `via ${p.referral_source}`].filter(Boolean).join(" · ")}
          </p>
        </div>
        <div className="flex gap-2">
          <Link href={`/care-planner?patient=${p.id}`} className="btn-ghost">Care planner</Link>
          <Link href="/capture" className="btn-primary">Capture report</Link>
        </div>
      </div>

      {p.referring_doctor_name && (
        <div className="card text-sm">
          <span className="label">Referred by</span>
          <p className="font-medium">{p.referring_doctor_name}{p.referring_doctor_specialty && <span className="font-normal text-slate-500"> · {p.referring_doctor_specialty}</span>}</p>
          <p className="text-slate-600">{[p.referring_doctor_clinic, p.referring_doctor_phone].filter(Boolean).join(" · ")}</p>
          {p.referring_doctor_notes && <p className="mt-1 whitespace-pre-wrap text-slate-700">{p.referring_doctor_notes}</p>}
        </div>
      )}

      {(followups.data ?? []).length > 0 && (
        <div className="card border-amber-200 bg-amber-50">
          <h2 className="mb-2 text-sm font-semibold text-amber-900">Open follow-ups</h2>
          <ul className="flex flex-wrap gap-2 text-sm">
            {followups.data!.map((f) => (
              <li key={f.id} className="chip bg-white text-amber-900">{FOLLOWUP_LABEL[f.kind as FollowupKind]} · {f.status === "snoozed" ? "snoozed" : `due ${fmt(f.due_at)}`}</li>
            ))}
          </ul>
        </div>
      )}

      <PatientActions patientId={p.id} />

      <div className="grid gap-4 lg:grid-cols-2">
        <section className="card space-y-3">
          <h2 className="font-semibold">Diagnostics</h2>
          {(diagnostics.data ?? []).length === 0 && <p className="text-sm text-slate-500">None yet.</p>}
          {(diagnostics.data ?? []).map((d) => (
            <div key={d.id} className="rounded-lg border border-slate-200 p-3 text-sm space-y-1">
              <div className="flex items-center justify-between gap-2">
                <span className="font-medium">{d.kind.toUpperCase()} {d.body_region && `· ${d.body_region}`} {d.laterality && d.laterality !== "na" && `(${d.laterality})`}</span>
                <DiagnosticStatus patientId={p.id} id={d.id} status={d.status} />
              </div>
              <div className="text-xs text-slate-500">Ordered {fmt(d.ordered_at)}{d.received_at && ` · received ${fmt(d.received_at)}`}</div>
              {d.impression && <p className="text-slate-700">{d.impression}</p>}
              {Array.isArray(d.findings?.blood_results) && d.findings.blood_results.filter((b: { flag: string }) => b.flag !== "normal").length > 0 && (
                <p className="text-xs text-rose-700">
                  {d.findings.blood_results.filter((b: { flag: string }) => b.flag !== "normal" && b.flag !== "unknown").map((b: { test: string; value: string; flag: string }) => `${b.test} ${b.value} (${b.flag})`).join(", ")}
                </p>
              )}
              {d.kind === "mri" && d.status !== "ordered" && (
                <Link href={`/care-planner?patient=${p.id}&diagnostic=${d.id}`} className="text-xs font-medium text-brand underline">Open in care planner →</Link>
              )}
            </div>
          ))}
        </section>

        <section className="card space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-semibold">Surgery</h2>
            <AdviseSurgery patientId={p.id} />
          </div>
          {(surgeries.data ?? []).length === 0 && <p className="text-sm text-slate-500">No surgery advised.</p>}
          {(surgeries.data ?? []).map((s) => {
            const next = (s.surgery_reviews ?? []).filter((r) => r.status === "due").map((r) => r.due_date).sort()[0];
            return (
              <Link key={s.id} href={`/surgery/${s.id}`} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm hover:bg-slate-50">
                <div>
                  <div className="font-medium">{s.procedure_name || "Surgery (procedure not set)"}{s.laterality && s.laterality !== "na" && ` · ${s.laterality}`}{s.body_region && ` · ${s.body_region}`}</div>
                  <div className="text-xs text-slate-500">
                    Advised {fmt(s.advised_at)}{s.scheduled_for && ` · scheduled ${fmt(s.scheduled_for)}`}{s.surgery_date && ` · operated ${fmt(s.surgery_date)}`}{next && ` · next review ${fmt(next)}`}
                  </div>
                </div>
                <span className="chip bg-slate-100 capitalize text-slate-700">{s.status}</span>
              </Link>
            );
          })}
        </section>

        <section className="card space-y-3">
          <h2 className="font-semibold">Procedures</h2>
          {(procedures.data ?? []).length === 0 && <p className="text-sm text-slate-500">None yet.</p>}
          {(procedures.data ?? []).map((r) => (
            <div key={r.id} className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 p-3 text-sm">
              <div>
                <div className="font-medium">{r.kind.toUpperCase()} {r.body_region && `· ${r.body_region}`}</div>
                <div className="text-xs text-slate-500">
                  Recommended {fmt(r.recommended_at)}{r.booked_for && ` · booked ${fmt(r.booked_for)}`}{r.performed_at && ` · done ${fmt(r.performed_at)}`}
                </div>
              </div>
              <ProcedureStatus patientId={p.id} id={r.id} status={r.status} />
            </div>
          ))}
          <h2 className="pt-2 font-semibold">Care plans</h2>
          {(plans.data ?? []).length === 0 && <p className="text-sm text-slate-500">None yet.</p>}
          {(plans.data ?? []).map((c) => (
            <Link key={c.id} href={`/care-planner?plan=${c.id}`} className="block rounded-lg border border-slate-200 p-3 text-sm hover:bg-slate-50">
              {fmt(c.created_at)} · <span className="capitalize">{c.status.replace("_", " ")}</span>
              {c.selected_pathway && ` · ${c.selected_pathway.replace("_", " ")}`}
            </Link>
          ))}
        </section>

        <section className="card space-y-2">
          <h2 className="font-semibold">Visits</h2>
          <ul className="text-sm text-slate-700">
            {(visits.data ?? []).map((v) => <li key={v.id}>{fmt(v.visit_date)} · {v.visit_type.replace("_", "-")}</li>)}
            {(visits.data ?? []).length === 0 && <li className="text-slate-500">No visits logged.</li>}
          </ul>
        </section>

        {p.notes && (
          <section className="card space-y-2">
            <h2 className="font-semibold">Notes</h2>
            <pre className="whitespace-pre-wrap text-sm text-slate-700">{p.notes}</pre>
          </section>
        )}
      </div>
    </div>
  );
}
