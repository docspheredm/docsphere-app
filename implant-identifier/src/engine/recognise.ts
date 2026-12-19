import { CATALOGUE, SOURCES, type CatalogueEntry, type ComponentClass, type FeatureValues, type MeasurableKey, type SourceId } from "./catalogue";
import { castEdge, round1 } from "./profile";
import type { FilmAnalysis, Point, Side } from "./types";

/**
 * Reads the catalogue's measurable features from one segmented AP film and ranks the catalogue
 * designs the outline is consistent with. Everything runs on-device on the existing mask and geometry.
 */

export type Measured = Partial<FeatureValues>;
/** Raw numbers behind each category, for the report. */
export type MeasuredDetail = { measured: Measured; numbers: Partial<Record<MeasurableKey, string>> };

const add = (a: Point, b: Point, k: number): Point => ({ x: a.x + b.x * k, y: a.y + b.y * k });

export const STEM_TAPER = { strong: 1.7, moderate: 1.3 };
export const STEM_LENGTH_MM = { short: 110, long: 190 };
/** without a scale: shoulder-to-tip length ÷ mid width */
export const STEM_SLENDER = { short: 7, long: 14 };
export const KEEL_DEPTH = { pegs: 0.25, longStem: 0.9 };
export const KEEL_TAPER = 0.6;
export const KEEL_MEDIAL = 0.04;

export function stemWidths(a: FilmAnalysis) {
  const g = a.geometry, m = a.mask;
  if (g.kind !== "femoral_stem") return null;
  const perp = { x: -g.axisDir.y, y: g.axisDir.x };
  const widthAt = (t: number) => {
    const o = add(g.axisOrigin, g.axisDir, g.tStart + t * (g.tEnd - g.tStart));
    const p = castEdge(m, o, perp, g.halfWidth * 4), q = castEdge(m, o, { x: -perp.x, y: -perp.y }, g.halfWidth * 4);
    return p && q ? Math.hypot(p.x - q.x, p.y - q.y) : 0;
  };
  return { prox: widthAt(0.15), mid: widthAt(0.5), dist: widthAt(0.85), length: g.tEnd - g.tStart };
}

/** Keel below a tibial tray: depth, its width just under the tray and near its tip, and its centre. */
export function keelProfile(a: FilmAnalysis) {
  const g = a.geometry, m = a.mask;
  if (g.kind !== "tibial") return null;
  const rows: { x0: number; x1: number; sum: number; n: number }[] = [];
  for (let y = g.trayBottom + 1; y <= m.bbox.y1; y++) {
    let x0 = -1, x1 = -1, sum = 0, n = 0;
    for (let x = g.trayX0; x <= g.trayX1; x++) if (m.data[y * m.width + x] === 1) { if (x0 < 0) x0 = x; x1 = x; sum += x; n++; }
    if (!n) break;
    rows.push({ x0, x1, sum, n });
  }
  const depth = rows.length;
  const tray = g.trayX1 - g.trayX0;
  if (!depth) return { tray, depth: 0, topWidth: 0, tipWidth: 0, centreX: (g.trayX0 + g.trayX1) / 2 };
  // skip the fillet right under the tray; measure at 15 % and 80 % of the keel depth
  const at = (q: number) => rows[Math.min(depth - 1, Math.floor(q * depth))].n;
  const n = rows.reduce((s, r) => s + r.n, 0);
  return { tray, depth, topWidth: at(0.15), tipWidth: at(0.8), centreX: rows.reduce((s, r) => s + r.sum, 0) / n };
}

export function extractFeatures(a: FilmAnalysis, side?: Side): MeasuredDetail {
  const g = a.geometry, m = a.mask, mm = a.mmPerPx;
  const measured: Measured = {};
  const numbers: MeasuredDetail["numbers"] = {};
  if (g.kind === "femoral_stem") {
    const w = stemWidths(a)!;
    if (w.prox && w.dist) {
      const taper = w.prox / w.dist;
      measured.stemTaper = taper > STEM_TAPER.strong ? "strong" : taper >= STEM_TAPER.moderate ? "moderate" : "parallel";
      numbers.stemTaper = `proximal/distal width ${round1(taper)}`;
    }
    if (mm) {
      const L = w.length * mm;
      measured.stemLength = L < STEM_LENGTH_MM.short ? "short" : L > STEM_LENGTH_MM.long ? "long" : "standard";
      numbers.stemLength = `${round1(L)} mm`;
    } else if (w.mid) {
      const r = w.length / w.mid;
      measured.stemLength = r < STEM_SLENDER.short ? "short" : r > STEM_SLENDER.long ? "long" : "standard";
      numbers.stemLength = `length/width ${round1(r)} (no scale)`;
    }
    measured.fenestrations = m.holes > 0 ? "present" : "none";
    numbers.fenestrations = `${m.holes} window(s)`;
  } else if (g.kind === "acetabular_cup") {
    measured.shellHoles = m.holes === 0 ? "0" : m.holes <= 3 ? "1-3" : "4+";
    numbers.shellHoles = `${m.holes} hole(s)`;
  } else if (g.kind === "tibial") {
    const k = keelProfile(a)!;
    if (k.tray > 0) {
      const ratio = k.depth / k.tray;
      measured.keelDepth = ratio < KEEL_DEPTH.pegs ? "pegs" : ratio > KEEL_DEPTH.longStem ? "long_stem" : "keel";
      numbers.keelDepth = `keel depth ${round1(ratio)}× tray width`;
      if (measured.keelDepth !== "pegs" && k.topWidth > 0) {
        const t = k.tipWidth / k.topWidth;
        measured.keelShape = t < KEEL_TAPER ? "tapered" : "parallel";
        numbers.keelShape = `tip/top keel width ${round1(t)}`;
        if (side) {
          // standard AP display: medial is image-right for a right knee, image-left for a left knee
          const medial = side === "right" ? 1 : -1;
          const off = ((k.centreX - (g.trayX0 + g.trayX1) / 2) * medial) / k.tray;
          measured.keelPosition = off > KEEL_MEDIAL ? "medialized" : "central";
          numbers.keelPosition = `keel ${Math.round(off * 100)} % of tray width ${off >= 0 ? "medial" : "lateral"} of centre`;
        }
      }
    }
  }
  return { measured, numbers };
}

export type ShortlistItem = {
  id: string;
  name: string;
  manufacturer: string;
  /** share of the compared features that match (0–1) */
  score: number;
  matched: string[];
  mismatched: string[];
  /** true when any compared feature, or the fact behind it, is not yet backed by a primary source */
  needsVerification: boolean;
  sources: string[];
};

export type Shortlist = {
  items: ShortlistItem[];
  /** features read from the film */
  basis: string[];
  /** catalogue designs that also fit as well as the last one listed */
  tiedBeyond: number;
  catalogueSize: number;
  caveat: string;
};

export const SHORTLIST_CAVEAT =
  "Design consistent with the measured outline only — not an identification. The catalogue holds a limited set of designs and the implant may be none of them. Confirm the make and model from the operation note or implant sticker.";

const LABEL: Record<MeasurableKey, string> = {
  stemTaper: "taper", stemLength: "length", fenestrations: "windows", shellHoles: "shell holes",
  keelDepth: "keel depth", keelShape: "keel shape", keelPosition: "keel position",
};
const RANK: Record<string, number> = { primary: 0, secondary: 1, unverified: 2 };

export function scoreEntry(e: CatalogueEntry, measured: Measured): ShortlistItem | null {
  const matched: string[] = [], mismatched: string[] = [];
  let needsVerification = false;
  const src = new Set<SourceId>();
  for (const feat of e.features) {
    const v = measured[feat.key as MeasurableKey];
    if (!feat.expect || v === undefined) continue;
    const text = `${LABEL[feat.key as MeasurableKey]} ${v.replace("_", " ")}`;
    (feat.expect.includes(v) ? matched : mismatched).push(text);
    if (feat.verification !== "primary") needsVerification = true;
    feat.sources.forEach((s) => src.add(s));
  }
  const n = matched.length + mismatched.length;
  if (!n) return null;
  return {
    id: e.id, name: e.name, manufacturer: e.manufacturer,
    score: matched.length / n, matched, mismatched, needsVerification,
    sources: [...src].map((s) => SOURCES[s].ref),
  };
}

/**
 * Ranked catalogue designs consistent with the measured features (top `limit`; any mismatch excludes a design).
 * Order: the procedure's own class first (e.g. monoblock stems on a hemiarthroplasty), then more matched
 * features, then better-sourced facts.
 */
export function shortlist(measured: Measured, classes: ComponentClass[], limit = 3): Shortlist {
  const pool = CATALOGUE.filter((e) => classes.includes(e.component));
  const scored = pool
    .map((e) => ({ e, s: scoreEntry(e, measured) }))
    .filter((x): x is { e: CatalogueEntry; s: ShortlistItem } => x.s !== null && x.s.mismatched.length === 0)
    .sort((a, b) =>
      classes.indexOf(a.e.component) - classes.indexOf(b.e.component) ||
      b.s.matched.length - a.s.matched.length ||
      bestVerification(a.e) - bestVerification(b.e) ||
      a.e.name.localeCompare(b.e.name));
  const items = scored.slice(0, limit).map((x) => x.s);
  const last = items[items.length - 1];
  const tiedBeyond = last ? scored.slice(limit).filter((x) => x.s.matched.length === last.matched.length).length : 0;
  return {
    items,
    basis: (Object.keys(measured) as MeasurableKey[]).map((k) => `${LABEL[k]}: ${String(measured[k]).replace("_", " ")}`),
    tiedBeyond,
    catalogueSize: pool.length,
    caveat: SHORTLIST_CAVEAT,
  };
}

/** Lower is better: how well the entry's compared facts are sourced, on average. */
function bestVerification(e: CatalogueEntry) {
  const fs = e.features.filter((x) => x.expect);
  return fs.length ? fs.reduce((s, x) => s + RANK[x.verification], 0) / fs.length : 3;
}
