"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import { detectFilm, warpQuad, type Img, type Quad, type RedactBox } from "@/engine";
import { fileToImg } from "@/engine/browser";
import { PickStep } from "./pick-step";
import { CropStep } from "./crop-step";
import { ReviewStep } from "./review-step";
import { ExportStep } from "./export-step";

type Step = "pick" | "crop" | "review" | "export";

const STEPS: { id: Step; label: string }[] = [
  { id: "pick", label: "Photo" },
  { id: "crop", label: "Crop" },
  { id: "review", label: "Redact" },
  { id: "export", label: "Check & share" },
];

/**
 * All image data lives only in this component's memory. Nothing is uploaded,
 * written to storage, or cached. "Start over" drops every reference.
 */
export function Studio() {
  const [step, setStep] = useState<Step>("pick");
  const [source, setSource] = useState<Img | null>(null);
  const [quad, setQuad] = useState<Quad | null>(null);
  const [autoQuad, setAutoQuad] = useState(false);
  const [working, setWorking] = useState<Img | null>(null);
  const [boxes, setBoxes] = useState<RedactBox[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const scanned = useRef(false);

  const reset = useCallback(() => {
    setStep("pick");
    setSource(null);
    setQuad(null);
    setWorking(null);
    setBoxes([]);
    setError(null);
    scanned.current = false;
  }, []);

  const load = useCallback(async (file: Blob) => {
    setError(null);
    setBusy(true);
    try {
      const img = await fileToImg(file);
      const film = detectFilm(img);
      setSource(img);
      setQuad(film?.quad ?? fullQuad(img));
      setAutoQuad(Boolean(film));
      setBoxes([]);
      scanned.current = false;
      setStep("crop");
    } catch {
      setError("This photo couldn't be opened. HEIC photos from iPhone open in Safari; elsewhere, use JPEG or PNG.");
    } finally {
      setBusy(false);
    }
  }, []);

  // Android share target hand-off from the service worker
  useEffect(() => {
    if (!new URLSearchParams(location.search).has("shared")) return;
    history.replaceState(null, "", "/");
    const onMsg = (e: MessageEvent) => {
      if (e.data?.type === "SHARED_FILE") {
        if (e.data.file) void load(e.data.file);
        else setError("The shared photo was lost — please share it again.");
      }
    };
    navigator.serviceWorker?.addEventListener("message", onMsg);
    navigator.serviceWorker?.ready.then((r) => r.active?.postMessage("GET_SHARED"));
    return () => navigator.serviceWorker?.removeEventListener("message", onMsg);
  }, [load]);

  function applyCrop(q: Quad | null) {
    if (!source) return;
    setBusy(true);
    // let the spinner paint before the (synchronous) warp
    setTimeout(() => {
      const img = q ? warpQuad(source, q, 3200) : source;
      setWorking(img);
      setBoxes([]);
      scanned.current = false;
      setStep("review");
      setBusy(false);
    }, 30);
  }

  const idx = STEPS.findIndex((s) => s.id === step);

  return (
    <div className="mx-auto w-full max-w-5xl px-4 pb-10">
      <ol className="mb-4 flex items-center gap-2 text-xs">
        {STEPS.map((s, i) => (
          <li key={s.id} className={`flex items-center gap-2 ${i <= idx ? "text-white" : "text-white/40"}`}>
            <span className={`grid h-6 w-6 place-items-center rounded-full text-[11px] font-semibold ${i < idx ? "bg-brand" : i === idx ? "bg-white text-black" : "bg-white/10"}`}>{i + 1}</span>
            <span className="hidden sm:inline">{s.label}</span>
            {i < STEPS.length - 1 && <span className="h-px w-4 bg-white/20 sm:w-8" />}
          </li>
        ))}
        {step !== "pick" && (
          <li className="ml-auto">
            <button className="text-white/60 underline" onClick={reset}>Start over</button>
          </li>
        )}
      </ol>

      {error && <p className="mb-3 rounded-xl bg-red-500/15 p-3 text-sm text-red-200">{error}</p>}

      {step === "pick" && <PickStep onFile={load} busy={busy} />}
      {step === "crop" && source && quad && (
        <CropStep img={source} quad={quad} auto={autoQuad} busy={busy} onChange={setQuad} onAuto={() => {
          const f = detectFilm(source);
          setQuad(f?.quad ?? fullQuad(source));
          setAutoQuad(Boolean(f));
        }} onApply={() => applyCrop(quad)} onSkip={() => applyCrop(null)} />
      )}
      {step === "review" && working && (
        <ReviewStep img={working} boxes={boxes} setBoxes={setBoxes} scannedRef={scanned} onBack={() => setStep("crop")} onNext={() => setStep("export")} />
      )}
      {step === "export" && working && (
        <ExportStep img={working} boxes={boxes} onBack={() => setStep("review")} onDone={reset} />
      )}
    </div>
  );
}

function fullQuad(img: Img): Quad {
  const w = img.width - 1, h = img.height - 1;
  return [{ x: 0, y: 0 }, { x: w, y: 0 }, { x: w, y: h }, { x: 0, y: h }];
}
