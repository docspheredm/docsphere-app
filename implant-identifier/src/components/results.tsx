"use client";
import { Fragment } from "react";
import { COMPONENT_LABEL } from "./case-model";
import { ImgCanvas } from "./img-canvas";
import { AnalysisOverlay } from "./overlay";
import type { ComponentResult } from "./run";

const LEVEL_TONE = ["border-emerald-500/40 bg-emerald-500/5", "border-amber-400/50 bg-amber-400/5", "border-rose-500/50 bg-rose-500/5"];
const LEVEL_TEXT = ["text-emerald-300", "text-amber-300", "text-rose-300"];

export function ComponentReport({ r }: { r: ComponentResult }) {
  const name = COMPONENT_LABEL[r.kind];
  if (!r.report) {
    return (
      <section className="panel">
        <h3 className="font-semibold">{name}</h3>
        <p className="text-sm text-gray-400">{r.pending.length ? `Not ready — ${r.pending.join(" · ")}` : "Add the baseline and current films of this view and tap the component on both."}</p>
      </section>
    );
  }
  const rep = r.report;
  const main = rep.classifications[0];
  const progressive = r.pairs.some((p) => p.zones.some((z) => z.progressive));
  const tone = Math.max(main.level, progressive ? 1 : 0);
  return (
    <section className={`panel space-y-4 border ${LEVEL_TONE[Math.max(rep.maxLevel, tone)]}`}>
      <header>
        <h3 className="text-lg font-semibold">{name}</h3>
        <p className={`text-base ${LEVEL_TEXT[tone]}`}>
          {main.system.split(" — ")[0]}: <b>{main.category}</b>
        </p>
        <p className="text-sm text-gray-300">
          {rep.zoneFindings.length ? <>Radiolucent zones: {rep.zoneFindings.join(", ")}.</> : "No zone shows a radiolucent line on the current film."}
        </p>
      </header>

      {r.pairs.map((p) => (
        <div key={p.viewKey} className="space-y-2">
          <div className="text-sm font-medium text-gray-300">{p.view} view {p.calibrated ? "" : "· no scale (relative)"}</div>
          <div className="grid grid-cols-2 gap-2">
            {(["base", "cur"] as const).map((k) => {
              const a = p[k];
              const unit = Math.max(a.mask.width, a.mask.height) / 400;
              return (
                <figure key={k}>
                  <ImgCanvas img={k === "base" ? p.baseImg : p.curImg}>
                    <AnalysisOverlay a={a} unit={unit} />
                  </ImgCanvas>
                  <figcaption className="mt-1 text-center text-xs text-gray-400">{k === "base" ? "Baseline" : "Current"}</figcaption>
                </figure>
              );
            })}
          </div>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[460px] text-sm">
              <thead className="text-left text-xs text-gray-400">
                <tr><th className="py-1">Zone</th><th>Baseline</th><th>Current</th><th>Change</th><th>Reading</th></tr>
              </thead>
              <tbody>
                {p.zones.map((z) => {
                  const fmt = (lucent: boolean, mm: number | null) => (lucent ? (mm !== null ? `${mm} mm` : "present") : "none");
                  const reading = !z.assessable ? "not assessable" : z.progressive ? "progressive" : z.significant ? "radiolucent line" : z.currentLucent ? "thin line" : "bone contact";
                  const tone = !z.assessable ? "text-gray-500" : z.progressive ? "text-rose-300" : z.significant ? "text-amber-300" : "text-emerald-300";
                  return (
                    <tr key={z.zone} className="border-t border-white/5">
                      <td className="py-1">{z.zone}</td>
                      <td>{fmt(z.baselineLucent, z.baselineMm)}</td>
                      <td>{fmt(z.currentLucent, z.currentMm)}</td>
                      <td>{z.changeMm !== null ? `${z.changeMm > 0 ? "+" : ""}${z.changeMm} mm` : z.ratio !== null ? `×${z.ratio}` : "—"}</td>
                      <td className={tone}>{reading}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
      ))}

      <div className="space-y-3">
        {rep.classifications.map((c) => (
          <div key={c.system} className="rounded-lg bg-black/25 px-3 py-2">
            <div className="text-xs text-gray-400">{c.system}</div>
            <div className={`font-semibold ${LEVEL_TEXT[c.level]}`}>{c.category}</div>
            <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-gray-300">
              {c.detail.map((d, i) => <li key={i}>{d}</li>)}
            </ul>
            <div className="mt-1 text-[11px] text-gray-500">{c.reference}</div>
          </div>
        ))}
      </div>

      {r.design && (
        <div className="rounded-lg bg-black/25 px-3 py-2">
          <div className="text-xs text-gray-400">Implant design read-out (current AP film)</div>
          <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-4 gap-y-0.5 text-sm">
            {r.design.measurements.map((m) => <Fragment key={m.label}><dt className="text-gray-400">{m.label}</dt><dd>{m.value}</dd></Fragment>)}
          </dl>
          {r.design.families.length > 0 && (
            <ul className="mt-2 list-disc pl-5 text-sm">
              {r.design.families.map((f) => <li key={f.name}>Consistent with: <b>{f.name}</b> <span className="text-gray-400">({f.why})</span></li>)}
            </ul>
          )}
          {r.design.shortlist && (
            <div className="mt-2 border-t border-white/10 pt-2 text-sm">
              {r.design.shortlist.items.length > 0 ? (
                <>
                  <div>
                    Design consistent with:{" "}
                    <b>{r.design.shortlist.items.map((i) => (i.manufacturer === "Various" ? i.name : `${i.manufacturer} ${i.name}`)).join(", ")}</b>
                    {r.design.shortlist.tiedBeyond > 0 && <span className="text-gray-400"> (and {r.design.shortlist.tiedBeyond} more catalogue design{r.design.shortlist.tiedBeyond > 1 ? "s" : ""} equally consistent)</span>}
                  </div>
                  <ul className="mt-1 list-disc pl-5 text-xs text-gray-400">
                    {r.design.shortlist.items.map((i) => (
                      <li key={i.id}>{i.name}: matches {i.matched.join(", ")}{i.needsVerification ? " — some features not yet confirmed from a primary source" : ""}</li>
                    ))}
                  </ul>
                </>
              ) : (
                <div className="text-gray-400">No design in the catalogue ({r.design.shortlist.catalogueSize} entries) matches all measured features.</div>
              )}
              <div className="mt-1 text-[11px] text-gray-500">Read from the film: {r.design.shortlist.basis.join("; ")}.</div>
            </div>
          )}
          <p className="mt-1 text-[11px] text-gray-500">{r.design.shortlist?.caveat ?? "Design family only. Confirm the make and model from the operation note or implant sticker."}</p>
        </div>
      )}

      {rep.limitations.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-xs text-gray-400">
          {rep.limitations.map((l) => <li key={l}>{l}</li>)}
        </ul>
      )}
    </section>
  );
}
