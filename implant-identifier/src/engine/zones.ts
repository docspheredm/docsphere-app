import { inMask } from "./mask";
import { castEdge } from "./profile";
import type { ComponentKind, FilmSetup, Geometry, Mask, Point, RaySpec } from "./types";

const norm = (p: Point): Point => { const l = Math.hypot(p.x, p.y) || 1; return { x: p.x / l, y: p.y / l }; };
const rot = (p: Point, deg: number): Point => { const a = (deg * Math.PI) / 180, c = Math.cos(a), s = Math.sin(a); return { x: p.x * c - p.y * s, y: p.x * s + p.y * c }; };
const add = (a: Point, b: Point, k = 1): Point => ({ x: a.x + b.x * k, y: a.y + b.y * k });

/**
 * On a standard AP film (patient's right on the viewer's left) the midline, and so
 * "medial", lies towards image-right for a right joint and image-left for a left joint.
 */
export const medialSign = (s: FilmSetup) => (s.side === "right" ? 1 : -1);
/** Sign of the image x-direction for the "first" side of a zone scheme (lateral on AP, anterior on lateral views). */
function sideASign(s: FilmSetup) {
  if (s.view === "lateral") return s.anteriorOnImage === "left" ? -1 : 1;
  return -medialSign(s);
}

function maskPixels(m: Mask, maxCount = 150000) {
  const step = Math.max(1, Math.floor(Math.sqrt(m.count / maxCount)));
  const pts: Point[] = [];
  for (let y = m.bbox.y0; y <= m.bbox.y1; y += step) for (let x = m.bbox.x0; x <= m.bbox.x1; x += step) if (m.data[y * m.width + x]) pts.push({ x, y });
  return pts;
}

function minMax(a: number[]) {
  let lo = Infinity, hi = -Infinity;
  for (const v of a) { if (v < lo) lo = v; if (v > hi) hi = v; }
  return [lo, hi] as const;
}

function pca(pts: Point[]) {
  let cx = 0, cy = 0;
  for (const p of pts) { cx += p.x; cy += p.y; }
  cx /= pts.length; cy /= pts.length;
  let sxx = 0, syy = 0, sxy = 0;
  for (const p of pts) { const dx = p.x - cx, dy = p.y - cy; sxx += dx * dx; syy += dy * dy; sxy += dx * dy; }
  const theta = 0.5 * Math.atan2(2 * sxy, sxx - syy);
  return { c: { x: cx, y: cy }, u: { x: Math.cos(theta), y: Math.sin(theta) } };
}

// ───────────────────────────── Femoral stem (Gruen) ─────────────────────────────

export function stemGeometry(m: Mask): Extract<Geometry, { kind: "femoral_stem" }> {
  const pts = maskPixels(m);
  let { c, u } = pca(pts);
  if (u.y < 0) u = { x: -u.x, y: -u.y }; // point distally (down the film)
  let ts = pts.map((p) => (p.x - c.x) * u.x + (p.y - c.y) * u.y);
  let [tMin, tMax] = minMax(ts);
  // Refit on the distal 70% so the neck and head do not tilt the stem axis.
  const body = pts.filter((_, i) => ts[i] > tMin + 0.3 * (tMax - tMin));
  ({ c, u } = pca(body));
  if (u.y < 0) u = { x: -u.x, y: -u.y };
  ts = pts.map((p) => (p.x - c.x) * u.x + (p.y - c.y) * u.y);
  [tMin, tMax] = minMax(ts);
  const L = tMax - tMin;
  const at = (t: number) => add(c, u, t);
  let tStart = tMin;
  for (let t = tMin; t < tMax; t += 1) if (inMask(m, at(t).x, at(t).y) && inMask(m, at(t + L * 0.03).x, at(t + L * 0.03).y)) { tStart = t; break; }
  const perp = { x: -u.y, y: u.x };
  const halves: number[] = [];
  for (let k = 0; k < 20; k++) {
    const t = tStart + (0.3 + 0.55 * (k / 19)) * (tMax - tStart);
    const a = castEdge(m, at(t), perp, L), b = castEdge(m, at(t), { x: -perp.x, y: -perp.y }, L);
    if (a && b) halves.push(Math.hypot(a.x - b.x, a.y - b.y) / 2);
  }
  halves.sort((x, y) => x - y);
  const halfWidth = halves[Math.floor(halves.length / 2)] || L * 0.05;
  return { kind: "femoral_stem", axisOrigin: c, axisDir: u, tStart, tEnd: tMax, halfWidth, shoulder: at(tStart), tip: at(tMax), sizePx: tMax - tStart };
}

export function stemRays(g: Extract<Geometry, { kind: "femoral_stem" }>, s: FilmSetup) {
  const at = (t: number) => add(g.axisOrigin, g.axisDir, t);
  let pA = { x: -g.axisDir.y, y: g.axisDir.x };
  if (Math.sign(pA.x || 1) !== sideASign(s)) pA = { x: -pA.x, y: -pA.y };
  const pB = { x: -pA.x, y: -pA.y };
  const off = s.view === "lateral" ? 7 : 0;
  const name = (n: number) => `Gruen ${n + off}`;
  const len = g.tEnd - g.halfWidth * 1.2 - g.tStart;
  const rays: RaySpec[] = [];
  for (let third = 0; third < 3; third++) {
    for (let k = 0; k < 10; k++) {
      const t = g.tStart + len * ((third + 0.05 + 0.9 * (k / 9)) / 3);
      rays.push({ zone: name(1 + third), origin: at(t), dir: pA });
      rays.push({ zone: name(7 - third), origin: at(t), dir: pB });
    }
  }
  const tipOrigin = at(g.tEnd - g.halfWidth * 1.2);
  for (let a = -50; a <= 50; a += 12.5) rays.push({ zone: name(4), origin: tipOrigin, dir: rot(g.axisDir, a) });
  const order = [1, 2, 3, 4, 5, 6, 7].map(name);
  return { rays, order, castPx: g.halfWidth * 4 + 10 };
}

// ─────────────────────────── Acetabular cup (DeLee–Charnley) ───────────────────────────

export function cupGeometry(m: Mask): Extract<Geometry, { kind: "acetabular_cup" }> {
  // Kasa least-squares circle fit on the boundary pixels.
  const b: Point[] = [];
  const { x0, y0, x1, y1 } = m.bbox;
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    if (!m.data[y * m.width + x]) continue;
    if (!inMask(m, x + 1, y) || !inMask(m, x - 1, y) || !inMask(m, x, y + 1) || !inMask(m, x, y - 1)) b.push({ x, y });
  }
  let sx = 0, sy = 0, sxx = 0, syy = 0, sxy = 0, sxz = 0, syz = 0, sz = 0;
  for (const p of b) { const z = p.x * p.x + p.y * p.y; sx += p.x; sy += p.y; sxx += p.x * p.x; syy += p.y * p.y; sxy += p.x * p.y; sxz += p.x * z; syz += p.y * z; sz += z; }
  const n = b.length;
  // Solve [sxx sxy sx; sxy syy sy; sx sy n] [A B C]^T = [sxz syz sz]
  const M = [[sxx, sxy, sx, sxz], [sxy, syy, sy, syz], [sx, sy, n, sz]];
  for (let i = 0; i < 3; i++) {
    let piv = i;
    for (let r = i + 1; r < 3; r++) if (Math.abs(M[r][i]) > Math.abs(M[piv][i])) piv = r;
    [M[i], M[piv]] = [M[piv], M[i]];
    for (let r = 0; r < 3; r++) if (r !== i) { const f = M[r][i] / M[i][i]; for (let k = i; k < 4; k++) M[r][k] -= f * M[i][k]; }
  }
  const A = M[0][3] / M[0][0], B = M[1][3] / M[1][1], C = M[2][3] / M[2][2];
  const center = { x: A / 2, y: B / 2 };
  const radius = Math.sqrt(C + center.x ** 2 + center.y ** 2);
  const pts = maskPixels(m);
  let dx = 0, dy = 0;
  for (const p of pts) { dx += p.x - center.x; dy += p.y - center.y; }
  return { kind: "acetabular_cup", center, radius, dome: norm({ x: dx, y: dy }), sizePx: radius };
}

/**
 * Cup outline from three taps: the two ends of the cup opening (rim) and the top of the dome.
 * Robust when the femoral head inside the cup merges with it in the metal mask.
 */
export function cupGeometryFromRim(a: Point, b: Point, top: Point): Extract<Geometry, { kind: "acetabular_cup" }> {
  const d = 2 * (a.x * (b.y - top.y) + b.x * (top.y - a.y) + top.x * (a.y - b.y));
  const sq = (p: Point) => p.x * p.x + p.y * p.y;
  const center = Math.abs(d) < 1e-6
    ? { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
    : {
        x: (sq(a) * (b.y - top.y) + sq(b) * (top.y - a.y) + sq(top) * (a.y - b.y)) / d,
        y: (sq(a) * (top.x - b.x) + sq(b) * (a.x - top.x) + sq(top) * (b.x - a.x)) / d,
      };
  const radius = Math.hypot(a.x - center.x, a.y - center.y);
  // the dome faces away from the opening: perpendicular to the rim line, on the side of the top tap
  let n = norm({ x: -(b.y - a.y), y: b.x - a.x });
  const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
  if ((top.x - mid.x) * n.x + (top.y - mid.y) * n.y < 0) n = { x: -n.x, y: -n.y };
  return { kind: "acetabular_cup", center, radius, dome: n, sizePx: radius, rim: [a, b] };
}

export function cupRays(g: Extract<Geometry, { kind: "acetabular_cup" }>, s: FilmSetup) {
  const lat = -medialSign(s);
  const rays: RaySpec[] = [];
  for (let a = -85; a <= 85; a += 5) {
    const d = rot(g.dome, a);
    let zone: string;
    if (d.x * lat > 0) {
      if (d.y > 0.15) continue; // inferolateral: the cup opening, not bone
      zone = "DeLee–Charnley I";
    } else zone = d.y < 0 ? "DeLee–Charnley II" : "DeLee–Charnley III";
    rays.push({ zone, origin: g.center, dir: d });
  }
  return { rays, order: ["DeLee–Charnley I", "DeLee–Charnley II", "DeLee–Charnley III"], castPx: g.radius * 1.35 };
}

// ─────────────────────────── Tibial component (Knee Society) ───────────────────────────

export function tibialGeometry(m: Mask): Extract<Geometry, { kind: "tibial" }> {
  const { x0, y0, x1, y1 } = m.bbox;
  const widths: number[] = [];
  for (let y = y0; y <= y1; y++) { let c = 0; for (let x = x0; x <= x1; x++) c += m.data[y * m.width + x]; widths.push(c); }
  const maxW = minMax(widths)[1];
  const iMax = widths.indexOf(maxW);
  let top = iMax, bot = iMax;
  while (top > 0 && widths[top - 1] >= 0.6 * maxW) top--;
  while (bot < widths.length - 1 && widths[bot + 1] >= 0.6 * maxW) bot++;
  let tx0 = x1, tx1 = x0;
  for (let y = y0 + top; y <= y0 + bot; y++) for (let x = x0; x <= x1; x++) if (m.data[y * m.width + x]) { if (x < tx0) tx0 = x; if (x > tx1) tx1 = x; }
  return { kind: "tibial", trayTop: y0 + top, trayBottom: y0 + bot, trayX0: tx0, trayX1: tx1, center: { x: (tx0 + tx1) / 2, y: (y0 + top + y0 + bot) / 2 }, sizePx: tx1 - tx0 };
}

export function tibialRays(g: Extract<Geometry, { kind: "tibial" }>, m: Mask, s: FilmSetup, unicondylar: boolean) {
  const sign = s.view === "lateral" ? sideASign(s) : medialSign(s);
  const [nA, nB] = s.view === "lateral" ? ["anterior", "posterior"] : ["medial", "lateral"];
  const v = s.view === "lateral" ? "Tibia LAT" : "Tibia AP";
  const zTrayA = unicondylar ? `${v} – under tray` : `${v} – ${nA} plateau`;
  const zTrayB = unicondylar ? `${v} – under tray` : `${v} – ${nB} plateau`;
  const zKeelA = `${v} – keel ${nA} side`, zKeelB = `${v} – keel ${nB} side`, zTip = `${v} – keel tip`;
  const thick = Math.max(2, g.trayBottom - g.trayTop);
  const midY = (g.trayTop + g.trayBottom) / 2;
  const xm = (g.trayX0 + g.trayX1) / 2;
  const rays: RaySpec[] = [];
  // Keel: rows below the tray that still contain metal near the middle.
  let keelBottom = g.trayBottom, kx = 0, kn = 0;
  for (let y = g.trayBottom + 1; y <= m.bbox.y1; y++) {
    let any = false;
    for (let x = g.trayX0; x <= g.trayX1; x++) if (m.data[y * m.width + x]) { any = true; kx += x; kn++; }
    if (any) keelBottom = y; else break;
  }
  const keelLen = keelBottom - g.trayBottom;
  const hasKeel = keelLen > 0.15 * g.sizePx && kn > 0;
  const keelX = hasKeel ? kx / kn : xm;
  const keelHalf = hasKeel ? (kn / keelLen) / 2 : 0;
  // Under the tray (skip columns where the keel continues below)
  const W = g.trayX1 - g.trayX0;
  for (let k = 0; k < 28; k++) {
    const x = g.trayX0 + W * (0.03 + 0.94 * (k / 27));
    if (hasKeel && Math.abs(x - keelX) < keelHalf * 1.6 + thick) continue;
    if (!inMask(m, x, midY)) continue;
    rays.push({ zone: (x - xm) * sign > 0 ? zTrayA : zTrayB, origin: { x, y: midY }, dir: { x: 0, y: 1 } });
  }
  const order = unicondylar ? [zTrayA] : [zTrayA, zTrayB];
  if (hasKeel) {
    for (let k = 0; k < 12; k++) {
      const y = g.trayBottom + thick + (keelLen - thick) * 0.85 * (k / 11);
      rays.push({ zone: zKeelA, origin: { x: keelX, y }, dir: { x: sign, y: 0 } });
      rays.push({ zone: zKeelB, origin: { x: keelX, y }, dir: { x: -sign, y: 0 } });
    }
    const tipO = { x: keelX, y: keelBottom - Math.max(3, keelHalf) };
    for (let a = -50; a <= 50; a += 12.5) rays.push({ zone: zTip, origin: tipO, dir: rot({ x: 0, y: 1 }, a) });
    order.push(zKeelA, zTip, zKeelB);
  }
  return { rays, order, castPx: Math.max(thick * 3, keelHalf * 4) + 10 };
}

// ───────────────── Bone-anchored scheme (femoral knee component, patella, other views) ─────────────────

/**
 * For components whose bone interface faces a concavity (the femoral box, a patellar button),
 * the user taps a point in the bone. Rays go from that point outwards; where a ray first
 * meets metal, the band on the bone side of that contact is examined.
 */
export function anchoredRays(anchor: Point, m: Mask, label: string) {
  const names = ["top", "top-right", "right", "bottom-right", "bottom", "bottom-left", "left", "top-left"];
  const rays: (RaySpec & { entry: true })[] = [];
  for (let a = 0; a < 360; a += 6) {
    const d = rot({ x: 0, y: -1 }, a);
    rays.push({ zone: `${label} – toward ${names[Math.round(a / 45) % 8]} of image`, origin: anchor, dir: d, entry: true });
  }
  const size = Math.max(m.bbox.x1 - m.bbox.x0, m.bbox.y1 - m.bbox.y0);
  return { rays, order: names.map((n) => `${label} – toward ${n} of image`), castPx: size * 1.5 };
}

export function geometryFor(kind: ComponentKind, m: Mask, anchor?: Point): Geometry {
  if (kind === "femoral_stem") return stemGeometry(m);
  if (kind === "acetabular_cup") return cupGeometry(m);
  if (kind === "tibial") return tibialGeometry(m);
  const pts = maskPixels(m);
  const c = anchor ?? pca(pts).c;
  return { kind: "generic", center: c, sizePx: Math.sqrt(m.count) };
}
