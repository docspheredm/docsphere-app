"use client";
import { useMemo } from "react";
import type { FilmAnalysis } from "@/engine";

/** Tinted metal mask as a data URL, for an SVG <image> in image pixel coordinates. */
export function useMaskUrl(a: FilmAnalysis | undefined, rgb: [number, number, number] = [34, 211, 238]) {
  return useMemo(() => {
    if (!a || typeof document === "undefined") return null;
    const { width: w, height: h, data } = a.mask;
    const c = document.createElement("canvas");
    c.width = w; c.height = h;
    const ctx = c.getContext("2d")!;
    const id = ctx.createImageData(w, h);
    for (let i = 0; i < data.length; i++) {
      if (!data[i]) continue;
      id.data[i * 4] = rgb[0]; id.data[i * 4 + 1] = rgb[1]; id.data[i * 4 + 2] = rgb[2]; id.data[i * 4 + 3] = 70;
    }
    ctx.putImageData(id, 0, 0);
    return c.toDataURL();
  }, [a, rgb]);
}

/** Draws the mask, each measuring ray (red = lucent band, green = bone contact, grey = not assessable) and zone labels. */
export function AnalysisOverlay({ a, unit, showLabels = true }: { a: FilmAnalysis; unit: number; showLabels?: boolean }) {
  const url = useMaskUrl(a);
  const labels = useMemo(() => {
    const out: { zone: string; x: number; y: number; lucent: boolean }[] = [];
    for (const z of a.zones) {
      const rs = a.rays.filter((r) => r.zone === z.zone && r.edge);
      if (!rs.length) continue;
      const mid = rs[Math.floor(rs.length / 2)];
      out.push({ zone: z.zone, x: mid.edge!.x + mid.dir.x * unit * 14, y: mid.edge!.y + mid.dir.y * unit * 14, lucent: z.lucent });
    }
    return out;
  }, [a, unit]);
  return (
    <g pointerEvents="none">
      {url && <image href={url} x={0} y={0} width={a.mask.width} height={a.mask.height} />}
      {a.rays.map((r, i) => {
        if (!r.edge) return null;
        const len = r.widthPx > 0 ? r.widthPx : unit * 2.5;
        const color = !r.valid ? "#9ca3af" : r.widthPx > 0 ? "#f43f5e" : "#22c55e";
        return <line key={i} x1={r.edge.x} y1={r.edge.y} x2={r.edge.x + r.dir.x * len} y2={r.edge.y + r.dir.y * len} stroke={color} strokeWidth={unit * 0.45} strokeLinecap="round" />;
      })}
      {showLabels && labels.map((l) => (
        <text key={l.zone} x={l.x} y={l.y} fontSize={unit * 7} textAnchor="middle" dominantBaseline="middle" fill={l.lucent ? "#fda4af" : "#bbf7d0"} stroke="#000" strokeWidth={unit * 1.2} paintOrder="stroke" fontWeight={700}>
          {shortZone(l.zone)}
        </text>
      ))}
    </g>
  );
}

export function shortZone(z: string) {
  return z
    .replace(/^Gruen /, "G")
    .replace(/^DeLee–Charnley /, "")
    .replace(/^Tibia (AP|LAT) – /, "")
    .replace(/^(Femoral component|Patella|Cup|Component) (AP|LAT|Skyline) – toward /, "")
    .replace(/ of image$/, "");
}
