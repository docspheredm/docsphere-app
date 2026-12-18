"use client";
import { scoreInfection, WORKUP_ORDER, type InfectionInputs } from "@/engine";

const NUM: { key: keyof InfectionInputs; label: string; unit: string }[] = [
  { key: "serumCrpMgDl", label: "Serum CRP", unit: "mg/dL" },
  { key: "dDimerNgMl", label: "D-dimer", unit: "ng/mL" },
  { key: "esrMmH", label: "ESR", unit: "mm/h" },
  { key: "synovialWbc", label: "Synovial WBC", unit: "cells/µL" },
  { key: "synovialPmnPct", label: "Synovial PMN", unit: "%" },
  { key: "alphaDefensinSco", label: "Alpha-defensin", unit: "S/CO" },
  { key: "synovialCrpMgL", label: "Synovial CRP", unit: "mg/L" },
];

export function InfectionPanel({ value, onChange, emphasised }: { value: InfectionInputs; onChange: (v: InfectionInputs) => void; emphasised: boolean }) {
  const r = scoreInfection(value);
  const tone = r.major || r.score >= 6 ? "text-rose-300" : r.score >= 2 ? "text-amber-300" : "text-emerald-300";
  return (
    <section className={`panel space-y-3 ${emphasised ? "border-amber-400/50" : ""}`}>
      <div>
        <h2 className="text-lg font-semibold">Infection work-up (ICM 2018)</h2>
        <p className="text-sm text-gray-400">
          {emphasised
            ? "A component falls above the lowest radiographic category, or its radiolucent lines are progressive. Check infective and inflammatory parameters to look for a cause."
            : "Available for every case. Scoring follows the 2018 International Consensus Meeting definition of hip and knee periprosthetic joint infection (Parvizi et al., J Arthroplasty 2018)."}
        </p>
      </div>
      <ol className="list-decimal space-y-1 pl-5 text-sm">
        {WORKUP_ORDER.map((s) => <li key={s}>{s}</li>)}
      </ol>
      <div className="grid gap-2 sm:grid-cols-2">
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(value.sinusTract)} onChange={(e) => onChange({ ...value, sinusTract: e.target.checked })} /> Sinus tract communicating with the joint</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={Boolean(value.twoPositiveCultures)} onChange={(e) => onChange({ ...value, twoPositiveCultures: e.target.checked })} /> Two positive cultures, same organism</label>
        {NUM.map((n) => (
          <label key={n.key} className="flex items-center justify-between gap-2 text-sm">
            <span>{n.label} <span className="text-gray-500">({n.unit})</span></span>
            <input type="number" step="any" inputMode="decimal" value={(value[n.key] as number | null | undefined) ?? ""}
              onChange={(e) => onChange({ ...value, [n.key]: e.target.value === "" ? null : Number(e.target.value) })}
              className="w-28 rounded-md bg-black/40 px-2 py-1 text-right" />
          </label>
        ))}
        <label className="flex items-center justify-between gap-2 text-sm">
          <span>Leukocyte esterase strip</span>
          <select value={value.leukocyteEsterase ?? ""} onChange={(e) => onChange({ ...value, leukocyteEsterase: (e.target.value || null) as InfectionInputs["leukocyteEsterase"] })} className="w-28 rounded-md bg-black/40 px-2 py-1">
            <option value="">—</option><option value="neg">neg / trace</option><option value="+">+</option><option value="++">++</option>
          </select>
        </label>
      </div>
      <table className="w-full text-sm">
        <thead className="text-left text-xs text-gray-400"><tr><th className="py-1">Marker</th><th>Threshold</th><th>Points</th><th>Result</th></tr></thead>
        <tbody>
          {r.markers.map((m) => (
            <tr key={m.key} className="border-t border-white/5">
              <td className="py-1">{m.label}</td><td>{m.threshold}</td><td>{m.points}</td>
              <td className={m.positive === null ? "text-gray-500" : m.positive ? "text-rose-300" : "text-emerald-300"}>{m.positive === null ? "not entered" : m.positive ? "positive" : "negative"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="text-xs text-gray-500">Serum CRP and D-dimer share one 2-point item. Thresholds are for chronic infection (more than 6 weeks after surgery).</p>
      <div className="rounded-lg bg-black/30 px-3 py-2">
        <div className="text-xs text-gray-400">Preoperative score {r.major ? "— major criterion present" : `: ${r.score}`}</div>
        <div className={`text-base font-semibold ${tone}`}>{r.result}</div>
      </div>
    </section>
  );
}
