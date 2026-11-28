"use client";
import { useEffect, useRef, useState, type MutableRefObject } from "react";
import { cornerBoxes, type Img, type RedactBox } from "@/engine";
import { ImgCanvas, svgPoint } from "./img-canvas";

const REASON: Record<string, string> = {
  name_or_word: "Text",
  date: "Date",
  id_number: "ID / number",
  facility: "Hospital / centre",
  marker: "Side / view marker (kept)",
  measurement: "Measurement (kept)",
  low_confidence: "Possible text",
  manual: "Your box",
  corner: "Corner block",
};

export function ReviewStep({
  img, boxes, setBoxes, scannedRef, onBack, onNext,
}: {
  img: Img;
  boxes: RedactBox[];
  setBoxes: (b: RedactBox[] | ((b: RedactBox[]) => RedactBox[])) => void;
  scannedRef: MutableRefObject<boolean>;
  onBack: () => void;
  onNext: () => void;
}) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [progress, setProgress] = useState<{ p: number; label: string } | null>(null);
  const [draft, setDraft] = useState<{ x0: number; y0: number; x1: number; y1: number } | null>(null);
  const [preview, setPreview] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const stroke = Math.max(img.width, img.height) * 0.003;

  async function scan() {
    setErr(null);
    setProgress({ p: 0, label: "Loading on-device text reader…" });
    try {
      const { detectText } = await import("@/engine/ocr");
      const found = await detectText(img, (p, label) => setProgress({ p, label }));
      setBoxes((prev) => [...prev.filter((b) => b.source !== "ocr"), ...found]);
    } catch (e) {
      console.error("[scanveil] text detection failed", e instanceof Error ? e.message : e);
      setErr("Automatic text detection failed on this device. You can still draw boxes by hand.");
    } finally {
      setProgress(null);
    }
  }

  useEffect(() => {
    if (scannedRef.current) return;
    scannedRef.current = true;
    void scan();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggle = (id: string) => setBoxes((bs) => bs.map((b) => (b.id === id ? { ...b, redact: !b.redact } : b)));
  const remove = (id: string) => setBoxes((bs) => bs.filter((b) => b.id !== id));
  const redactCount = boxes.filter((b) => b.redact).length;

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <div className="space-y-3">
        <div className="panel flex flex-wrap items-center justify-between gap-2 text-sm text-white/80">
          <span>Tap a box to black it out / keep it. <strong>Drag on the image</strong> to add your own box.</span>
          <label className="flex items-center gap-2 text-xs">
            <input type="checkbox" checked={preview} onChange={(e) => setPreview(e.target.checked)} /> Preview result
          </label>
        </div>
        <ImgCanvas
          img={img}
          svgProps={{
            ref: svgRef,
            onPointerDown: (e) => {
              if (e.target !== svgRef.current || !svgRef.current) return;
              svgRef.current.setPointerCapture(e.pointerId);
              const p = svgPoint(e, svgRef.current);
              setDraft({ x0: p.x, y0: p.y, x1: p.x, y1: p.y });
            },
            onPointerMove: (e) => {
              if (!draft || !svgRef.current) return;
              const p = svgPoint(e, svgRef.current);
              setDraft({ ...draft, x1: p.x, y1: p.y });
            },
            onPointerUp: () => {
              if (!draft) return;
              const x = Math.min(draft.x0, draft.x1), y = Math.min(draft.y0, draft.y1);
              const w = Math.abs(draft.x1 - draft.x0), h = Math.abs(draft.y1 - draft.y0);
              const min = Math.max(img.width, img.height) * 0.01;
              if (w > min && h > min) {
                setBoxes((bs) => [...bs, { id: `m${Date.now().toString(36)}`, x, y, w, h, source: "manual", reason: "manual", redact: true }]);
              }
              setDraft(null);
            },
          }}
        >
          {boxes.map((b) => (
            <rect
              key={b.id}
              x={b.x}
              y={b.y}
              width={b.w}
              height={b.h}
              rx={stroke}
              fill={b.redact ? (preview ? "#000" : "rgba(0,0,0,0.8)") : "rgba(0,0,0,0)"}
              stroke={preview ? "none" : b.redact ? "#f87171" : b.reason === "low_confidence" ? "#fbbf24" : "#34d399"}
              strokeWidth={stroke}
              strokeDasharray={b.redact ? undefined : `${stroke * 3} ${stroke * 2}`}
              className="cursor-pointer"
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => toggle(b.id)}
            />
          ))}
          {draft && (
            <rect
              x={Math.min(draft.x0, draft.x1)} y={Math.min(draft.y0, draft.y1)}
              width={Math.abs(draft.x1 - draft.x0)} height={Math.abs(draft.y1 - draft.y0)}
              fill="rgba(0,0,0,0.6)" stroke="#f87171" strokeWidth={stroke} pointerEvents="none"
            />
          )}
        </ImgCanvas>
        {progress && (
          <div className="space-y-1">
            <div className="h-1.5 overflow-hidden rounded bg-white/10"><div className="h-full bg-brand transition-all" style={{ width: `${Math.round(progress.p * 100)}%` }} /></div>
            <p className="text-xs text-white/60">{progress.label} (on this device)</p>
          </div>
        )}
        {err && <p className="text-sm text-amber-300">{err}</p>}
      </div>

      <aside className="space-y-3">
        <div className="panel space-y-2">
          <div className="flex flex-wrap gap-2">
            <button className="btn-ghost flex-1 text-xs" onClick={() => setBoxes((bs) => [...bs, ...cornerBoxes(img.width, img.height)])}>Black out 4 corners</button>
            <button className="btn-ghost flex-1 text-xs" disabled={!!progress} onClick={scan}>Re-scan text</button>
          </div>
          <p className="text-xs text-white/50">PACS / viewer screenshots keep the patient header in the corners — the corner button covers them in one tap.</p>
        </div>
        <div className="panel max-h-[45dvh] space-y-1 overflow-y-auto">
          <h2 className="mb-1 text-sm font-semibold">{redactCount} area{redactCount === 1 ? "" : "s"} to black out</h2>
          {boxes.length === 0 && !progress && <p className="text-xs text-white/50">No text found. Draw boxes over anything identifying.</p>}
          {boxes.map((b) => (
            <div key={b.id} className="flex items-center gap-2 rounded-lg px-2 py-1.5 text-xs hover:bg-white/5">
              <input type="checkbox" checked={b.redact} onChange={() => toggle(b.id)} aria-label="Black out" />
              <span className="flex-1 truncate">
                <span className={b.redact ? "text-red-300" : b.reason === "low_confidence" ? "text-amber-300" : "text-emerald-300"}>{REASON[b.reason]}</span>
                {b.text && <span className="text-white/60"> · {b.text}</span>}
              </span>
              {b.source !== "ocr" && <button className="text-white/40 hover:text-white" onClick={() => remove(b.id)} aria-label="Remove">✕</button>}
            </div>
          ))}
        </div>
        <div className="flex gap-2">
          <button className="btn-ghost" onClick={onBack}>← Crop</button>
          <button className="btn-primary flex-1" disabled={!!progress} onClick={onNext}>Check & share →</button>
        </div>
      </aside>
    </div>
  );
}
