import type { Mask, Point } from "./types";

/** Otsu threshold over the values in [lo, hi] of a 0–255 gray image. */
export function otsu(gray: Float32Array, lo = 0, hi = 255): number {
  const hist = new Float64Array(256);
  let n = 0;
  for (let i = 0; i < gray.length; i++) {
    const v = gray[i];
    if (v < lo || v > hi) continue;
    hist[Math.min(255, Math.max(0, Math.round(v)))]++;
    n++;
  }
  if (!n) return (lo + hi) / 2;
  let sum = 0;
  for (let i = 0; i < 256; i++) sum += i * hist[i];
  let sumB = 0, wB = 0, best = 0, t = lo, tLast = lo;
  for (let i = 0; i < 256; i++) {
    wB += hist[i];
    if (!wB) continue;
    const wF = n - wB;
    if (!wF) break;
    sumB += i * hist[i];
    const mB = sumB / wB, mF = (sum - sumB) / wF;
    const between = wB * wF * (mB - mF) ** 2;
    if (between > best * (1 + 1e-9)) { best = between; t = tLast = i; }
    else if (between >= best * (1 - 1e-9)) tLast = i;
  }
  // Empty histogram bins between two classes give the same score: take the middle of that gap.
  return (t + tLast) / 2 + 0.5;
}

/**
 * Metal is the brightest material on a radiograph. Two-level Otsu splits
 * background/soft tissue from bone, then bone from metal. The seed's own
 * brightness caps the threshold so a tapped implant is always included.
 */
export function metalThreshold(gray: Float32Array, seedValue?: number): number {
  const t1 = otsu(gray);
  let t2 = otsu(gray, t1, 255);
  if (seedValue !== undefined) t2 = Math.min(t2, seedValue - 8);
  return Math.max(t1 + 1, t2);
}

/** Median of the 5×5 neighbourhood. */
export function localValue(gray: Float32Array, w: number, h: number, p: Point): number {
  const vals: number[] = [];
  for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
    const x = Math.round(p.x) + dx, y = Math.round(p.y) + dy;
    if (x >= 0 && y >= 0 && x < w && y < h) vals.push(gray[y * w + x]);
  }
  vals.sort((a, b) => a - b);
  return vals[Math.floor(vals.length / 2)] ?? 0;
}

/** Brightest point of a lightly smoothed image: a reasonable automatic seed for the implant. */
export function brightestPoint(gray: Float32Array, w: number, h: number): Point {
  let best = -1, bx = 0, by = 0;
  const step = Math.max(1, Math.floor(Math.min(w, h) / 300));
  for (let y = 2; y < h - 2; y += step) for (let x = 2; x < w - 2; x += step) {
    const v = localValue(gray, w, h, { x, y });
    if (v > best) { best = v; bx = x; by = y; }
  }
  return { x: bx, y: by };
}

/**
 * Flood-fills the metal component that contains `seed` (pixels ≥ threshold, 8-connected),
 * then fills enclosed holes (e.g. a screw hole or a dark centre in a modular head).
 */
export type Roi = { x0: number; y0: number; x1: number; y1: number };

export function segmentImplant(gray: Float32Array, w: number, h: number, seed: Point, threshold?: number, roi?: Roi): Mask {
  const sv = localValue(gray, w, h, seed);
  const t = threshold ?? metalThreshold(gray, sv);
  const rx0 = roi ? Math.max(0, Math.floor(Math.min(roi.x0, roi.x1))) : 0;
  const rx1 = roi ? Math.min(w - 1, Math.ceil(Math.max(roi.x0, roi.x1))) : w - 1;
  const ry0 = roi ? Math.max(0, Math.floor(Math.min(roi.y0, roi.y1))) : 0;
  const ry1 = roi ? Math.min(h - 1, Math.ceil(Math.max(roi.y0, roi.y1))) : h - 1;
  const data = new Uint8Array(w * h);
  const sx = Math.round(seed.x), sy = Math.round(seed.y);
  // Snap the seed to the nearest metal pixel within a small radius (fingers are imprecise).
  let start = -1;
  for (let r = 0; r <= 12 && start < 0; r++) {
    for (let dy = -r; dy <= r && start < 0; dy++) for (let dx = -r; dx <= r; dx++) {
      const x = sx + dx, y = sy + dy;
      if (x < rx0 || y < ry0 || x > rx1 || y > ry1) continue;
      if (gray[y * w + x] >= t) { start = y * w + x; break; }
    }
  }
  const empty: Mask = { width: w, height: h, data, count: 0, bbox: { x0: 0, y0: 0, x1: 0, y1: 0 }, holes: 0, threshold: t };
  if (start < 0) return empty;
  const stack = new Int32Array(w * h);
  let sp = 0;
  stack[sp++] = start;
  data[start] = 1;
  while (sp) {
    const i = stack[--sp];
    const x = i % w, y = (i - x) / w;
    for (let dy = -1; dy <= 1; dy++) {
      const yy = y + dy;
      if (yy < ry0 || yy > ry1) continue;
      for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx;
        if (xx < rx0 || xx > rx1) continue;
        const j = yy * w + xx;
        if (!data[j] && gray[j] >= t) { data[j] = 1; stack[sp++] = j; }
      }
    }
  }
  const holes = fillHoles(data, w, h);
  let count = 0, x0 = w, y0 = h, x1 = 0, y1 = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (!data[y * w + x]) continue;
    count++;
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  return { width: w, height: h, data, count, bbox: { x0, y0, x1, y1 }, holes, threshold: t };
}

/**
 * Marks every background pixel not reachable from the image border as foreground.
 * Returns the number of enclosed holes larger than a few pixels (fenestrations, screw holes).
 */
function fillHoles(data: Uint8Array, w: number, h: number): number {
  const outside = new Uint8Array(w * h);
  const stack: number[] = [];
  const push = (i: number) => { if (!data[i] && !outside[i]) { outside[i] = 1; stack.push(i); } };
  for (let x = 0; x < w; x++) { push(x); push((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { push(y * w); push(y * w + w - 1); }
  while (stack.length) {
    const i = stack.pop()!;
    const x = i % w, y = (i - x) / w;
    if (x > 0) push(i - 1);
    if (x < w - 1) push(i + 1);
    if (y > 0) push(i - w);
    if (y < h - 1) push(i + w);
  }
  let holes = 0;
  const seen = new Uint8Array(w * h);
  for (let i = 0; i < data.length; i++) {
    if (data[i] || outside[i] || seen[i]) continue;
    let size = 0;
    const st = [i];
    seen[i] = 1;
    while (st.length) {
      const j = st.pop()!;
      size++;
      const x = j % w;
      for (const k of [j - 1, j + 1, j - w, j + w]) {
        if (k < 0 || k >= data.length || (k === j - 1 && x === 0) || (k === j + 1 && x === w - 1)) continue;
        if (!data[k] && !outside[k] && !seen[k]) { seen[k] = 1; st.push(k); }
      }
    }
    if (size >= 12) holes++;
  }
  for (let i = 0; i < data.length; i++) if (!data[i] && !outside[i]) data[i] = 1;
  return holes;
}

export function inMask(m: Mask, x: number, y: number): boolean {
  const xi = Math.round(x), yi = Math.round(y);
  return xi >= 0 && yi >= 0 && xi < m.width && yi < m.height && m.data[yi * m.width + xi] === 1;
}
