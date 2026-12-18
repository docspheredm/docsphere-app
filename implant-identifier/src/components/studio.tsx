"use client";
import Link from "next/link";
import { useMemo, useState } from "react";
import type { ComponentKind, Fixation, InfectionInputs, View } from "@/engine";
import { fileToImg } from "@/engine/browser";
import { BRAND } from "@/brand";
import {
  COMPONENT_LABEL, PROCEDURES, VIEW_LABEL, componentsFor, componentsInView, jointOf, viewsFor,
  type CaseSetup, type FilmKey, type FilmState, type Procedure,
} from "./case-model";
import { FilmEditor } from "./film-editor";
import { InfectionPanel } from "./infection-panel";
import { ComponentReport } from "./results";
import { runCase, type Films } from "./run";

const DEFAULT_SETUP: CaseSetup = { procedure: "tha", side: "right", patellaResurfaced: false, fixation: {}, anteriorOnImage: "right" };

export function Studio() {
  const [setup, setSetup] = useState<CaseSetup>(DEFAULT_SETUP);
  const [films, setFilms] = useState<Films>({});
  const [view, setView] = useState<View>("ap");
  const [which, setWhich] = useState<FilmKey>("baseline");
  const [lab, setLab] = useState<InfectionInputs>({});
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const views = viewsFor(setup);
  const curView = views.includes(view) ? view : views[0];
  const comps = componentsFor(setup);
  const film = films[curView]?.[which];

  const results = useMemo(() => runCase(setup, films), [setup, films]);
  const anyReport = results.some((r) => r.report);
  const emphasise = results.some((r) => r.report?.recommendInfectionWorkup);

  function setFilm(v: View, k: FilmKey, f: FilmState | undefined) {
    setFilms((all) => ({ ...all, [v]: { ...all[v], [k]: f } }));
  }

  async function onFile(file: File | undefined, k: FilmKey) {
    if (!file) return;
    setBusy(true); setErr(null);
    try {
      const img = await fileToImg(file);
      const prev = films[curView]?.[k];
      setFilm(curView, k, { img, fileName: file.name, date: prev?.date ?? "", scale: [], lengthMm: 25, magnification: 1, marks: {} });
      setWhich(k);
    } catch {
      setErr("Could not open that file. Use a JPEG or PNG export of the X-ray (DICOM is not read yet).");
    } finally {
      setBusy(false);
    }
  }

  const joint = jointOf(setup.procedure);

  return (
    <main className="mx-auto max-w-6xl space-y-6 px-4 pb-24 pt-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">{BRAND.name} <span className="text-base font-normal text-gray-400">{BRAND.version}</span></h1>
          <p className="text-sm text-gray-400">{BRAND.tagline} Films stay on this device.</p>
        </div>
        <div className="flex gap-2">
          <Link href="/about" className="btn-ghost">How it works</Link>
          {anyReport && <button className="btn-primary" onClick={() => window.print()}>Print / save PDF</button>}
        </div>
      </header>

      {/* 1. Case */}
      <section className="panel space-y-3">
        <h2 className="text-lg font-semibold">1 · Case</h2>
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="space-y-1 text-sm">
            <span className="text-gray-400">Procedure</span>
            <select value={setup.procedure} onChange={(e) => setSetup({ ...setup, procedure: e.target.value as Procedure })} className="w-full rounded-lg bg-black/40 px-3 py-2">
              <optgroup label="Hip">{PROCEDURES.filter((p) => p.joint === "hip").map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</optgroup>
              <optgroup label="Knee">{PROCEDURES.filter((p) => p.joint === "knee").map((p) => <option key={p.id} value={p.id}>{p.label}</option>)}</optgroup>
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-gray-400">Side</span>
            <select value={setup.side} onChange={(e) => setSetup({ ...setup, side: e.target.value as CaseSetup["side"] })} className="w-full rounded-lg bg-black/40 px-3 py-2">
              <option value="right">Right</option><option value="left">Left</option>
            </select>
          </label>
          <label className="space-y-1 text-sm">
            <span className="text-gray-400">On lateral films, the patient faces</span>
            <select value={setup.anteriorOnImage} onChange={(e) => setSetup({ ...setup, anteriorOnImage: e.target.value as "left" | "right" })} className="w-full rounded-lg bg-black/40 px-3 py-2">
              <option value="right">Image right</option><option value="left">Image left</option>
            </select>
          </label>
        </div>
        {joint === "knee" && setup.procedure !== "uka" && (
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={setup.patellaResurfaced} onChange={(e) => setSetup({ ...setup, patellaResurfaced: e.target.checked })} /> Patella resurfaced (adds the skyline view)</label>
        )}
        <div className="flex flex-wrap gap-3">
          {comps.map((c) => (
            <label key={c} className="flex items-center gap-2 rounded-lg bg-black/25 px-3 py-2 text-sm">
              {COMPONENT_LABEL[c]}
              <select value={setup.fixation[c] ?? "cemented"} onChange={(e) => setSetup({ ...setup, fixation: { ...setup.fixation, [c]: e.target.value as Fixation } })} className="rounded-md bg-black/40 px-2 py-1">
                <option value="cemented">Cemented</option><option value="uncemented">Uncemented</option>
              </select>
            </label>
          ))}
        </div>
        <p className="text-xs text-gray-500">
          Films needed: {joint === "hip" ? "AP pelvis or hip AP, and a lateral of the hip" : `AP and lateral of the knee${setup.patellaResurfaced && setup.procedure !== "uka" ? ", and a patella skyline" : ""}`} — a baseline (early post-operative) film and the current film of each. Upload the whole film, with its scale or calibration marker in view.
        </p>
      </section>

      {/* 2. Films */}
      <section className="panel space-y-3">
        <h2 className="text-lg font-semibold">2 · Films</h2>
        <div className="flex flex-wrap gap-2">
          {views.map((v) => {
            const n = (films[v]?.baseline ? 1 : 0) + (films[v]?.current ? 1 : 0);
            return (
              <button key={v} onClick={() => setView(v)} className={v === curView ? "btn-primary" : "btn-ghost"}>
                {VIEW_LABEL[v]} <span className="text-xs opacity-70">{n}/2</span>
              </button>
            );
          })}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          {(["baseline", "current"] as const).map((k) => {
            const f = films[curView]?.[k];
            return (
              <div key={k} className={`rounded-xl border p-3 ${which === k && f ? "border-brand" : "border-white/10"}`}>
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-medium">{k === "baseline" ? "Baseline film" : "Current film"}</span>
                  {f && <button className="text-xs text-gray-400 underline" onClick={() => setFilm(curView, k, undefined)}>remove</button>}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <label className="btn-ghost cursor-pointer">
                    {f ? "Replace" : "Add X-ray"}
                    <input type="file" accept="image/*" className="hidden" onChange={(e) => { onFile(e.target.files?.[0], k); e.target.value = ""; }} />
                  </label>
                  {f && <button className={which === k ? "btn-primary" : "btn-ghost"} onClick={() => setWhich(k)}>Mark this film</button>}
                  <input type="date" value={f?.date ?? ""} disabled={!f} onChange={(e) => f && setFilm(curView, k, { ...f, date: e.target.value })} className="rounded-lg bg-black/40 px-2 py-2 text-sm disabled:opacity-40" />
                </div>
                {f && <div className="mt-1 truncate text-xs text-gray-500">{f.fileName} · {f.img.width}×{f.img.height}</div>}
              </div>
            );
          })}
        </div>
        {busy && <p className="text-sm text-gray-400">Opening…</p>}
        {err && <p className="text-sm text-rose-300">{err}</p>}
        {film && (
          <FilmEditor key={`${curView}-${which}`} setup={setup} view={curView} comps={componentsInView(setup, curView)} film={film} onChange={(f) => setFilm(curView, which, f)} />
        )}
      </section>

      {/* 3. Report */}
      <section className="space-y-3">
        <h2 className="text-lg font-semibold">3 · Radiographic classification</h2>
        {results.map((r) => <ComponentReport key={r.kind as ComponentKind} r={r} />)}
      </section>

      <InfectionPanel value={lab} onChange={setLab} emphasised={emphasise} />

      <footer className="space-y-1 text-xs text-gray-500">
        <p>Decision support for the treating surgeon. Measurements are automated on plain radiographs and every zone must be confirmed on the films. Classification names follow the cited publications.</p>
        <p>Default thresholds: radiolucent line &gt; 2 mm; widening between films &gt; 1 mm; cup migration &gt; 5 mm or inclination change &gt; 5°; subsidence &gt; 5 mm.</p>
      </footer>
    </main>
  );
}
