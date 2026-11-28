"use client";
import { useEffect, useRef, useState } from "react";
import { BRAND } from "@/brand";

export function PickStep({ onFile, busy }: { onFile: (f: Blob) => void; busy: boolean }) {
  const cam = useRef<HTMLInputElement>(null);
  const pick = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState(false);

  // Warm up the on-device OCR engine while the user picks a photo.
  useEffect(() => {
    const id = setTimeout(() => import("@/engine/ocr").then((m) => m.warmUpOcr()).catch(() => {}), 1500);
    return () => clearTimeout(id);
  }, []);

  // Desktop: paste a screenshot straight in
  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const f = [...(e.clipboardData?.files ?? [])].find((x) => x.type.startsWith("image/"));
      if (f) onFile(f);
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [onFile]);

  return (
    <div
      className={`panel space-y-6 py-10 text-center ${drag ? "ring-2 ring-brand" : ""}`}
      onDragOver={(e) => { e.preventDefault(); setDrag(true); }}
      onDragLeave={() => setDrag(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDrag(false);
        const f = [...e.dataTransfer.files].find((x) => x.type.startsWith("image/"));
        if (f) onFile(f);
      }}
    >
      <div className="space-y-2">
        <h1 className="text-2xl font-semibold sm:text-3xl">{BRAND.tagline}</h1>
        <p className="mx-auto max-w-xl text-sm text-white/70">
          Crop the X-ray, black out names, IDs and dates, and strip hidden photo data before you post to Instagram, LinkedIn or WhatsApp.
        </p>
      </div>
      <div className="mx-auto grid max-w-md gap-3 sm:grid-cols-2">
        <button className="btn-primary py-4 text-base" disabled={busy} onClick={() => cam.current?.click()}>📷 Take photo</button>
        <button className="btn-ghost py-4 text-base" disabled={busy} onClick={() => pick.current?.click()}>🖼️ Choose image</button>
      </div>
      <p className="text-xs text-white/50">or drop / paste an image here</p>
      <input ref={cam} type="file" accept="image/*" capture="environment" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
      <input ref={pick} type="file" accept="image/*" hidden onChange={(e) => e.target.files?.[0] && onFile(e.target.files[0])} />
      <div className="mx-auto flex max-w-xl flex-wrap justify-center gap-2 text-xs text-white/70">
        <span className="rounded-full bg-emerald-500/15 px-3 py-1 text-emerald-200">🔒 Never uploaded — runs on this device</span>
        <span className="rounded-full bg-white/10 px-3 py-1">✈️ Works in airplane mode</span>
        <span className="rounded-full bg-white/10 px-3 py-1">🧾 Strips GPS & camera data</span>
      </div>
      {busy && <p className="text-sm text-white/60">Opening…</p>}
    </div>
  );
}
