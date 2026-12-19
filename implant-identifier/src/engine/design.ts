import { classesFor } from "./catalogue";
import { round1 } from "./profile";
import { extractFeatures, keelProfile, shortlist, stemWidths, type Shortlist } from "./recognise";
import type { ComponentKind, FilmAnalysis, Side } from "./types";

/**
 * Shape read-out of the segmented component, the DESIGN FAMILIES it is consistent with and a ranked
 * shortlist of catalogue designs (src/engine/catalogue.ts) whose radiographic features match.
 * Nothing here identifies the implant: the surgeon confirms the make and model from the operation note / sticker.
 */
export type DesignReadout = {
  measurements: { label: string; value: string }[];
  families: { name: string; why: string }[];
  /** catalogue designs consistent with the measured features; null when the component has no measurable features yet */
  shortlist: Shortlist | null;
};

export function describeDesign(a: FilmAnalysis, procedure: string, kind?: ComponentKind, side?: Side): DesignReadout | null {
  const base = designFamilies(a, procedure);
  if (!base) return null;
  const k: ComponentKind = kind ?? (a.geometry.kind === "femoral_stem" ? "femoral_stem" : a.geometry.kind === "acetabular_cup" ? "acetabular_cup" : "tibial");
  const { measured } = extractFeatures(a, side);
  const list = Object.keys(measured).length ? shortlist(measured, classesFor(k, procedure)) : null;
  return { ...base, shortlist: list };
}

function designFamilies(a: FilmAnalysis, procedure: string): Omit<DesignReadout, "shortlist"> | null {
  const g = a.geometry, m = a.mask, mm = a.mmPerPx;
  const len = (px: number) => (mm ? `${round1(px * mm)} mm` : `${Math.round(px)} px`);
  if (g.kind === "femoral_stem") {
    const { prox: wProx, mid: wMid, dist: wDist, length } = stemWidths(a)!;
    const lengthMm = mm ? length * mm : null;
    const taper = wDist ? wProx / wDist : 0;
    const slender = wMid ? length / wMid : 0;
    const families: DesignReadout["families"] = [];
    const isHemi = /hemi/i.test(procedure);
    if (m.holes >= 1 && isHemi) families.push({ name: "Fenestrated monoblock hemiarthroplasty stem (Austin Moore type)", why: `${m.holes} window(s) through the stem` });
    if (m.holes === 0 && isHemi) families.push({ name: "Solid monoblock or modular hemiarthroplasty stem (Thompson type or modular bipolar/unipolar)", why: "no fenestration seen" });
    if ((lengthMm !== null && lengthMm > 190) || slender > 14) families.push({ name: "Long revision stem (diaphyseal fixation, e.g. tapered fluted modular or extensively coated cylindrical)", why: lengthMm !== null ? `length ${round1(lengthMm)} mm` : `length/width ratio ${round1(slender)}` });
    else if (taper > 1.7) families.push({ name: "Proximally fixed tapered stem (tapered wedge or double/triple taper)", why: `proximal/distal width ratio ${round1(taper)}` });
    else if (taper > 0 && taper < 1.3) families.push({ name: "Near-cylindrical stem (extensively coated / diaphyseal-fit type)", why: `proximal/distal width ratio ${round1(taper)}` });
    return {
      measurements: [
        { label: "Stem length (shoulder to tip)", value: len(length) },
        { label: "Width proximal / mid / distal", value: `${len(wProx)} / ${len(wMid)} / ${len(wDist)}` },
        { label: "Taper (proximal ÷ distal width)", value: taper ? `${round1(taper)}` : "—" },
        { label: "Windows / holes in the metal", value: `${m.holes}` },
      ],
      families,
    };
  }
  if (g.kind === "acetabular_cup") {
    return {
      measurements: [{ label: "Cup outer diameter", value: len(g.radius * 2) }, { label: "Holes in the shell (screw holes)", value: `${m.holes}` }],
      families: m.holes > 0 ? [{ name: "Multi-hole or cluster-hole uncemented shell", why: `${m.holes} hole(s) seen` }] : [],
    };
  }
  if (g.kind === "tibial") {
    const { tray, depth: keel } = keelProfile(a)!;
    const ratio = tray ? keel / tray : 0;
    const families: DesignReadout["families"] = [];
    if (/uni/i.test(procedure)) families.push({ name: "Unicondylar tibial component", why: "procedure set to unicondylar" });
    else if (ratio > 0.9) families.push({ name: "Tibial tray with long stem extension (revision / constrained type)", why: `keel depth is ${round1(ratio)}× tray width` });
    else if (ratio > 0.25) families.push({ name: "Tibial tray with central keel / stem", why: `keel depth is ${round1(ratio)}× tray width` });
    else families.push({ name: "Tibial tray with short keel or pegs (or all-polyethylene)", why: `keel depth is ${round1(ratio)}× tray width` });
    return {
      measurements: [
        { label: "Tray width", value: len(tray) },
        { label: "Keel / stem depth below tray", value: len(keel) },
        { label: "Holes in the metal", value: `${m.holes}` },
      ],
      families,
    };
  }
  return null;
}
