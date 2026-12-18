import { toGray } from "./image";
import { segmentImplant, type Roi } from "./mask";
import { runRays, summarizeZones } from "./profile";
import { anchoredRays, cupGeometryFromRim, cupRays, geometryFor, stemRays, tibialRays } from "./zones";
import type { Calibration, ComponentKind, FilmAnalysis, FilmSetup, Geometry, Img, Point } from "./types";

export type FilmInput = {
  img: Img;
  /** a tap on the implant component to be assessed */
  seed: Point;
  setup: FilmSetup;
  calibration: Calibration;
  /** a tap in the bone next to the component; required for the femoral knee component, patella and non-AP cup views */
  anchor?: Point;
  /** optional box the implant is confined to (keeps a touching component out of the mask) */
  roi?: Roi;
  /** optional manual metal threshold (0–255) */
  threshold?: number;
  /** cup only: the two ends of the opening and the top of the dome */
  rim?: [Point, Point, Point];
};

export function mmPerPxFrom(c: Calibration): number | null {
  if (c.mode !== "scale") return null;
  const d = Math.hypot(c.b.x - c.a.x, c.b.y - c.a.y);
  if (d < 5 || !(c.lengthMm > 0) || !(c.magnification > 0)) return null;
  return c.lengthMm / d / c.magnification;
}

/** Needs a bone tap instead of an automatic zone layout. */
export function needsAnchor(kind: ComponentKind, setup: FilmSetup) {
  return kind === "femoral_knee" || kind === "patella" || (kind === "acetabular_cup" && setup.view !== "ap");
}

/** How far outside the implant to look for a lucent band, when the film has no scale (≈ 8 mm on a typical implant). */
function nominalWindowPx(g: Geometry) {
  switch (g.kind) {
    case "femoral_stem": return g.halfWidth * 1.3;
    case "acetabular_cup": return g.radius * 0.3;
    case "tibial": return g.sizePx * 0.11;
    default: return g.sizePx * 0.15;
  }
}

function percentile(gray: Float32Array, q: number) {
  const step = Math.max(1, Math.floor(gray.length / 200000));
  const s: number[] = [];
  for (let i = 0; i < gray.length; i += step) s.push(gray[i]);
  s.sort((a, b) => a - b);
  return s[Math.floor(q * (s.length - 1))];
}

export function analyzeFilm(kind: ComponentKind, f: FilmInput, opts: { unicondylar?: boolean; mmPerPx?: number | null } = {}): FilmAnalysis {
  const { img } = f;
  const gray = toGray(img);
  const mask = segmentImplant(gray, img.width, img.height, f.seed, f.threshold, f.roi);
  if (mask.count < 50) throw new Error("No implant found at the tapped point. Tap directly on the bright metal.");
  const anchored = needsAnchor(kind, f.setup);
  if (anchored && !f.anchor) throw new Error("Tap a point in the bone next to this component.");
  const geometry = kind === "acetabular_cup" && !anchored && f.rim
    ? cupGeometryFromRim(f.rim[0], f.rim[1], f.rim[2])
    : geometryFor(anchored ? "patella" : kind, mask, f.anchor);
  const scheme =
    anchored ? anchoredRays(f.anchor!, mask, labelFor(kind, f.setup))
    : geometry.kind === "femoral_stem" ? stemRays(geometry, f.setup)
    : geometry.kind === "acetabular_cup" ? cupRays(geometry, f.setup)
    : geometry.kind === "tibial" ? tibialRays(geometry, mask, f.setup, Boolean(opts.unicondylar))
    : anchoredRays(geometry.center, mask, labelFor(kind, f.setup));
  const mmPerPx = mmPerPxFrom(f.calibration) ?? opts.mmPerPx ?? null;
  const windowPx = mmPerPx ? 8 / mmPerPx : nominalWindowPx(geometry);
  const rays = runRays(gray, img.width, img.height, mask, scheme.rays, {
    castPx: scheme.castPx,
    windowPx,
    minWidthPx: mmPerPx ? Math.max(2, 0.5 / mmPerPx) : 2,
    softLevel: percentile(gray, 0.1),
  });
  const zones = summarizeZones(rays, scheme.order, mmPerPx).filter((z) => z.rays > 0);
  return { mask, geometry, rays, zones, mmPerPx };
}

function labelFor(kind: ComponentKind, s: FilmSetup) {
  const v = s.view === "ap" ? "AP" : s.view === "lateral" ? "LAT" : "Skyline";
  const k = kind === "femoral_knee" ? "Femoral component" : kind === "patella" ? "Patella" : kind === "acetabular_cup" ? "Cup" : "Component";
  return `${k} ${v}`;
}
