import type { Img, Point, Quad } from "./types";
import { boxBlur3, downscaleGray, median, toGray } from "./image";

/**
 * Finds the X-ray film / monitor / report page inside a photo.
 *
 * Idea: whatever touches the photo border and looks like the border (lightbox,
 * desk, dark room) is background. Flood-fill it from the edges; the largest
 * remaining blob is the film. Its four extreme points are the corners.
 * Several tolerances are tried and the most rectangle-like result wins.
 * Returns null when no convincing film is found (e.g. already a clean screenshot).
 */
export type FilmResult = { quad: Quad; coverage: number; rectangularity: number };

const WORK_DIM = 320;

export function detectFilm(img: Img): FilmResult | null {
  const { gray: g0, width: W, height: H, scale } = downscaleGray(toGray(img), img.width, img.height, WORK_DIM);
  const gray = boxBlur3(g0, W, H);

  const border: number[] = [];
  for (let x = 0; x < W; x++) border.push(gray[x], gray[(H - 1) * W + x]);
  for (let y = 0; y < H; y++) border.push(gray[y * W], gray[y * W + W - 1]);
  const b = median(border);

  let best: FilmResult | null = null;
  for (const tol of [18, 28, 40, 55]) {
    const r = tryTolerance(gray, W, H, b, tol);
    if (!r) continue;
    if (!best || r.rectangularity > best.rectangularity + 0.02 || (Math.abs(r.rectangularity - best.rectangularity) <= 0.02 && r.coverage > best.coverage)) best = r;
  }
  if (!best) return null;
  best.quad = insetQuad(best.quad, 0.025);
  // map back to full resolution
  best.quad = best.quad.map((p) => ({ x: clamp(p.x * scale, 0, img.width - 1), y: clamp(p.y * scale, 0, img.height - 1) })) as Quad;
  return best;
}

function tryTolerance(gray: Float32Array, W: number, H: number, b: number, tol: number): FilmResult | null {
  const N = W * H;
  const bg = new Uint8Array(N);
  const stack: number[] = [];
  const seed = (i: number) => {
    if (!bg[i] && Math.abs(gray[i] - b) <= tol) { bg[i] = 1; stack.push(i); }
  };
  for (let x = 0; x < W; x++) { seed(x); seed((H - 1) * W + x); }
  for (let y = 0; y < H; y++) { seed(y * W); seed(y * W + W - 1); }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % W, y = (i / W) | 0;
    const v = gray[i];
    const nb = [x > 0 ? i - 1 : -1, x < W - 1 ? i + 1 : -1, y > 0 ? i - W : -1, y < H - 1 ? i + W : -1];
    for (const j of nb) {
      // grow through pixels near the border tone AND similar to the neighbour (stops at film edges)
      if (j >= 0 && !bg[j] && Math.abs(gray[j] - b) <= tol && Math.abs(gray[j] - v) <= tol * 0.6) { bg[j] = 1; stack.push(j); }
    }
  }

  // largest connected foreground component
  const label = new Int32Array(N).fill(-1);
  let bestId = -1, bestSize = 0, bestPts: number[] = [];
  let id = 0;
  for (let s = 0; s < N; s++) {
    if (bg[s] || label[s] >= 0) continue;
    const pts: number[] = [];
    label[s] = id; stack.push(s);
    while (stack.length) {
      const i = stack.pop()!;
      pts.push(i);
      const x = i % W, y = (i / W) | 0;
      if (x > 0 && !bg[i - 1] && label[i - 1] < 0) { label[i - 1] = id; stack.push(i - 1); }
      if (x < W - 1 && !bg[i + 1] && label[i + 1] < 0) { label[i + 1] = id; stack.push(i + 1); }
      if (y > 0 && !bg[i - W] && label[i - W] < 0) { label[i - W] = id; stack.push(i - W); }
      if (y < H - 1 && !bg[i + W] && label[i + W] < 0) { label[i + W] = id; stack.push(i + W); }
    }
    if (pts.length > bestSize) { bestSize = pts.length; bestId = id; bestPts = pts; }
    id++;
  }
  if (bestId < 0) return null;
  const coverage = bestSize / N;
  if (coverage < 0.08 || coverage > 0.96) return null;

  let tl = 0, tr = 0, br = 0, bl = 0;
  let tlV = Infinity, trV = -Infinity, brV = -Infinity, blV = Infinity;
  for (const i of bestPts) {
    const x = i % W, y = (i / W) | 0;
    if (x + y < tlV) { tlV = x + y; tl = i; }
    if (x + y > brV) { brV = x + y; br = i; }
    if (x - y > trV) { trV = x - y; tr = i; }
    if (x - y < blV) { blV = x - y; bl = i; }
  }
  const P = (i: number): Point => ({ x: (i % W) + 0.5, y: ((i / W) | 0) + 0.5 });
  const quad: Quad = [P(tl), P(tr), P(br), P(bl)];
  const qa = quadArea(quad);
  if (qa < 1) return null;
  const rectangularity = Math.min(1, bestSize / qa);
  if (rectangularity < 0.75) return null;
  return { quad, coverage, rectangularity };
}

/** Move each corner toward the centre by `f` of its distance (drops the film edge / lightbox rim). */
export function insetQuad(q: Quad, f: number): Quad {
  const cx = q.reduce((a, p) => a + p.x, 0) / 4;
  const cy = q.reduce((a, p) => a + p.y, 0) / 4;
  return q.map((p) => ({ x: p.x + (cx - p.x) * f, y: p.y + (cy - p.y) * f })) as Quad;
}

export function quadArea(q: Quad): number {
  let a = 0;
  for (let i = 0; i < 4; i++) {
    const p = q[i], n = q[(i + 1) % 4];
    a += p.x * n.y - n.x * p.y;
  }
  return Math.abs(a) / 2;
}

function clamp(v: number, lo: number, hi: number) {
  return Math.max(lo, Math.min(hi, v));
}
