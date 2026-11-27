"use client";
import { useState, useTransition } from "react";
import { signOffCarePlan } from "../actions";
import { PATHWAY_LABEL } from "@/lib/care-planner/rules";
import type { Pathway } from "@/lib/types";

export function SignOffForm({ planId, defaultPathway }: { planId: string; defaultPathway: Pathway }) {
  const [pathway, setPathway] = useState<Pathway>(defaultPathway);
  const [notes, setNotes] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [createLead, setCreateLead] = useState(true);
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);

  const submit = (decision: "signed_off" | "declined") =>
    start(async () => {
      const r = await signOffCarePlan({ id: planId, decision, selected_pathway: decision === "signed_off" ? pathway : null, clinician_notes: notes, create_lead: createLead });
      if (!r.ok) setErr(r.error);
    });

  return (
    <div className="card space-y-3 border-brand/40">
      <h2 className="font-semibold">Clinician decision</h2>
      <div className="flex flex-wrap gap-3 text-sm">
        {(Object.keys(PATHWAY_LABEL) as Pathway[]).map((p) => (
          <label key={p} className="flex items-center gap-2"><input type="radio" checked={pathway === p} onChange={() => setPathway(p)} /> {PATHWAY_LABEL[p]}</label>
        ))}
      </div>
      <textarea className="input min-h-20" placeholder="Clinical reasoning, examination findings, plan details…" value={notes} onChange={(e) => setNotes(e.target.value)} />
      {pathway !== "conservative" && (
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={createLead} onChange={(e) => setCreateLead(e.target.checked)} /> Track as a recommended procedure (30-day unbooked follow-up)</label>
      )}
      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} className="mt-1" />
        I have reviewed the images and examined the patient; this decision is my own clinical judgement.
      </label>
      {err && <p className="text-sm text-red-600">{err}</p>}
      <div className="flex gap-2">
        <button className="btn-primary" disabled={!confirm || pending} onClick={() => submit("signed_off")}>Sign off</button>
        <button className="btn-ghost" disabled={pending} onClick={() => submit("declined")}>Decline suggestions</button>
      </div>
    </div>
  );
}
