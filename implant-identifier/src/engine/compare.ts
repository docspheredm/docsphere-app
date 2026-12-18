import { round1 } from "./profile";
import type { ComponentKind, FilmAnalysis, Fixation, Point } from "./types";

/** Thresholds agreed with the clinical lead (Doc, 2026-12-18). All are "more than". */
export const DEFAULT_THRESHOLDS = {
  /** a radiolucent line wider than this is significant */
  significantMm: 2,
  /** widening between the two films by more than this is progressive */
  progressionMm: 1,
  /** cup migration (mm) and change of cup inclination (degrees) */
  cupMigrationMm: 5,
  cupAngleDeg: 5,
  /** stem / tibial component subsidence */
  subsidenceMm: 5,
};
export type Thresholds = typeof DEFAULT_THRESHOLDS;

export type ZoneComparison = {
  zone: string;
  view: string;
  baselineLucent: boolean;
  currentLucent: boolean;
  baselineMm: number | null;
  currentMm: number | null;
  changeMm: number | null;
  /** width in implant-relative units (current / baseline), used when no film has a scale */
  ratio: number | null;
  significant: boolean;
  progressive: boolean;
  /** too few usable rays on either film (e.g. the zone is off the film or over soft tissue) */
  assessable: boolean;
};

export type Migration =
  | { kind: "subsidence"; baselineMm: number | null; currentMm: number | null; changeMm: number | null; changeRel: number }
  | { kind: "cup"; migrationMm: number | null; migrationRel: number; inclinationBase: number; inclinationCur: number; inclinationChange: number };

export type PairResult = {
  view: string;
  zones: ZoneComparison[];
  mmPerPx: { baseline: number | null; current: number | null };
  calibrated: boolean;
};

/**
 * The implant is rigid, so its size on the two films gives their relative scale:
 * when only one film has a scale, the other inherits it through the implant.
 */
export function reconcileScale(a: FilmAnalysis, b: FilmAnalysis) {
  let ma = a.mmPerPx, mb = b.mmPerPx;
  const sa = a.geometry.sizePx, sb = b.geometry.sizePx;
  if (ma && !mb && sb) mb = (ma * sa) / sb;
  if (mb && !ma && sa) ma = (mb * sb) / sa;
  return { baseline: ma, current: mb, rel: sa && sb ? sa / sb : 1 };
}

export function comparePair(view: string, base: FilmAnalysis, cur: FilmAnalysis, t: Thresholds = DEFAULT_THRESHOLDS): PairResult {
  const sc = reconcileScale(base, cur);
  const calibrated = Boolean(sc.baseline && sc.current);
  const names = Array.from(new Set([...base.zones.map((z) => z.zone), ...cur.zones.map((z) => z.zone)]));
  const zones = names.map((zone): ZoneComparison => {
    const zb = base.zones.find((z) => z.zone === zone);
    const zc = cur.zones.find((z) => z.zone === zone);
    const assessable = Boolean(zb && zc && zb.validRays >= 2 && zc.validRays >= 2);
    const bMm = calibrated && zb ? round1(zb.widthPx * sc.baseline!) : null;
    const cMm = calibrated && zc ? round1(zc.widthPx * sc.current!) : null;
    const bLucent = Boolean(zb?.lucent), cLucent = Boolean(zc?.lucent);
    // current width expressed in baseline-film pixels, so the two are comparable without a scale
    const curInBase = zc ? zc.widthPx * sc.rel : 0;
    const ratio = zb && zb.widthPx > 0 ? round1(curInBase / zb.widthPx) : null;
    const changeMm = bMm !== null && cMm !== null ? round1(cMm - bMm) : null;
    const significant = assessable && cLucent && (cMm !== null ? cMm > t.significantMm : true);
    const progressive = assessable && cLucent && (changeMm !== null
      ? changeMm > t.progressionMm
      : !bLucent || (ratio !== null && ratio >= 1.5));
    return { zone, view, baselineLucent: bLucent, currentLucent: cLucent, baselineMm: bMm, currentMm: cMm, changeMm, ratio, significant, progressive, assessable };
  });
  return { view, zones, mmPerPx: { baseline: sc.baseline, current: sc.current }, calibrated };
}

const sub = (a: Point, b: Point) => ({ x: a.x - b.x, y: a.y - b.y });
const dot = (a: Point, b: Point) => a.x * b.x + a.y * b.y;

/**
 * Migration against bony landmarks tapped on both films (AP view).
 * - stem: one landmark (tip of the greater trochanter, or the lesser trochanter); distance from it
 *   to the stem shoulder along the stem axis. An increase is subsidence.
 * - cup: both teardrops (this side first); cup centre position and inclination against the inter-teardrop line.
 * - tibial: one landmark (e.g. tip of the fibular head); vertical distance to the tray. An increase is subsidence.
 */
export function measureMigration(kind: ComponentKind, base: FilmAnalysis, cur: FilmAnalysis, lb: Point[], lc: Point[]): Migration | null {
  const sc = reconcileScale(base, cur);
  const mm = (px: number, m: number | null) => (m ? round1(px * m) : null);
  const gb = base.geometry, gc = cur.geometry;
  if (kind === "acetabular_cup" && gb.kind === "acetabular_cup" && gc.kind === "acetabular_cup") {
    if (lb.length < 2 || lc.length < 2) return null;
    const frame = (g: typeof gb, l: Point[]) => {
      const e = norm(sub(l[1], l[0]));
      const v = sub(g.center, l[0]);
      const rim = { x: -g.dome.y, y: g.dome.x };
      const incl = (Math.acos(Math.min(1, Math.abs(dot(rim, e)))) * 180) / Math.PI;
      return { h: dot(v, e), v: v.x * -e.y + v.y * e.x, incl };
    };
    const fb = frame(gb, lb), fc = frame(gc, lc);
    // express current-film pixels in baseline-film pixels
    const dh = fc.h * sc.rel - fb.h, dv = fc.v * sc.rel - fb.v;
    const d = Math.hypot(dh, dv);
    return {
      kind: "cup",
      migrationMm: sc.baseline ? round1(d * sc.baseline) : null,
      migrationRel: round1((d / gb.radius) * 100),
      inclinationBase: round1(fb.incl),
      inclinationCur: round1(fc.incl),
      inclinationChange: round1(fc.incl - fb.incl),
    };
  }
  if (lb.length < 1 || lc.length < 1) return null;
  let pb: number, pc: number;
  if (gb.kind === "femoral_stem" && gc.kind === "femoral_stem") {
    pb = dot(sub(gb.shoulder, lb[0]), gb.axisDir);
    pc = dot(sub(gc.shoulder, lc[0]), gc.axisDir);
  } else if (gb.kind === "tibial" && gc.kind === "tibial") {
    pb = gb.trayBottom - lb[0].y;
    pc = gc.trayBottom - lc[0].y;
  } else return null;
  const bMm = mm(Math.abs(pb), sc.baseline), cMm = mm(Math.abs(pc), sc.current);
  const changePx = pc * sc.rel - pb;
  return { kind: "subsidence", baselineMm: bMm, currentMm: cMm, changeMm: sc.baseline ? round1(changePx * sc.baseline) : null, changeRel: round1((changePx / gb.sizePx) * 100) };
}

function norm(p: Point) { const l = Math.hypot(p.x, p.y) || 1; return { x: p.x / l, y: p.y / l }; }

// ─────────────────────────────── Classification ───────────────────────────────

export type Classification = {
  system: string;
  reference: string;
  category: string;
  /** 0 = the lowest category of that system, 1 = intermediate, 2 = highest */
  level: 0 | 1 | 2;
  detail: string[];
};

export type Report = {
  classifications: Classification[];
  /** zones (all views) falling into a radiolucent category, for the summary line */
  zoneFindings: string[];
  maxLevel: 0 | 1 | 2;
  calibrated: boolean;
  limitations: string[];
  recommendInfectionWorkup: boolean;
};

const zoneNum = (z: { zone: string }) => Number(z.zone.match(/(\d+)$/)?.[1] ?? NaN);

export function classify(kind: ComponentKind, fixation: Fixation, pairs: PairResult[], mig: Migration | null, t: Thresholds = DEFAULT_THRESHOLDS): Report {
  const zones = pairs.flatMap((p) => p.zones);
  const usable = zones.filter((z) => z.assessable);
  const lucent = usable.filter((z) => z.currentLucent);
  const prog = usable.filter((z) => z.progressive);
  const calibrated = pairs.length > 0 && pairs.every((p) => p.calibrated);
  const fmt = (z: ZoneComparison) => `${z.zone}${z.currentMm !== null ? ` ${z.currentMm} mm` : ""}${z.progressive ? " (progressive)" : ""}`;
  const zoneFindings = lucent.map(fmt);
  const out: Classification[] = [];
  const limitations: string[] = [];
  if (!calibrated) limitations.push("No scale on at least one film pair: widths and migration are not given in millimetres; line presence and progression are judged against the implant's own size.");

  const subsided = mig?.kind === "subsidence" && (mig.changeMm !== null ? mig.changeMm > t.subsidenceMm : mig.changeRel > 4);
  const migLine = mig?.kind === "subsidence"
    ? `Subsidence between films: ${mig.changeMm !== null ? `${mig.changeMm} mm` : `${mig.changeRel}% of component length (no scale)`} (threshold > ${t.subsidenceMm} mm).`
    : mig?.kind === "cup"
      ? `Cup migration: ${mig.migrationMm !== null ? `${mig.migrationMm} mm` : `${mig.migrationRel}% of cup radius (no scale)`}; inclination ${mig.inclinationBase}° → ${mig.inclinationCur}° (change ${mig.inclinationChange}°). Thresholds > ${t.cupMigrationMm} mm or > ${t.cupAngleDeg}°.`
      : "Migration not measured (bony landmarks not marked on both films).";

  if (kind === "femoral_stem") {
    const ap = usable.filter((z) => zoneNum(z) >= 1 && zoneNum(z) <= 14);
    const n = ap.length, nl = ap.filter((z) => z.currentLucent).length;
    if (fixation === "cemented") {
      const frac = n ? nl / n : 0;
      const category = subsided ? "Definite" : n && frac === 1 ? "Probable" : frac >= 0.5 ? "Possible" : "Below the Harris \"Possible\" category";
      out.push({
        system: "Harris et al. — cemented femoral component",
        reference: "Harris WH, McCarthy JC, O'Neill DA. J Bone Joint Surg Am 1982;64:1063-7",
        category,
        level: category === "Definite" || category === "Probable" ? 2 : category === "Possible" ? 1 : 0,
        detail: [`Radiolucent line in ${nl} of ${n} assessable Gruen zones (Possible: 50–99%; Probable: 100%; Definite: component migration).`, migLine],
      });
    } else {
      const category = subsided || prog.length > 0 ? "Unstable fixation" : nl > 0 ? "Stable fibrous fixation" : "Bone ingrowth";
      out.push({
        system: "Engh et al. — cementless femoral fixation",
        reference: "Engh CA, Massin P, Suthers KE. Clin Orthop Relat Res 1990;(257):107-28",
        category,
        level: category === "Unstable fixation" ? 2 : category === "Stable fibrous fixation" ? 1 : 0,
        detail: [`Radiolucent lines in ${nl} of ${n} assessable Gruen zones; progressive in ${prog.length}.`, migLine, "Spot welds, pedestal formation and bead shedding are not assessed automatically — please check them on the film."],
      });
    }
    out.push(gruenSummary(usable));
  } else if (kind === "acetabular_cup") {
    const dc = ["DeLee–Charnley I", "DeLee–Charnley II", "DeLee–Charnley III"];
    const lz = dc.filter((z) => usable.find((u) => u.zone === z && u.currentLucent));
    const migrated = mig?.kind === "cup" && ((mig.migrationMm !== null ? mig.migrationMm > t.cupMigrationMm : mig.migrationRel > 20) || Math.abs(mig.inclinationChange) > t.cupAngleDeg);
    if (fixation === "cemented") {
      const type = migrated ? 4 : lz.length;
      out.push({
        system: "Hodgkinson et al. — cemented acetabular component",
        reference: "Hodgkinson JP, Shelley P, Wroblewski BM. Clin Orthop Relat Res 1988;(228):105-9",
        category: `Type ${type}`,
        level: type >= 3 ? 2 : type >= 1 ? 1 : 0,
        detail: [
          `Demarcation in ${lz.length ? lz.map((z) => z.replace("DeLee–Charnley ", "zone ")).join(", ") : "no zone"} (Type 0 none; 1 one zone; 2 two zones; 3 all three zones; 4 migration).`,
          migLine,
        ],
      });
    } else {
      const category = migrated || prog.length > 0 || lz.length === 3 ? "Unstable fixation" : lz.length ? "Non-progressive radiolucent lines" : "Bone ingrowth";
      out.push({
        system: "Cementless cup — DeLee–Charnley zones with migration",
        reference: "DeLee JG, Charnley J. Clin Orthop Relat Res 1976;(121):20-32",
        category,
        level: category === "Unstable fixation" ? 2 : category === "Bone ingrowth" ? 0 : 1,
        detail: [`Radiolucent lines in ${lz.length ? lz.join(", ") : "no zone"}; progressive in ${prog.length}.`, migLine, "Moore's signs of ingrowth (buttress, stress shielding, radial trabeculae) are not assessed automatically."],
      });
    }
  } else {
    // Knee: Knee Society summed radiolucency, per component
    const sum = lucent.reduce((s, z) => s + (z.currentMm ?? 0), 0);
    let category: string, level: 0 | 1 | 2;
    if (calibrated) {
      if (sum >= 10) { category = "Score ≥ 10 mm — possible or impending failure range"; level = 2; }
      else if (sum >= 5) { category = "Score 5–9 mm — close follow-up for progression"; level = 1; }
      else { category = "Score ≤ 4 mm — not significant if non-progressive"; level = 0; }
    } else {
      category = `${lucent.length} zone(s) with radiolucent lines (score needs a scale)`;
      level = lucent.length >= 3 ? 2 : lucent.length ? 1 : 0;
    }
    if ((prog.length > 0 || subsided) && level < 2) level = (level + 1) as 1 | 2;
    out.push({
      system: "Knee Society Roentgenographic Evaluation — summed radiolucency",
      reference: "Ewald FC. Clin Orthop Relat Res 1989;(248):9-12",
      category,
      level,
      detail: [
        calibrated ? `Sum of radiolucent-line widths across zones: ${round1(sum)} mm.` : "Add a scale to obtain the score in millimetres.",
        `Progressive zones: ${prog.length ? prog.map((z) => z.zone).join(", ") : "none"}.`,
        migLine,
      ],
    });
    out.push({
      system: "Modern Knee Society Radiographic Evaluation System — zonal documentation",
      reference: "Meneghini RM et al. J Arthroplasty 2015;30:2311-4",
      category: lucent.length ? `${lucent.length} zone(s) documented with radiolucency` : "No zonal radiolucency documented",
      level: 0,
      detail: usable.map((z) => `${z.zone}: ${z.currentLucent ? (z.currentMm !== null ? `${z.currentMm} mm` : "present") : "none"}${z.progressive ? " — progressive" : ""}`),
    });
    limitations.push("Zone names follow the film orientation; please confirm them against the Knee Society zone diagram.");
  }
  if (usable.length < zones.length) limitations.push(`${zones.length - usable.length} zone(s) could not be assessed (off the film, over soft tissue, or the implant edge was not found).`);
  limitations.push("Automated measurement on plain radiographs; the treating surgeon must confirm every zone on the films.");
  const maxLevel = Math.max(0, ...out.map((c) => c.level)) as 0 | 1 | 2;
  return { classifications: out, zoneFindings, maxLevel, calibrated, limitations, recommendInfectionWorkup: maxLevel >= 1 || prog.length > 0 };
}

function gruenSummary(usable: ZoneComparison[]): Classification {
  const g = usable.filter((z) => z.zone.startsWith("Gruen"));
  return {
    system: "Gruen zones — zonal documentation",
    reference: "Gruen TA, McNeice GM, Amstutz HC. Clin Orthop Relat Res 1979;(141):17-27",
    category: `${g.filter((z) => z.currentLucent).length} of ${g.length} zones with radiolucency`,
    level: 0,
    detail: g.map((z) => `${z.zone}: ${z.currentLucent ? (z.currentMm !== null ? `${z.currentMm} mm` : "present") : "none"}${z.progressive ? " — progressive" : ""}`),
  };
}
