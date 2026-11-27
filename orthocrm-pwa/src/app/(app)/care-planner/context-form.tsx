"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { draftCarePlan } from "../actions";

type Dx = { id: string; label: string; region: string | null };

const RED_FLAGS = [
  ["fever_or_infection", "Fever / suspected infection"],
  ["unexplained_weight_loss", "Unexplained weight loss"],
  ["cancer_history", "History of malignancy"],
  ["night_pain_unrelenting", "Unrelenting night pain"],
  ["bladder_bowel_change", "Bladder / bowel change"],
  ["progressive_weakness", "Progressive weakness"],
] as const;

export function ContextForm({
  patient,
  diagnostics,
  defaultDiagnostic,
  prefill,
}: {
  patient: { id: string; name: string; age: number | null };
  diagnostics: Dx[];
  defaultDiagnostic?: string;
  prefill: { platelet_count?: number; hemoglobin?: number };
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const [dx, setDx] = useState(defaultDiagnostic ?? diagnostics[0]?.id ?? "");

  function submit(fd: FormData) {
    const n = (k: string) => (fd.get(k) ? Number(fd.get(k)) : undefined);
    const b = (k: string) => fd.get(k) === "on";
    const context = {
      body_region: String(fd.get("body_region") || diagnostics.find((d) => d.id === dx)?.region || ""),
      age_years: n("age_years"),
      symptom_duration_weeks: n("symptom_duration_weeks"),
      pain_score: n("pain_score"),
      prior_rehab_weeks: n("prior_rehab_weeks") ?? 0,
      prior_injections: n("prior_injections") ?? 0,
      mechanical_symptoms: b("mechanical_symptoms"),
      neuro_deficit: b("neuro_deficit"),
      recent_trauma: b("recent_trauma"),
      activity_goal: String(fd.get("activity_goal")) as "recreational",
      red_flags: Object.fromEntries(RED_FLAGS.map(([k]) => [k, b(k)])),
      on_anticoagulants: b("on_anticoagulants"),
      diabetes: b("diabetes"),
      platelet_count: n("platelet_count"),
      hemoglobin: n("hemoglobin"),
    };
    start(async () => {
      const r = await draftCarePlan({ patient_id: patient.id, diagnostic_id: dx || null, context });
      if (r.ok) router.push(`/care-planner?plan=${r.data!.id}`);
      else setErr(r.error);
    });
  }

  return (
    <form action={submit} className="card space-y-4">
      <h2 className="font-semibold">{patient.name}</h2>
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="label">Imaging report</label>
          <select className="input" value={dx} onChange={(e) => setDx(e.target.value)}>
            <option value="">No report (context only)</option>
            {diagnostics.map((d) => <option key={d.id} value={d.id}>{d.label}</option>)}
          </select>
        </div>
        <div><label className="label">Body region</label><input name="body_region" className="input" placeholder={diagnostics.find((d) => d.id === dx)?.region ?? "e.g. knee"} /></div>
        <div><label className="label">Age</label><input name="age_years" type="number" min={0} max={130} defaultValue={patient.age ?? ""} className="input" /></div>
        <div><label className="label">Symptom duration (weeks)</label><input name="symptom_duration_weeks" type="number" min={0} className="input" /></div>
        <div><label className="label">Pain score (0–10)</label><input name="pain_score" type="number" min={0} max={10} className="input" /></div>
        <div><label className="label">Structured rehab completed (weeks)</label><input name="prior_rehab_weeks" type="number" min={0} defaultValue={0} className="input" /></div>
        <div><label className="label">Prior injections (count)</label><input name="prior_injections" type="number" min={0} defaultValue={0} className="input" /></div>
        <div>
          <label className="label">Activity goal</label>
          <select name="activity_goal" className="input" defaultValue="recreational">
            <option value="sedentary">Daily living</option><option value="recreational">Recreational</option><option value="athlete">Athlete / high demand</option>
          </select>
        </div>
        <div><label className="label">Platelets (×10³/µL)</label><input name="platelet_count" type="number" step="any" defaultValue={prefill.platelet_count ?? ""} className="input" /></div>
        <div><label className="label">Haemoglobin (g/dL)</label><input name="hemoglobin" type="number" step="any" defaultValue={prefill.hemoglobin ?? ""} className="input" /></div>
      </div>
      <fieldset className="grid gap-2 text-sm sm:grid-cols-3">
        <legend className="label">Clinical findings</legend>
        {[["mechanical_symptoms", "Mechanical symptoms (locking/giving way)"], ["neuro_deficit", "Neurological deficit"], ["recent_trauma", "Recent trauma"], ["on_anticoagulants", "On anticoagulants/antiplatelets"], ["diabetes", "Diabetes"]].map(([k, l]) => (
          <label key={k} className="flex items-center gap-2"><input type="checkbox" name={k} /> {l}</label>
        ))}
      </fieldset>
      <fieldset className="grid gap-2 text-sm sm:grid-cols-3">
        <legend className="label text-red-700">Red flags</legend>
        {RED_FLAGS.map(([k, l]) => <label key={k} className="flex items-center gap-2"><input type="checkbox" name={k} /> {l}</label>)}
      </fieldset>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <button className="btn-primary" disabled={pending}>{pending ? "Analysing…" : "Generate options"}</button>
    </form>
  );
}
