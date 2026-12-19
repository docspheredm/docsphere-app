import { inMask } from "./mask";
import type { Mask, Point, RayResult, RaySpec, ZoneResult } from "./types";

/** Bilinear sample, clamped to the image. */
export function sample(gray: Float32Array, w: number, h: number, x: number, y: number): number {
  const cx = Math.min(w - 1.001, Math.max(0, x)), cy = Math.min(h - 1.001, Math.max(0, y));
  const x0 = Math.floor(cx), y0 = Math.floor(cy), fx = cx - x0, fy = cy - y0;
  const i = y0 * w + x0;
  return (gray[i] * (1 - fx) + gray[i + 1] * fx) * (1 - fy) + (gray[i + w] * (1 - fx) + gray[i + w + 1] * fx) * fy;
}

/**
 * Walks from `origin` along `dir` and returns the last implant pixel before the ray
 * leaves the metal for good. The origin may be inside the implant (stem axis) or
 * outside it (cup centre): the walk first enters the metal, then exits.
 */
export function castEdge(mask: Mask, origin: Point, dir: Point, maxPx: number, gapPx = 2): Point | null {
  let entered = false, last: Point | null = null, out = 0;
  for (let s = 0; s <= maxPx; s += 0.5) {
    const x = origin.x + dir.x * s, y = origin.y + dir.y * s;
    if (x < 0 || y < 0 || x >= mask.width || y >= mask.height) break;
    if (inMask(mask, x, y)) {
      entered = true;
      last = { x, y };
      out = 0;
    } else if (entered) {
      out += 0.5;
      if (out > gapPx) return last;
    }
  }
  return entered && out > 0 ? last : null;
}

/** Walks from `origin` (in bone) along `dir`; returns the first implant pixel met. */
export function castEntry(mask: Mask, origin: Point, dir: Point, maxPx: number): Point | null {
  for (let s = 0; s <= maxPx; s += 0.5) {
    const x = origin.x + dir.x * s, y = origin.y + dir.y * s;
    if (x < 0 || y < 0 || x >= mask.width || y >= mask.height) return null;
    if (inMask(mask, x, y)) return s < 2 ? null : { x, y };
  }
  return null;
}

export type LucencyOpts = {
  /** how far beyond the implant edge to look, px */
  windowPx: number;
  /** a band narrower than this is ignored (edge blur / processing halo), px */
  minWidthPx: number;
  /** typical soft-tissue brightness, used to tell bone from soft tissue */
  softLevel: number;
};

/**
 * Measures the radiolucent band just outside the implant along one ray.
 *
 * A lucent line is a run of pixels darker than the surrounding bone (by a margin
 * proportional to the metal–bone contrast) between the implant (or its cement
 * mantle) and the bone. Returns width 0 when bone meets the implant directly.
 */
export function measureLucency(gray: Float32Array, w: number, h: number, edge: Point, dir: Point, o: LucencyOpts) {
  const N = Math.max(8, Math.round(o.windowPx));
  const raw = new Float32Array(N);
  for (let i = 0; i < N; i++) raw[i] = sample(gray, w, h, edge.x + dir.x * (i + 1), edge.y + dir.y * (i + 1));
  const p = new Float32Array(N);
  for (let i = 0; i < N; i++) p[i] = (raw[Math.max(0, i - 1)] + raw[i] + raw[Math.min(N - 1, i + 1)]) / 3;

  const metal = sample(gray, w, h, edge.x - dir.x * 2, edge.y - dir.y * 2);
  const outer = Array.from(p.slice(Math.floor(N * 0.6))).sort((a, b) => a - b);
  const bone = outer[Math.floor(outer.length / 2)];
  if (bone - o.softLevel < 0.25 * (metal - o.softLevel)) return { widthPx: 0, valid: false as const, reason: "no_bone" as const };

  const c = Math.max(4, 0.1 * (metal - bone));
  const limit = Math.floor(N * 0.6);
  let i0 = -1;
  for (let i = 0; i < limit; i++) if (p[i] < bone - c) { i0 = i; break; }
  if (i0 < 0) return { widthPx: 0, valid: true as const };
  let i1 = i0;
  while (i1 < N && p[i1] < bone - c * 0.5) i1++;
  let width = i1 - i0 + (i0 === 0 ? 1 : 0);
  if (width < o.minWidthPx) width = 0;
  return { widthPx: width, valid: true as const };
}

export function runRays(gray: Float32Array, w: number, h: number, mask: Mask, specs: RaySpec[], o: LucencyOpts & { castPx: number }): RayResult[] {
  return specs.map((s) => {
    const edge = s.entry ? castEntry(mask, s.origin, s.dir, o.castPx) : castEdge(mask, s.origin, s.dir, o.castPx);
    if (!edge) return { ...s, edge: null, widthPx: 0, valid: false, reason: "no_edge" as const };
    const look = s.entry ? { x: -s.dir.x, y: -s.dir.y } : s.dir;
    const r = measureLucency(gray, w, h, edge, look, o);
    return { ...s, edge, widthPx: r.widthPx, valid: r.valid, reason: r.valid ? undefined : r.reason };
  });
}

export function summarizeZones(rays: RayResult[], zoneOrder: string[], mmPerPx: number | null): ZoneResult[] {
  return zoneOrder.map((zone) => {
    const zr = rays.filter((r) => r.zone === zone);
    const valid = zr.filter((r) => r.valid);
    const lucentRays = valid.filter((r) => r.widthPx > 0);
    const coverage = valid.length ? lucentRays.length / valid.length : 0;
    const lucent = valid.length >= 2 && coverage >= 0.5;
    const widths = lucentRays.map((r) => r.widthPx).sort((a, b) => a - b);
    const widthPx = lucent ? widths[Math.floor(widths.length / 2)] : 0;
    return {
      zone,
      rays: zr.length,
      validRays: valid.length,
      coverage,
      lucent,
      widthPx,
      widthMm: mmPerPx ? round1(widthPx * mmPerPx) : null,
    };
  });
}

export const round1 = (v: number) => Math.round(v * 10) / 10;
