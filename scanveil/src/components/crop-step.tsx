"use client";
import { useRef, useState } from "react";
import type { Img, Quad } from "@/engine";
import { ImgCanvas, svgPoint } from "./img-canvas";

export function CropStep({
  img, quad, auto, busy, onChange, onAuto, onApply, onSkip,
}: {
  img: Img; quad: Quad; auto: boolean; busy: boolean;
  onChange: (q: Quad) => void; onAuto: () => void; onApply: () => void; onSkip: () => void;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [drag, setDrag] = useState<number | null>(null);
  const r = Math.max(img.width, img.height) * 0.02;

  return (
    <div className="space-y-3">
      <div className="panel text-sm text-white/80">
        {auto ? "We found the film. Drag the corners if they're off, then straighten & crop." : "Drag the four corners onto the edges of the X-ray / screen / report, or use the whole image."}
      </div>
      <ImgCanvas
        img={img}
        svgProps={{
          ref: svgRef,
          onPointerMove: (e) => {
            if (drag === null || !svgRef.current) return;
            const p = svgPoint(e, svgRef.current);
            const next = [...quad] as Quad;
            next[drag] = { x: Math.max(0, Math.min(img.width - 1, p.x)), y: Math.max(0, Math.min(img.height - 1, p.y)) };
            onChange(next);
          },
          onPointerUp: () => setDrag(null),
          onPointerLeave: () => setDrag(null),
        }}
      >
        <path
          d={`M0 0H${img.width}V${img.height}H0Z M${quad.map((p) => `${p.x} ${p.y}`).join(" L")}Z`}
          fill="rgba(0,0,0,0.55)"
          fillRule="evenodd"
        />
        <polygon points={quad.map((p) => `${p.x},${p.y}`).join(" ")} fill="none" stroke="#818cf8" strokeWidth={r * 0.25} />
        {quad.map((p, i) => (
          <circle
            key={i}
            cx={p.x}
            cy={p.y}
            r={r}
            fill="#4338ca"
            stroke="white"
            strokeWidth={r * 0.25}
            className="cursor-grab"
            onPointerDown={(e) => {
              (e.target as Element).setPointerCapture?.(e.pointerId);
              setDrag(i);
            }}
            aria-label={`Corner ${i + 1}`}
          />
        ))}
      </ImgCanvas>
      <div className="flex flex-wrap justify-end gap-2">
        <button className="btn-ghost" onClick={onAuto} disabled={busy}>Auto-detect again</button>
        <button className="btn-ghost" onClick={onSkip} disabled={busy}>Use whole image</button>
        <button className="btn-primary" onClick={onApply} disabled={busy}>{busy ? "Working…" : "Straighten & crop →"}</button>
      </div>
    </div>
  );
}
