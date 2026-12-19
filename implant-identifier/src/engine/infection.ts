/**
 * Infection workup for a component whose radiographic category is above the lowest one.
 * Scoring follows the 2018 ICM / Parvizi definition of periprosthetic hip and knee infection
 * (J Arthroplasty 2018;33:1309-1314.e2, doi:10.1016/j.arth.2018.02.078). Thresholds are for chronic PJI.
 */
export type InfectionInputs = {
  sinusTract?: boolean;
  twoPositiveCultures?: boolean;
  serumCrpMgDl?: number | null;
  dDimerNgMl?: number | null;
  esrMmH?: number | null;
  synovialWbc?: number | null;
  synovialPmnPct?: number | null;
  alphaDefensinSco?: number | null;
  leukocyteEsterase?: "neg" | "+" | "++" | null;
  synovialCrpMgL?: number | null;
};

export type Marker = { key: keyof InfectionInputs; label: string; unit: string; threshold: string; points: number; positive: boolean | null };

export const WORKUP_ORDER = [
  "Serum CRP, ESR and D-dimer",
  "If any is raised, or clinical suspicion remains: joint aspiration for synovial WBC count, neutrophil (PMN) %, leukocyte esterase strip, alpha-defensin, synovial CRP and culture",
  "Stop antibiotics at least 2 weeks before aspiration when clinically safe",
];

export function scoreInfection(i: InfectionInputs) {
  const gt = (v: number | null | undefined, t: number) => (v === null || v === undefined || Number.isNaN(v) ? null : v > t);
  const markers: Marker[] = [
    { key: "serumCrpMgDl", label: "Serum CRP", unit: "mg/dL", threshold: "> 1 mg/dL (> 10 mg/L)", points: 2, positive: gt(i.serumCrpMgDl, 1) },
    { key: "dDimerNgMl", label: "D-dimer", unit: "ng/mL", threshold: "> 860 ng/mL", points: 2, positive: gt(i.dDimerNgMl, 860) },
    { key: "esrMmH", label: "ESR", unit: "mm/h", threshold: "> 30 mm/h", points: 1, positive: gt(i.esrMmH, 30) },
    { key: "synovialWbc", label: "Synovial WBC", unit: "cells/µL", threshold: "> 3000 cells/µL", points: 3, positive: gt(i.synovialWbc, 3000) },
    { key: "alphaDefensinSco", label: "Alpha-defensin", unit: "S/CO", threshold: "signal/cut-off > 1", points: 3, positive: gt(i.alphaDefensinSco, 1) },
    { key: "leukocyteEsterase", label: "Leukocyte esterase", unit: "", threshold: "++", points: 3, positive: i.leukocyteEsterase ? i.leukocyteEsterase === "++" : null },
    { key: "synovialPmnPct", label: "Synovial PMN", unit: "%", threshold: "> 80%", points: 2, positive: gt(i.synovialPmnPct, 80) },
    { key: "synovialCrpMgL", label: "Synovial CRP", unit: "mg/L", threshold: "> 6.9 mg/L", points: 1, positive: gt(i.synovialCrpMgL, 6.9) },
  ];
  const major = Boolean(i.sinusTract || i.twoPositiveCultures);
  // Serum CRP and D-dimer share one 2-point slot in the 2018 definition.
  const crpOrDdimer = markers[0].positive || markers[1].positive ? 2 : 0;
  const rest = markers.slice(2).reduce((s, m) => s + (m.positive ? m.points : 0), 0);
  const score = crpOrDdimer + rest;
  const entered = markers.some((m) => m.positive !== null);
  const result = major
    ? "Infected (major criterion)"
    : !entered ? "Awaiting results"
    : score >= 6 ? "Infected (preoperative score ≥ 6)"
    : score >= 2 ? "Possibly infected (score 2–5): add intraoperative findings"
    : "Not infected (score 0–1)";
  return { markers, score, major, result };
}
