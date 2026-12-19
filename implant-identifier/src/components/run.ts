import {
  analyzeFilm, classify, comparePair, describeDesign, measureMigration, needsAnchor,
  type ComponentKind, type DesignReadout, type Img, type FilmAnalysis, type Migration, type PairResult, type Report, type View,
} from "@/engine";
import { PROCEDURES, calibrationOf, componentsFor, componentsInView, landmarkSpec, type CaseSetup, type FilmKey, type FilmState } from "./case-model";

export type Films = Partial<Record<View, Partial<Record<FilmKey, FilmState>>>>;

export function filmSetup(s: CaseSetup, view: View) {
  return { view, side: s.side, anteriorOnImage: s.anteriorOnImage };
}

/** Analyse one film for one component, or explain what is still missing. */
export function analyzeOne(s: CaseSetup, view: View, kind: ComponentKind, f: FilmState | undefined): { a?: FilmAnalysis; missing?: string; error?: string } {
  if (!f) return { missing: "film not added" };
  const m = f.marks[kind];
  if (!m?.seed) return { missing: "implant not tapped" };
  const setup = filmSetup(s, view);
  if (needsAnchor(kind, setup) && !m.anchor) return { missing: "bone point not tapped" };
  try {
    const input = {
      img: f.img, seed: m.seed, setup, calibration: calibrationOf(f), anchor: m.anchor, roi: m.roi, threshold: m.threshold,
      rim: kind === "acetabular_cup" && m.rim?.length === 3 ? (m.rim as [typeof m.seed, typeof m.seed, typeof m.seed]) : undefined,
    };
    const unicondylar = s.procedure === "uka";
    let a = analyzeFilm(kind, input, { unicondylar });
    // A known implant size calibrates a film that has no scale.
    if (!a.mmPerPx && f.knownSizeMm && f.knownSizeMm > 0) {
      const g = a.geometry;
      const px = g.kind === "acetabular_cup" ? g.radius * 2 : g.kind === "tibial" ? g.trayX1 - g.trayX0 : 0;
      if (px > 0) a = analyzeFilm(kind, input, { unicondylar, mmPerPx: f.knownSizeMm / px });
    }
    return { a };
  } catch (e) {
    return { error: (e as Error).message };
  }
}

export type ComponentResult = {
  kind: ComponentKind;
  pairs: (PairResult & { viewKey: View; base: FilmAnalysis; cur: FilmAnalysis; baseImg: Img; curImg: Img })[];
  migration: Migration | null;
  report: Report | null;
  design: DesignReadout | null;
  pending: string[];
};

export function runCase(s: CaseSetup, films: Films): ComponentResult[] {
  return componentsFor(s).map((kind) => {
    const pairs: ComponentResult["pairs"] = [];
    const pending: string[] = [];
    let migration: Migration | null = null;
    let design: DesignReadout | null = null;
    for (const view of Object.keys(films) as View[]) {
      if (!componentsInView(s, view).includes(kind)) continue;
      const fb = films[view]?.baseline, fc = films[view]?.current;
      const rb = analyzeOne(s, view, kind, fb), rc = analyzeOne(s, view, kind, fc);
      if (!rb.a || !rc.a) {
        const why = [rb.missing || rb.error ? `baseline: ${rb.missing ?? rb.error}` : "", rc.missing || rc.error ? `current: ${rc.missing ?? rc.error}` : ""].filter(Boolean).join("; ");
        if (fb || fc) pending.push(`${view.toUpperCase()} — ${why}`);
        continue;
      }
      const label = view === "ap" ? "AP" : view === "lateral" ? "Lateral" : "Skyline";
      pairs.push({ ...comparePair(label, rb.a, rc.a), viewKey: view, base: rb.a, cur: rc.a, baseImg: fb!.img, curImg: fc!.img });
      if (view === "ap") {
        const spec = landmarkSpec(kind);
        const lb = fb!.marks[kind]?.landmarks ?? [], lc = fc!.marks[kind]?.landmarks ?? [];
        if (spec && lb.length >= spec.count && lc.length >= spec.count) migration = measureMigration(kind, rb.a, rc.a, lb, lc);
        design = describeDesign(rc.a, PROCEDURES.find((p) => p.id === s.procedure)!.label, kind, s.side);
      }
    }
    const fixation = s.fixation[kind] ?? "cemented";
    const report = pairs.length ? classify(kind, fixation, pairs, migration) : null;
    return { kind, pairs, migration, report, design, pending };
  });
}
