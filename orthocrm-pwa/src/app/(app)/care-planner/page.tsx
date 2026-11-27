import Link from "next/link";
import { z } from "zod";
import { requireContext, canSignOff } from "@/lib/tenant";
import type { CarePlanSuggestion } from "@/lib/care-planner/rules";
import { PATHWAY_LABEL } from "@/lib/care-planner/rules";
import { ContextForm } from "./context-form";
import { SignOffForm } from "./sign-off-form";

export const metadata = { title: "MRI-to-Care Planner" };

const id = (v?: string) => (v && z.string().uuid().safeParse(v).success ? v : undefined);
const FIT_STYLE = { strong: "border-teal-500 bg-teal-50", possible: "border-slate-300 bg-white", less_likely: "border-slate-200 bg-slate-50 opacity-80" };
const FIT_LABEL = { strong: "Strongest fit", possible: "Possible", less_likely: "Less likely" };

export default async function CarePlannerPage({ searchParams }: { searchParams: Promise<{ patient?: string; diagnostic?: string; plan?: string }> }) {
  const ctx = await requireContext();
  const db = ctx.supabase;
  const sp = await searchParams;
  const planId = id(sp.plan);
  const patientId = id(sp.patient);

  const header = (
    <div>
      <h1 className="text-2xl font-semibold">MRI-to-Care Planner</h1>
      <p className="text-sm text-slate-500">Decision support: structured options from MRI findings + clinical context. Nothing becomes a plan until a clinician signs off.</p>
    </div>
  );

  // ---- A plan: show suggestions + sign-off -------------------------------
  if (planId) {
    const { data: plan } = await db
      .from("care_plans")
      .select("*, patients(full_name, clinic_patient_id, age_years, sex), diagnostics(kind, body_region, impression, findings)")
      .eq("id", planId)
      .maybeSingle();
    if (!plan) return <div className="space-y-4">{header}<p className="card">Plan not found.</p></div>;
    const s = plan.suggestions as CarePlanSuggestion;
    const pt = plan.patients as { full_name: string; clinic_patient_id: string | null; age_years: number | null; sex: string | null };
    const dx = plan.diagnostics as { kind: string; body_region: string | null; impression: string | null; findings: { imaging_findings?: { structure: string; finding: string; grade: string | null }[] } } | null;

    return (
      <div className="space-y-4">
        {header}
        <div className="card flex flex-wrap items-center justify-between gap-2">
          <div>
            <Link href={`/patients/${plan.patient_id}`} className="font-semibold hover:underline">{pt.full_name}</Link>
            <div className="text-xs text-slate-500">{[pt.clinic_patient_id, pt.age_years && `${pt.age_years}y`, pt.sex, dx && `${dx.kind.toUpperCase()} ${dx.body_region ?? ""}`].filter(Boolean).join(" · ")}</div>
          </div>
          <span className={`chip ${plan.status === "signed_off" ? "bg-teal-100 text-teal-800" : plan.status === "declined" ? "bg-slate-200 text-slate-700" : "bg-amber-100 text-amber-800"}`}>
            {plan.status === "draft" ? "Draft — awaiting clinician sign-off" : plan.status === "signed_off" ? `Signed off ${new Date(plan.signed_off_at).toLocaleString()}` : "Declined"}
          </span>
        </div>

        {s.red_flags.length > 0 && (
          <div className="card border-red-300 bg-red-50 text-red-900">
            <strong>Red flags:</strong> {s.red_flags.join(", ")}. Prioritise urgent clinical evaluation over elective pathways.
          </div>
        )}

        {dx && (dx.findings?.imaging_findings?.length || dx.impression) && (
          <details className="card text-sm">
            <summary className="cursor-pointer font-medium">MRI findings used</summary>
            <ul className="mt-2 list-disc pl-5">
              {dx.findings?.imaging_findings?.map((f, i) => <li key={i}>{f.structure}: {f.finding}{f.grade ? ` (${f.grade})` : ""}</li>)}
            </ul>
            {dx.impression && <p className="mt-2"><em>Impression:</em> {dx.impression}</p>}
          </details>
        )}

        <div className="grid gap-3 lg:grid-cols-3">
          {s.options.map((o) => (
            <div key={o.pathway} className={`rounded-xl border-2 p-4 space-y-2 ${FIT_STYLE[o.fit]} ${plan.selected_pathway === o.pathway ? "ring-2 ring-brand" : ""}`}>
              <div className="flex items-center justify-between">
                <h2 className="font-semibold">{o.label}</h2>
                <span className="chip bg-white text-slate-700 border border-slate-200">{FIT_LABEL[o.fit]}</span>
              </div>
              <div>
                <span className="label">Why</span>
                <ul className="list-disc pl-5 text-sm space-y-0.5">{o.rationale.map((r, i) => <li key={i}>{r}</li>)}</ul>
              </div>
              {o.considerations.length > 0 && (
                <div>
                  <span className="label">Consider</span>
                  <ul className="list-disc pl-5 text-sm space-y-0.5">{o.considerations.map((r, i) => <li key={i}>{r}</li>)}</ul>
                </div>
              )}
              <div>
                <span className="label">Typical next steps</span>
                <ul className="list-disc pl-5 text-sm text-slate-600">{o.next_steps.map((r, i) => <li key={i}>{r}</li>)}</ul>
              </div>
              {o.ai_notes && <p className="rounded bg-white/70 p-2 text-xs text-slate-600"><strong>AI note:</strong> {o.ai_notes}</p>}
            </div>
          ))}
        </div>

        <details className="card text-sm">
          <summary className="cursor-pointer font-medium">PRP / biologics safety checklist</summary>
          <ul className="mt-2 list-disc pl-5">{s.contraindication_checks.map((c, i) => <li key={i}>{c}</li>)}</ul>
          {s.matched_terms.length > 0 && (
            <p className="mt-2 text-xs text-slate-500">Matched report terms: {s.matched_terms.map((m) => `${m.term} → ${PATHWAY_LABEL[m.signal]}`).join("; ")}</p>
          )}
        </details>

        {plan.status === "draft" ? (
          canSignOff(ctx.role) ? (
            <SignOffForm planId={plan.id} defaultPathway={s.options[0].pathway} />
          ) : (
            <p className="card text-sm text-slate-600">Only a clinician can sign off this plan.</p>
          )
        ) : (
          <div className="card text-sm">
            <strong>Clinician decision:</strong> {plan.selected_pathway ? PATHWAY_LABEL[plan.selected_pathway as keyof typeof PATHWAY_LABEL] : "—"}
            {plan.clinician_notes && <p className="mt-1 whitespace-pre-wrap text-slate-700">{plan.clinician_notes}</p>}
          </div>
        )}
        <p className="text-xs text-slate-500">{s.disclaimer}</p>
      </div>
    );
  }

  // ---- A patient: choose MRI + enter context -------------------------------
  if (patientId) {
    const [{ data: pt }, { data: mris }] = await Promise.all([
      db.from("patients").select("id, full_name, age_years").eq("id", patientId).maybeSingle(),
      db.from("diagnostics").select("id, kind, body_region, ordered_at, status, impression").eq("patient_id", patientId).in("kind", ["mri", "xray", "ct", "usg"]).neq("status", "ordered").order("ordered_at", { ascending: false }),
    ]);
    if (!pt) return <div className="space-y-4">{header}<p className="card">Patient not found.</p></div>;
    // Pull platelets / Hb from the latest blood report to pre-fill PRP safety checks.
    const { data: blood } = await db.from("diagnostics").select("findings").eq("patient_id", patientId).eq("kind", "blood").neq("status", "ordered").order("ordered_at", { ascending: false }).limit(1);
    const results = (blood?.[0]?.findings?.blood_results ?? []) as { test: string; value: string }[];
    const num = (re: RegExp) => {
      const r = results.find((b) => re.test(b.test.toLowerCase()));
      const n = r ? parseFloat(r.value.replace(/,/g, "")) : NaN;
      return Number.isFinite(n) ? n : undefined;
    };
    let platelets = num(/platelet|plt/);
    if (platelets && platelets > 2000) platelets = Math.round(platelets / 1000); // /µL → ×10³/µL
    return (
      <div className="space-y-4">
        {header}
        <ContextForm
          patient={{ id: pt.id, name: pt.full_name, age: pt.age_years }}
          diagnostics={(mris ?? []).map((d) => ({ id: d.id, label: `${d.kind.toUpperCase()} ${d.body_region ?? ""} · ${new Date(d.ordered_at).toLocaleDateString()}`, region: d.body_region }))}
          defaultDiagnostic={id(sp.diagnostic)}
          prefill={{ platelet_count: platelets, hemoglobin: num(/^h(a)?emoglobin|^hb\b|^hgb/) }}
        />
      </div>
    );
  }

  // ---- Index: MRIs awaiting discussion + recent plans ------------------------
  const [{ data: awaiting }, { data: plans }] = await Promise.all([
    db.from("followup_queue").select("id, patient_id, source_id, full_name, body_region, days_overdue").eq("tenant_id", ctx.tenant.id).eq("kind", "mri_discussion").eq("status", "open").limit(50),
    db.from("care_plans").select("id, status, selected_pathway, created_at, patients(full_name)").eq("tenant_id", ctx.tenant.id).order("created_at", { ascending: false }).limit(30),
  ]);

  return (
    <div className="space-y-4">
      {header}
      <section className="card space-y-2">
        <h2 className="font-semibold">MRIs awaiting discussion</h2>
        {(awaiting ?? []).length === 0 && <p className="text-sm text-slate-500">None. Capture an MRI report to start.</p>}
        <ul className="divide-y divide-slate-100">
          {(awaiting ?? []).map((a) => (
            <li key={a.id} className="flex items-center justify-between py-2 text-sm">
              <span><strong>{a.full_name}</strong> · {a.body_region ?? "MRI"} {a.days_overdue > 0 && <span className="text-red-600">· {a.days_overdue}d</span>}</span>
              <Link className="btn-ghost text-xs" href={`/care-planner?patient=${a.patient_id}&diagnostic=${a.source_id}`}>Plan</Link>
            </li>
          ))}
        </ul>
      </section>
      <section className="card space-y-2">
        <h2 className="font-semibold">Recent plans</h2>
        <ul className="divide-y divide-slate-100">
          {(plans ?? []).map((p) => (
            <li key={p.id}>
              <Link href={`/care-planner?plan=${p.id}`} className="flex justify-between py-2 text-sm hover:underline">
                <span>{(p.patients as unknown as { full_name: string })?.full_name}</span>
                <span className="text-slate-500 capitalize">{p.status.replace("_", " ")}{p.selected_pathway && ` · ${PATHWAY_LABEL[p.selected_pathway as keyof typeof PATHWAY_LABEL]}`}</span>
              </Link>
            </li>
          ))}
          {(plans ?? []).length === 0 && <li className="text-sm text-slate-500">No plans yet.</li>}
        </ul>
      </section>
    </div>
  );
}
