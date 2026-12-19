import { describe, expect, it } from "vitest";
import {
  CATALOGUE, SOURCES, analyzeFilm, classesFor, describeDesign, extractFeatures, shortlist,
  type Calibration, type FilmSetup, type Img,
} from "@/engine";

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
const SOFT = 60, BONE = 140, METAL = 240;
const cal: Calibration = { mode: "scale", a: { x: 10, y: 10 }, b: { x: 110, y: 10 }, lengthMm: 25, magnification: 1 };
const AP_RIGHT: FilmSetup = { view: "ap", side: "right" };

/** Stem 500 px (125 mm) long, half-width `top`→`bottom`; optional window through the stem. */
function stem(top: number, bottom: number, window = false) {
  return film(600, 900, (x, y) => {
    const half = top - ((top - bottom) * (y - 150)) / 500;
    const inStem = y >= 150 && y <= 650 && Math.abs(x - 300) <= half;
    if (inStem && window && y >= 260 && y <= 320 && Math.abs(x - 300) <= 8) return BONE;
    if (inStem) return METAL;
    return x < 200 || x > 400 ? SOFT : BONE;
  });
}

/** Right knee AP tibia: tray x 150–450; keel centred at `kx`, `top`→`tip` wide, down to y 330. */
function tibia(kx: number, top: number, tip: number) {
  return film(600, 600, (x, y) => {
    if (y >= 200 && y <= 215 && x >= 150 && x <= 450) return METAL;
    const half = (top - ((top - tip) * (y - 215)) / 115) / 2;
    if (y > 215 && y <= 330 && Math.abs(x - kx) <= half) return METAL;
    if (y < 200 || x < 140 || x > 460) return SOFT;
    return BONE;
  });
}

const allText = () => JSON.stringify({ CATALOGUE, SOURCES });

describe("implant catalogue", () => {
  it("covers every component class asked for", () => {
    const classes = new Set(CATALOGUE.map((e) => e.component));
    for (const c of ["hip_stem", "hemi_stem", "cup", "tka_tibial", "tka_femoral", "uka_tibial", "uka_femoral"]) expect(classes.has(c as never), c).toBe(true);
  });

  it("backs every primary or secondary feature with a known source, and flags the rest", () => {
    for (const e of CATALOGUE) for (const f of e.features) {
      for (const s of f.sources) expect(SOURCES[s], `${e.id} ${f.key} → ${s}`).toBeDefined();
      if (f.verification !== "unverified") expect(f.sources.length, `${e.id} ${f.key}`).toBeGreaterThan(0);
    }
    expect(new Set(CATALOGUE.map((e) => e.id)).size).toBe(CATALOGUE.length);
  });

  it("only expects categories the engine can produce", () => {
    const allowed: Record<string, string[]> = {
      stemTaper: ["strong", "moderate", "parallel"], stemLength: ["short", "standard", "long"], fenestrations: ["none", "present"],
      shellHoles: ["0", "1-3", "4+"], keelDepth: ["pegs", "keel", "long_stem"], keelShape: ["tapered", "parallel"], keelPosition: ["central", "medialized"],
    };
    for (const e of CATALOGUE) for (const f of e.features) {
      if (!f.expect) continue;
      expect(allowed[f.key], `${e.id}: ${f.key} is not measurable`).toBeDefined();
      for (const v of f.expect) expect(allowed[f.key]).toContain(v);
    }
  });

  it("never uses the word loose", () => {
    expect(allText()).not.toMatch(/loos/i);
  });
});

describe("feature extraction and shortlist", () => {
  it("reads a moderately tapered standard-length stem and lists matching cemented/uncemented stems", () => {
    const a = analyzeFilm("femoral_stem", { img: stem(30, 18), seed: { x: 300, y: 400 }, setup: AP_RIGHT, calibration: cal });
    const { measured } = extractFeatures(a);
    expect(measured).toEqual({ stemTaper: "moderate", stemLength: "standard", fenestrations: "none" });
    const s = shortlist(measured, classesFor("femoral_stem", "Total hip arthroplasty"));
    const ids = s.items.map((i) => i.id);
    expect(ids).toHaveLength(3);
    expect(ids).toContain("corail");
    expect(ids).toContain("exeter-v40");
    expect(ids).not.toContain("taperloc"); // strong-taper wedge only
    expect(ids).not.toContain("wagner-sl"); // long revision stem
    expect(s.tiedBeyond).toBeGreaterThan(0);
    expect(s.caveat).toMatch(/operation note or implant sticker/);
    expect(s.caveat).toMatch(/not an identification/);
  });

  it("puts the Austin Moore type first for a fenestrated hemiarthroplasty stem", () => {
    const a = analyzeFilm("femoral_stem", { img: stem(30, 18, true), seed: { x: 300, y: 450 }, setup: AP_RIGHT, calibration: cal });
    const d = describeDesign(a, "Hemiarthroplasty (unipolar / bipolar)", "femoral_stem", "right")!;
    expect(d.shortlist!.basis).toContain("windows: present");
    expect(d.shortlist!.items[0].id).toBe("austin-moore");
    expect(d.shortlist!.items.map((i) => i.id)).not.toContain("thompson");
  });

  it("distinguishes a central parallel keel from a medialized tapered keel", () => {
    const central = analyzeFilm("tibial", { img: tibia(300, 30, 30), seed: { x: 300, y: 207 }, setup: AP_RIGHT, calibration: cal });
    const mc = extractFeatures(central, "right").measured;
    expect(mc).toMatchObject({ keelDepth: "keel", keelShape: "parallel", keelPosition: "central" });
    const cIds = shortlist(mc, classesFor("tibial", "Total knee arthroplasty")).items.map((i) => i.id);
    expect(cIds).not.toContain("triathlon-tibia"); // delta keel tapers
    expect(cIds).not.toContain("persona-tibia"); // medialized keel

    // medial is image-right on a right knee AP
    const med = analyzeFilm("tibial", { img: tibia(340, 40, 12), seed: { x: 300, y: 207 }, setup: AP_RIGHT, calibration: cal });
    const mm = extractFeatures(med, "right").measured;
    expect(mm).toMatchObject({ keelShape: "tapered", keelPosition: "medialized" });
    expect(shortlist(mm, ["tka_tibial"]).items[0].id).toBe("persona-tibia");
    // the same film read as a left knee puts the keel lateral → not medialized
    expect(extractFeatures(med, "left").measured.keelPosition).toBe("central");
  });

  it("reports no match rather than forcing one", () => {
    const s = shortlist({ keelDepth: "pegs" }, ["tka_tibial"]);
    expect(s.items).toEqual([]);
    expect(s.catalogueSize).toBeGreaterThan(0);
  });

  it("keeps shortlist output free of the word loose", () => {
    const a = analyzeFilm("femoral_stem", { img: stem(30, 18), seed: { x: 300, y: 400 }, setup: AP_RIGHT, calibration: cal });
    expect(JSON.stringify(describeDesign(a, "Total hip arthroplasty", "femoral_stem"))).not.toMatch(/loos/i);
  });
});
