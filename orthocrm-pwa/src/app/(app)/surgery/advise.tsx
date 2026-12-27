"use client";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Plus } from "lucide-react";
import { adviseSurgery } from "../actions";

export function AdviseSurgery({ patientId }: { patientId: string }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState({ procedure_name: "", laterality: "", body_region: "", pre_op_diagnosis: "" });
  const [err, setErr] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const router = useRouter();
  if (!open) return <button className="btn-ghost text-xs" onClick={() => setOpen(true)}><Plus size={14} /> Advise surgery</button>;
  return (
    <div className="w-full space-y-2 rounded-lg bg-slate-50 p-3">
      <input className="input" placeholder="Planned procedure (e.g. ACL reconstruction)" value={v.procedure_name} onChange={(e) => setV({ ...v, procedure_name: e.target.value })} />
      <div className="grid grid-cols-2 gap-2">
        <input className="input" placeholder="Region (knee, shoulder…)" value={v.body_region} onChange={(e) => setV({ ...v, body_region: e.target.value })} />
        <select className="input" value={v.laterality} onChange={(e) => setV({ ...v, laterality: e.target.value })}>
          <option value="">Side…</option><option value="left">Left</option><option value="right">Right</option><option value="bilateral">Bilateral</option><option value="na">Not applicable</option>
        </select>
      </div>
      <textarea className="input min-h-16" placeholder="Pre-operative diagnosis" value={v.pre_op_diagnosis} onChange={(e) => setV({ ...v, pre_op_diagnosis: e.target.value })} />
      <div className="flex gap-2">
        <button className="btn-primary text-xs" disabled={pending} onClick={() => start(async () => {
          const r = await adviseSurgery({ patient_id: patientId, ...v, laterality: (v.laterality || null) as never });
          if (!r.ok) return setErr(r.error);
          router.push(`/surgery/${r.data!.id}`);
        })}>Add to surgery waiting list</button>
        <button className="btn-ghost text-xs" onClick={() => setOpen(false)}>Cancel</button>
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
    </div>
  );
}
