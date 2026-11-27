"use client";
import { useMemo, useState } from "react";
import Link from "next/link";

type Row = { id: string; full_name: string; clinic_patient_id: string | null; age_years: number | null; sex: string | null; referral_source: string | null; created_at: string };

/** Client-side filter: search text never leaves the device or lands in a URL. */
export function PatientTable({ rows }: { rows: Row[] }) {
  const [q, setQ] = useState("");
  const filtered = useMemo(() => {
    const s = q.trim().toLowerCase();
    return s ? rows.filter((r) => r.full_name.toLowerCase().includes(s) || (r.clinic_patient_id ?? "").toLowerCase().includes(s)) : rows;
  }, [q, rows]);
  return (
    <div className="space-y-3">
      <input className="input" placeholder="Filter by name or UHID" value={q} onChange={(e) => setQ(e.target.value)} />
      <ul className="divide-y divide-slate-200 rounded-xl border border-slate-200 bg-white">
        {filtered.map((r) => (
          <li key={r.id}>
            <Link href={`/patients/${r.id}`} className="flex items-center justify-between px-4 py-3 hover:bg-slate-50">
              <div>
                <div className="font-medium">{r.full_name}</div>
                <div className="text-xs text-slate-500">{[r.clinic_patient_id, r.age_years && `${r.age_years}y`, r.sex, r.referral_source].filter(Boolean).join(" · ")}</div>
              </div>
              <span className="text-xs text-slate-400">{new Date(r.created_at).toLocaleDateString()}</span>
            </Link>
          </li>
        ))}
        {filtered.length === 0 && <li className="px-4 py-6 text-center text-sm text-slate-500">No patients found.</li>}
      </ul>
    </div>
  );
}
