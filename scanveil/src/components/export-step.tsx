"use client";
import { useEffect, useMemo, useState } from "react";
import { BRAND } from "@/brand";
import { applyRedactions, findMetadata, type Img, type RedactBox } from "@/engine";
import { encode, withBadge } from "@/engine/browser";
import { ImgCanvas } from "./img-canvas";

type Residual = { text: string; x: number; y: number; w: number; h: number };

export function ExportStep({ img, boxes, onBack, onDone }: { img: Img; boxes: RedactBox[]; onBack: () => void; onDone: () => void }) {
  const [badge, setBadge] = useState(true);
  const [format, setFormat] = useState<"image/jpeg" | "image/png">("image/jpeg");
  const redacted = useMemo(() => applyRedactions(img, boxes), [img, boxes]);
  const final = useMemo(() => (badge ? withBadge(redacted, BRAND.badge) : redacted), [redacted, badge]);
  const [residual, setResidual] = useState<Residual[] | null>(null);
  const [checkFailed, setCheckFailed] = useState(false);
  const [checking, setChecking] = useState(true);
  const [confirmed, setConfirmed] = useState(false);
  const [file, setFile] = useState<{ blob: Blob; url: string; meta: string[] } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);

  // Safety net: re-read the cleaned image for any text still visible.
  useEffect(() => {
    let alive = true;
    import("@/engine/ocr")
      .then(({ residualText }) => residualText(redacted))
      .then((r) => alive && setResidual(r))
      .catch(() => { if (alive) { setResidual([]); setCheckFailed(true); } })
      .finally(() => alive && setChecking(false));
    return () => { alive = false; };
  }, [redacted]);

  useEffect(() => {
    let url = "";
    let alive = true;
    encode(final, format).then(async (blob) => {
      const meta = findMetadata(new Uint8Array(await blob.arrayBuffer())).filter((m) => m !== "icc");
      url = URL.createObjectURL(blob);
      if (alive) setFile({ blob, url, meta });
    });
    return () => { alive = false; if (url) URL.revokeObjectURL(url); };
  }, [final, format]);

  // Generic file name — the original name may contain the patient's name.
  const [stem] = useState(() => `deidentified-${crypto.randomUUID().slice(0, 8)}`);
  const name = `${stem}.${format === "image/png" ? "png" : "jpg"}`;
  const canShare = typeof navigator !== "undefined" && !!navigator.canShare && file && navigator.canShare({ files: [new File([file.blob], name, { type: format })] });
  const ready = !!file && confirmed && !checking;
  const stroke = Math.max(img.width, img.height) * 0.004;

  async function share() {
    if (!file) return;
    try {
      await navigator.share({ files: [new File([file.blob], name, { type: format })] });
    } catch { /* user cancelled */ }
  }
  async function copy() {
    if (!file) return;
    try {
      const png = format === "image/png" ? file.blob : await encode(final, "image/png");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": png })]);
      setMsg("Copied — paste it into your post.");
    } catch {
      setMsg("Copy isn't supported in this browser — use Save instead.");
    }
  }

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_300px]">
      <ImgCanvas img={final}>
        {(residual ?? []).map((r, i) => (
          <rect key={i} x={r.x - stroke * 2} y={r.y - stroke * 2} width={r.w + stroke * 4} height={r.h + stroke * 4} fill="none" stroke="#fbbf24" strokeWidth={stroke} />
        ))}
      </ImgCanvas>
      <aside className="space-y-3">
        <div className="panel space-y-2 text-sm">
          <h2 className="font-semibold">Safety check</h2>
          <Row ok={!checking && !checkFailed && (residual?.length ?? 0) === 0} warn={checkFailed || (residual?.length ?? 0) > 0} pending={checking}>
            {checking
              ? "Re-reading the cleaned image…"
              : checkFailed
                ? "Automatic text check couldn't run on this device — check the image carefully yourself"
                : residual && residual.length > 0
                  ? `${residual.length} bit${residual.length > 1 ? "s" : ""} of text still visible (outlined)`
                  : "No readable text left"}
          </Row>
          <Row ok={!!file && file.meta.length === 0} pending={!file}>
            {file ? (file.meta.length === 0 ? "No hidden data (GPS, camera, dates)" : `Hidden data found: ${file.meta.join(", ")}`) : "Building file…"}
          </Row>
          <Row ok>Processed on this device — nothing uploaded</Row>
          {residual && residual.length > 0 && (
            <button className="btn-ghost w-full text-xs" onClick={onBack}>← Go back and cover them</button>
          )}
        </div>
        <div className="panel space-y-2 text-sm">
          <label className="flex items-center gap-2"><input type="checkbox" checked={badge} onChange={(e) => setBadge(e.target.checked)} /> Add “{BRAND.badge}” mark</label>
          <label className="flex items-center gap-2">
            Format
            <select className="rounded-lg bg-white/10 px-2 py-1" value={format} onChange={(e) => setFormat(e.target.value as typeof format)}>
              <option value="image/jpeg">JPEG (smaller)</option>
              <option value="image/png">PNG (lossless)</option>
            </select>
          </label>
        </div>
        <label className="panel flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={confirmed} onChange={(e) => setConfirmed(e.target.checked)} />
          <span>I&apos;ve looked at the whole image: no name, ID, date, face, tattoo or other identifying detail is visible.</span>
        </label>
        <div className="grid gap-2">
          {canShare && <button className="btn-primary" disabled={!ready} onClick={share}>Share…</button>}
          <a
            className={`btn-${canShare ? "ghost" : "primary"} ${ready ? "" : "pointer-events-none opacity-40"}`}
            href={file?.url}
            download={name}
            aria-disabled={!ready}
          >
            Save image
          </a>
          <button className="btn-ghost" disabled={!ready} onClick={copy}>Copy to clipboard</button>
          {msg && <p className="text-xs text-white/60">{msg}</p>}
          <div className="flex gap-2 pt-2">
            <button className="btn-ghost flex-1" onClick={onBack}>← Edit</button>
            <button className="btn-ghost flex-1" onClick={onDone}>New image</button>
          </div>
        </div>
      </aside>
    </div>
  );
}

function Row({ ok, warn, pending, children }: { ok?: boolean; warn?: boolean; pending?: boolean; children: React.ReactNode }) {
  const icon = pending ? "⏳" : warn ? "⚠️" : ok ? "✅" : "❌";
  return <div className={`flex gap-2 ${warn ? "text-amber-200" : "text-white/80"}`}><span>{icon}</span><span>{children}</span></div>;
}
