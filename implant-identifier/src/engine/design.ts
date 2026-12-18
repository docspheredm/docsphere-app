import { castEdge, round1 } from "./profile";
import type { FilmAnalysis, Point } from "./types";

/**
 * Shape read-out of the segmented component and a shortlist of DESIGN FAMILIES it is consistent with.
 * This does not name a manufacturer: brand-level recognition needs a labelled reference library of
 * radiographs (planned). The surgeon confirms the actual implant from the operation note / sticker.
 */
export type DesignReadout = {
  measurements: { label: string; value: string }[];
  families: { name: string; why: string }[];
};

const add = (a: Point, b: Point, k: number): Point => ({ x: a.x + b.x * k, y: a.y + b.y * k });

export function describeDesign(a: FilmAnalysis, procedure: string): DesignReadout | null {
  const g = a.geometry, m = a.mask, mm = a.mmPerPx;
  const len = (px: number) => (mm ? `${round1(px * mm)} mm` : `${Math.round(px)} px`);
  if (g.kind === "femoral_stem") {
    const perp = { x: -g.axisDir.y, y: g.axisDir.x };
    const widthAt = (f: number) => {
      const o = add(g.axisOrigin, g.axisDir, g.tStart + f * (g.tEnd - g.tStart));
      const p = castEdge(m, o, perp, g.halfWidth * 4), q = castEdge(m, o, { x: -perp.x, y: -perp.y }, g.halfWidth * 4);
      return p && q ? Math.hypot(p.x - q.x, p.y - q.y) : 0;
    };
    const wProx = widthAt(0.15), wMid = widthAt(0.5), wDist = widthAt(0.85);
    const length = g.tEnd - g.tStart;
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
    let keelBottom = g.trayBottom;
    for (let y = g.trayBottom + 1; y <= m.bbox.y1; y++) {
      let any = false;
      for (let x = g.trayX0; x <= g.trayX1 && !any; x++) any = m.data[y * m.width + x] === 1;
      if (any) keelBottom = y; else break;
    }
    const tray = g.trayX1 - g.trayX0, keel = keelBottom - g.trayBottom;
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
