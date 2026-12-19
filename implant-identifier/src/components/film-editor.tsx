"use client";
import { useMemo, useRef, useState } from "react";
import { needsAnchor, type ComponentKind, type Point, type View } from "@/engine";
import { ImgCanvas, svgPoint } from "./img-canvas";
import { AnalysisOverlay } from "./overlay";
import { COMPONENT_LABEL, landmarkSpec, type CaseSetup, type FilmState, type Marks } from "./case-model";
import { analyzeOne, filmSetup } from "./run";

type Tool =
  | { t: "scale" }
  | { t: "seed" | "roi" | "rim" | "anchor" | "landmarks"; c: ComponentKind };

export function FilmEditor({ setup, view, comps, film, onChange }: {
  setup: CaseSetup;
  view: View;
  comps: ComponentKind[];
  film: FilmState;
  onChange: (f: FilmState) => void;
}) {
  const [tool, setTool] = useState<Tool>({ t: "scale" });
  const [roiStart, setRoiStart] = useState<Point | null>(null);
  const svgRef = useRef<SVGSVGElement>(null);
  const unit = Math.max(film.img.width, film.img.height) / 400;

  const analyses = useMemo(
    () => comps.map((c) => ({ c, r: analyzeOne(setup, view, c, film) })),
    [comps, setup, view, film],
  );

  const setMarks = (c: ComponentKind, fn: (m: Marks) => Marks) =>
    onChange({ ...film, marks: { ...film.marks, [c]: fn(film.marks[c] ?? { landmarks: [] }) } });

  function onTap(e: React.PointerEvent<SVGSVGElement>) {
    if (!svgRef.current) return;
    const p = svgPoint(e, svgRef.current);
    if (tool.t === "scale") {
      onChange({ ...film, scale: film.scale.length >= 2 ? [p] : [...film.scale, p] });
      return;
    }
    const c = tool.c;
    if (tool.t === "seed") setMarks(c, (m) => ({ ...m, seed: p }));
    else if (tool.t === "anchor") setMarks(c, (m) => ({ ...m, anchor: p }));
    else if (tool.t === "rim") setMarks(c, (m) => ({ ...m, rim: (m.rim?.length ?? 0) >= 3 ? [p] : [...(m.rim ?? []), p] }));
    else if (tool.t === "landmarks") {
      const n = landmarkSpec(c)?.count ?? 1;
      setMarks(c, (m) => ({ ...m, landmarks: m.landmarks.length >= n ? [p] : [...m.landmarks, p] }));
    } else if (tool.t === "roi") {
      if (!roiStart) { setRoiStart(p); return; }
      setMarks(c, (m) => ({ ...m, roi: { x0: roiStart.x, y0: roiStart.y, x1: p.x, y1: p.y } }));
      setRoiStart(null);
    }
  }

  const steps: { tool: Tool; label: string; done: boolean; hint: string; optional?: boolean }[] = [
    { tool: { t: "scale" }, label: "Scale", done: film.scale.length === 2, hint: "Tap both ends of the scale bar or calibration marker, then enter its length below", optional: true },
  ];
  for (const c of comps) {
    const m = film.marks[c];
    const name = COMPONENT_LABEL[c];
    steps.push({ tool: { t: "seed", c }, label: `${name}: tap metal`, done: Boolean(m?.seed), hint: `Tap on the ${name.toLowerCase()} (the bright metal)` });
    steps.push({ tool: { t: "roi", c }, label: `${name}: box`, done: Boolean(m?.roi), hint: "Optional: tap two opposite corners of a box around this component, to keep a touching component (head, cup, femoral component) out", optional: true });
    if (c === "acetabular_cup" && view === "ap") steps.push({ tool: { t: "rim", c }, label: "Cup: rim + dome", done: (m?.rim?.length ?? 0) === 3, hint: "Tap the two ends of the cup opening (lateral rim, then medial rim), then the top of the dome", optional: true });
    if (needsAnchor(c, filmSetup(setup, view))) steps.push({ tool: { t: "anchor", c }, label: `${name}: bone point`, done: Boolean(m?.anchor), hint: "Tap a point in the bone that this component sits on (inside the femoral box, the patella or the acetabular bone); zones are measured around it" });
    const ls = view === "ap" ? landmarkSpec(c) : null;
    if (ls) steps.push({ tool: { t: "landmarks", c }, label: `${name}: landmark${ls.count > 1 ? "s" : ""}`, done: (m?.landmarks.length ?? 0) >= ls.count, hint: ls.hint, optional: true });
  }
  const active = steps.find((s) => JSON.stringify(s.tool) === JSON.stringify(tool)) ?? steps[0];

  return (
    <div className="grid gap-3 lg:grid-cols-[1fr_300px]">
      <ImgCanvas img={film.img} svgProps={{ ref: svgRef, onPointerDown: onTap, style: { cursor: "crosshair" } }}>
        {analyses.map(({ c, r }) => r.a && <AnalysisOverlay key={c} a={r.a} unit={unit} />)}
        {film.scale.length > 0 && (
          <g>
            {film.scale.length === 2 && <line x1={film.scale[0].x} y1={film.scale[0].y} x2={film.scale[1].x} y2={film.scale[1].y} stroke="#facc15" strokeWidth={unit * 0.6} />}
            {film.scale.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={unit * 1.6} fill="#facc15" />)}
          </g>
        )}
        {comps.map((c) => {
          const m = film.marks[c];
          if (!m) return null;
          return (
            <g key={c}>
              {m.seed && <circle cx={m.seed.x} cy={m.seed.y} r={unit * 2} fill="none" stroke="#22d3ee" strokeWidth={unit * 0.6} />}
              {m.anchor && <circle cx={m.anchor.x} cy={m.anchor.y} r={unit * 1.8} fill="#a78bfa" />}
              {m.roi && <rect x={Math.min(m.roi.x0, m.roi.x1)} y={Math.min(m.roi.y0, m.roi.y1)} width={Math.abs(m.roi.x1 - m.roi.x0)} height={Math.abs(m.roi.y1 - m.roi.y0)} fill="none" stroke="#22d3ee" strokeDasharray={`${unit * 2} ${unit * 1.5}`} strokeWidth={unit * 0.5} />}
              {m.rim?.map((p, i) => <circle key={i} cx={p.x} cy={p.y} r={unit * 1.5} fill="#fb923c" />)}
              {m.landmarks.map((p, i) => (
                <g key={i}>
                  <path d={`M${p.x - unit * 2.5},${p.y}h${unit * 5}M${p.x},${p.y - unit * 2.5}v${unit * 5}`} stroke="#f472b6" strokeWidth={unit * 0.6} />
                  <text x={p.x + unit * 2.5} y={p.y - unit * 2} fontSize={unit * 3} fill="#f472b6">{i + 1}</text>
                </g>
              ))}
            </g>
          );
        })}
        {roiStart && <circle cx={roiStart.x} cy={roiStart.y} r={unit * 1.2} fill="#22d3ee" />}
      </ImgCanvas>

      <div className="space-y-3 text-sm">
        <div className="panel space-y-1.5">
          {steps.map((s) => {
            const on = s === active;
            return (
              <button key={JSON.stringify(s.tool)} onClick={() => { setTool(s.tool); setRoiStart(null); }}
                className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left transition ${on ? "bg-brand text-white" : "hover:bg-white/5"}`}>
                <span className={`grid h-5 w-5 shrink-0 place-items-center rounded-full text-[11px] ${s.done ? "bg-emerald-500 text-black" : "border border-white/30"}`}>{s.done ? "✓" : ""}</span>
                <span className="flex-1">{s.label}</span>
                {s.optional && <span className="text-[10px] uppercase tracking-wide opacity-60">optional</span>}
              </button>
            );
          })}
        </div>
        <p className="rounded-lg bg-cyan-500/10 px-3 py-2 text-cyan-100">{active.hint}</p>

        {tool.t === "scale" && (
          <div className="panel space-y-2">
            <label className="flex items-center justify-between gap-2">Marker length (mm)
              <input type="number" min={1} step="0.1" value={film.lengthMm || ""} onChange={(e) => onChange({ ...film, lengthMm: Number(e.target.value) })} className="w-24 rounded-md bg-black/40 px-2 py-1 text-right" />
            </label>
            <label className="flex items-center justify-between gap-2">Magnification factor
              <input type="number" min={1} max={1.5} step="0.01" value={film.magnification} onChange={(e) => onChange({ ...film, magnification: Number(e.target.value) })} className="w-24 rounded-md bg-black/40 px-2 py-1 text-right" />
            </label>
            <p className="text-xs text-gray-400">Use 1.00 when the marker sits at the level of the joint (calibration ball). Use the film&apos;s magnification factor (often 1.10–1.20) when the scale is printed on the film or sits at the detector.</p>
            <label className="flex items-center justify-between gap-2">or known implant size (mm)
              <input type="number" min={1} step="0.5" value={film.knownSizeMm ?? ""} placeholder="—" onChange={(e) => onChange({ ...film, knownSizeMm: e.target.value ? Number(e.target.value) : undefined })} className="w-24 rounded-md bg-black/40 px-2 py-1 text-right" />
            </label>
            <p className="text-xs text-gray-400">Cup outer diameter (hip AP) or tibial tray width (knee AP), from the operation note. Used only when no scale is drawn. If only one of the two films has a scale, the other is matched through the implant&apos;s size.</p>
            {film.scale.length > 0 && <button className="btn-ghost w-full" onClick={() => onChange({ ...film, scale: [] })}>Clear scale</button>}
          </div>
        )}

        {tool.t !== "scale" && (() => {
          const c = tool.c;
          const r = analyses.find((x) => x.c === c)?.r;
          const m = film.marks[c];
          return (
            <div className="panel space-y-2">
              <div className="font-medium">{COMPONENT_LABEL[c]}</div>
              {r?.a ? (
                <>
                  <p className="text-xs text-gray-400">Cyan = metal found. Red lines = radiolucent band, green = bone contact, grey = not assessable. Adjust the threshold until only this component is cyan.</p>
                  <label className="block text-xs">Metal threshold: {Math.round(m?.threshold ?? r.a.mask.threshold)}
                    <input type="range" min={60} max={250} value={Math.round(m?.threshold ?? r.a.mask.threshold)} onChange={(e) => setMarks(c, (mm) => ({ ...mm, threshold: Number(e.target.value) }))} className="w-full" />
                  </label>
                  {m?.threshold !== undefined && <button className="btn-ghost w-full" onClick={() => setMarks(c, (mm) => ({ ...mm, threshold: undefined }))}>Automatic threshold</button>}
                </>
              ) : (
                <p className="text-xs text-amber-300">{r?.error ?? (r?.missing ? `Still needed: ${r.missing}` : "")}</p>
              )}
              {tool.t === "roi" && m?.roi && <button className="btn-ghost w-full" onClick={() => setMarks(c, (mm) => ({ ...mm, roi: undefined }))}>Remove box</button>}
              {tool.t === "rim" && (m?.rim?.length ?? 0) > 0 && <button className="btn-ghost w-full" onClick={() => setMarks(c, (mm) => ({ ...mm, rim: undefined }))}>Clear rim taps</button>}
              {tool.t === "landmarks" && (m?.landmarks.length ?? 0) > 0 && <button className="btn-ghost w-full" onClick={() => setMarks(c, (mm) => ({ ...mm, landmarks: [] }))}>Clear landmarks</button>}
            </div>
          );
        })()}
      </div>
    </div>
  );
}
