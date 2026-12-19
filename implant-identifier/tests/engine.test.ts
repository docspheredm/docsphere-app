import { describe, expect, it } from "vitest";
import { analyzeFilm, classify, comparePair, measureMigration, scoreInfection, type Calibration, type FilmSetup, type Img } from "@/engine";

/** Synthetic radiograph: f(x, y) gives the gray level; a little deterministic noise is added. */
function film(w: number, h: number, f: (x: number, y: number) => number): Img {
  const data = new Uint8ClampedArray(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const v = f(x, y) + (((x * 7 + y * 13) % 7) - 3);
    const i = (y * w + x) * 4;
    data[i] = data[i + 1] = data[i + 2] = v;
    data[i + 3] = 255;
  }
  return { width: w, height: h, data };
}

const SOFT = 60, BONE = 140, METAL = 240, GAP = 70;
// 100 px scale bar = 25 mm → 0.25 mm/px
const cal: Calibration = { mode: "scale", a: { x: 10, y: 10 }, b: { x: 110, y: 10 }, lengthMm: 25, magnification: 1 };
const AP_RIGHT: FilmSetup = { view: "ap", side: "right" };

/** Right hip AP: femur 220–380, tapered stem centred at x=300 from y=150 (+shift) to 650 (+shift). */
function hip(lateralGapPx: number, shift = 0) {
  return film(600, 900, (x, y) => {
    const y0 = 150 + shift, y1 = 650 + shift;
    const half = 30 - (12 * (y - y0)) / (y1 - y0);
    const inStem = y >= y0 && y <= y1 && Math.abs(x - 300) <= half;
    if (inStem) return METAL;
    if (x < 220 || x > 380) return SOFT;
    // lucent band on the lateral (image-left) side of the proximal third
    if (lateralGapPx && y >= y0 + 20 && y <= y0 + 160 && x < 300 - half && x >= 300 - half - lateralGapPx) return GAP;
    return BONE;
  });
}

describe("femoral stem (Gruen zones)", () => {
  it("measures a lucent line in Gruen 1 and finds it progressive", () => {
    const base = analyzeFilm("femoral_stem", { img: hip(4), seed: { x: 300, y: 400 }, setup: AP_RIGHT, calibration: cal });
    const cur = analyzeFilm("femoral_stem", { img: hip(12), seed: { x: 300, y: 400 }, setup: AP_RIGHT, calibration: cal });
    expect(base.mmPerPx).toBeCloseTo(0.25);
    expect(cur.zones.map((z) => z.zone)).toEqual(["Gruen 1", "Gruen 2", "Gruen 3", "Gruen 4", "Gruen 5", "Gruen 6", "Gruen 7"]);
    const g1 = cur.zones.find((z) => z.zone === "Gruen 1")!;
    expect(g1.lucent).toBe(true);
    expect(g1.widthMm!).toBeGreaterThan(2.5);
    expect(g1.widthMm!).toBeLessThan(3.6);
    for (const z of cur.zones.filter((z) => z.zone !== "Gruen 1")) expect(z.lucent, z.zone).toBe(false);

    const pair = comparePair("AP", base, cur);
    const z1 = pair.zones.find((z) => z.zone === "Gruen 1")!;
    expect(z1.significant).toBe(true);
    expect(z1.progressive).toBe(true);
    expect(z1.changeMm!).toBeGreaterThan(1);

    const unc = classify("femoral_stem", "uncemented", [pair], null);
    expect(unc.classifications[0].category).toBe("Unstable fixation");
    expect(unc.recommendInfectionWorkup).toBe(true);
    const cem = classify("femoral_stem", "cemented", [pair], null);
    expect(cem.classifications[0].category).toBe('Below the Harris "Possible" category');
  });

  it("measures subsidence against a landmark", () => {
    const base = analyzeFilm("femoral_stem", { img: hip(0), seed: { x: 300, y: 400 }, setup: AP_RIGHT, calibration: cal });
    const cur = analyzeFilm("femoral_stem", { img: hip(0, 28), seed: { x: 300, y: 420 }, setup: AP_RIGHT, calibration: cal });
    const m = measureMigration("femoral_stem", base, cur, [{ x: 200, y: 160 }], [{ x: 200, y: 160 }]);
    expect(m?.kind).toBe("subsidence");
    if (m?.kind !== "subsidence") return;
    expect(m.changeMm!).toBeGreaterThan(6);
    expect(m.changeMm!).toBeLessThan(8);
    const r = classify("femoral_stem", "cemented", [comparePair("AP", base, cur)], m);
    expect(r.classifications[0].category).toBe("Definite");
  });

  it("works without a scale on one film (scale carried over through the implant)", () => {
    const base = analyzeFilm("femoral_stem", { img: hip(4), seed: { x: 300, y: 400 }, setup: AP_RIGHT, calibration: cal });
    const cur = analyzeFilm("femoral_stem", { img: hip(12), seed: { x: 300, y: 400 }, setup: AP_RIGHT, calibration: { mode: "none" } });
    const pair = comparePair("AP", base, cur);
    expect(pair.calibrated).toBe(true);
    expect(pair.mmPerPx.current!).toBeCloseTo(0.25, 1);
  });
});

/** Right hip AP cup: shell r 80–95 facing superomedially (image up-right), bone to r 160. */
function cup(dx = 0, zone2Gap = true) {
  const cx = 300 + dx, cy = 300;
  return film(600, 600, (x, y) => {
    const r = Math.hypot(x - cx, y - cy);
    const dome = ((x - cx) * 0.707 + (y - cy) * -0.707) / (r || 1);
    if (r >= 80 && r <= 95 && dome >= -0.05) return METAL;
    if (r > 95 && r <= 160) {
      if (zone2Gap && r <= 105 && x > cx + 5 && y < cy - 5) return GAP;
      return BONE;
    }
    return SOFT;
  });
}

describe("acetabular cup (DeLee–Charnley)", () => {
  it("finds demarcation in zone II only → Hodgkinson type 1", () => {
    const setup = AP_RIGHT;
    const base = analyzeFilm("acetabular_cup", { img: cup(0, false), seed: { x: 300, y: 212 }, setup, calibration: cal });
    const cur = analyzeFilm("acetabular_cup", { img: cup(0, true), seed: { x: 300, y: 212 }, setup, calibration: cal });
    const z = Object.fromEntries(cur.zones.map((z) => [z.zone, z.lucent]));
    expect(z).toEqual({ "DeLee–Charnley I": false, "DeLee–Charnley II": true, "DeLee–Charnley III": false });
    const r = classify("acetabular_cup", "cemented", [comparePair("AP", base, cur)], null);
    expect(r.classifications[0].category).toBe("Type 1");
  });

  it("classifies a cup that migrated more than 5 mm as Hodgkinson type 4", () => {
    const base = analyzeFilm("acetabular_cup", { img: cup(0, false), seed: { x: 300, y: 212 }, setup: AP_RIGHT, calibration: cal });
    const cur = analyzeFilm("acetabular_cup", { img: cup(28, false), seed: { x: 328, y: 212 }, setup: AP_RIGHT, calibration: cal });
    const tear = [{ x: 150, y: 450 }, { x: 590, y: 450 }];
    const m = measureMigration("acetabular_cup", base, cur, tear, tear);
    expect(m?.kind).toBe("cup");
    if (m?.kind !== "cup") return;
    expect(m.migrationMm!).toBeGreaterThan(6);
    expect(Math.abs(m.inclinationChange)).toBeLessThan(2);
    const r = classify("acetabular_cup", "cemented", [comparePair("AP", base, cur)], m);
    expect(r.classifications[0].category).toBe("Type 4");
  });
});

/** Right knee AP tibia: tray y 200–215, x 150–450; keel x 285–315 down to y 330. */
function tibia(medialGap: number, keelGap: number) {
  return film(600, 600, (x, y) => {
    if (y >= 200 && y <= 215 && x >= 150 && x <= 450) return METAL;
    if (y > 215 && y <= 330 && x >= 285 && x <= 315) return METAL;
    if (y < 200 || x < 140 || x > 460) return SOFT;
    if (medialGap && y > 215 && y <= 215 + medialGap && x >= 340 && x <= 450) return GAP; // medial = image right
    if (keelGap && y > 240 && y < 320 && x < 285 && x >= 285 - keelGap) return GAP; // lateral side of keel
    return BONE;
  });
}

describe("tibial component (Knee Society)", () => {
  it("sums zone widths into the Knee Society score", () => {
    const base = analyzeFilm("tibial", { img: tibia(0, 0), seed: { x: 300, y: 207 }, setup: AP_RIGHT, calibration: cal });
    const cur = analyzeFilm("tibial", { img: tibia(16, 8), seed: { x: 300, y: 207 }, setup: AP_RIGHT, calibration: cal });
    const z = Object.fromEntries(cur.zones.map((z) => [z.zone, z.lucent]));
    expect(z["Tibia AP – medial plateau"]).toBe(true);
    expect(z["Tibia AP – lateral plateau"]).toBe(false);
    expect(z["Tibia AP – keel lateral side"]).toBe(true);
    expect(z["Tibia AP – keel medial side"]).toBe(false);
    const r = classify("tibial", "cemented", [comparePair("AP", base, cur)], null);
    expect(r.classifications[0].category).toMatch(/^Score 5–9 mm/);
  });
});

describe("report wording", () => {
  it("never uses the word loose / loosening", () => {
    const base = analyzeFilm("femoral_stem", { img: hip(4), seed: { x: 300, y: 400 }, setup: AP_RIGHT, calibration: cal });
    const cur = analyzeFilm("femoral_stem", { img: hip(12), seed: { x: 300, y: 400 }, setup: AP_RIGHT, calibration: { mode: "none" } });
    for (const fix of ["cemented", "uncemented"] as const) {
      const text = JSON.stringify(classify("femoral_stem", fix, [comparePair("AP", base, cur)], null));
      expect(text).not.toMatch(/loos/i);
    }
  });
});

describe("ICM 2018 infection score", () => {
  it("scores CRP + ESR + synovial WBC as infected", () => {
    const r = scoreInfection({ serumCrpMgDl: 2, esrMmH: 40, synovialWbc: 5000 });
    expect(r.score).toBe(6);
    expect(r.result).toMatch(/^Infected/);
  });
  it("counts CRP and D-dimer as one 2-point slot", () => {
    expect(scoreInfection({ serumCrpMgDl: 2, dDimerNgMl: 1000 }).score).toBe(2);
  });
  it("treats a sinus tract as diagnostic", () => {
    expect(scoreInfection({ sinusTract: true }).result).toMatch(/major/);
  });
});
