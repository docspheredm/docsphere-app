"use client";
import { createWorker, PSM, OEM, type Worker } from "tesseract.js";
import { relaxedSimd, simd } from "wasm-feature-detect";
import type { Img, OcrWord, RedactBox } from "./types";
import { wordsToBoxes, classifyText, dedupe, iou, mergeLineBoxes } from "./classify";
import { applyRedactions, invert } from "./redact";
import { scaleImg, imgToCanvas } from "./browser";

/**
 * On-device OCR (Tesseract, WebAssembly). Every asset is served from this
 * app's own origin (/ocr/*) — the image never leaves the device.
 */
let workerP: Promise<Worker> | null = null;

/**
 * The OCR worker's own downloads are not served by the service worker in every
 * browser, so the page (which is) fetches the engine and hands it over as an
 * in-memory blob URL. That keeps OCR working offline.
 * ("#core.js" tells tesseract.js this is a file, not a folder; blob URLs ignore the fragment.)
 */
async function coreUrl() {
  const file = await coreFile();
  try {
    const res = await fetch(file);
    if (!res.ok) throw new Error(String(res.status));
    return URL.createObjectURL(new Blob([await res.blob()], { type: "text/javascript" })) + "#core.js";
  } catch {
    return file;
  }
}

/** Same choice tesseract.js makes internally — done here so we know which file to cache for offline. */
async function coreFile() {
  const name = (await relaxedSimd()) ? "relaxedsimd-lstm" : (await simd()) ? "simd-lstm" : "lstm";
  return `/ocr/core/tesseract-core-${name}.wasm.js`;
}
let progressCb: ((p: number, status: string) => void) | null = null;

function getWorker() {
  workerP ??= (async () => {
    const w = await createWorker("eng", OEM.LSTM_ONLY, {
      workerPath: "/ocr/worker.min.js",
      corePath: await coreUrl(),
      langPath: "/ocr/lang",
      workerBlobURL: false,
      gzip: true,
      logger: (m: { progress: number; status: string }) => progressCb?.(m.progress, m.status),
    });
    await w.setParameters({ preserve_interword_spaces: "1" });
    return w;
  })();
  return workerP;
}

type TWord = { text: string; confidence: number; bbox: { x0: number; y0: number; x1: number; y1: number } };
type TData = { blocks?: { paragraphs: { lines: { words: TWord[] }[] }[] }[] | null };

type Mode = "sparse" | "page";

async function recognizeWords(img: Img, scale: number, mode: Mode = "sparse"): Promise<OcrWord[]> {
  const w = await getWorker();
  // sparse: scattered overlay labels; page: catches tightly stacked header lines sparse mode skips
  await w.setParameters({ tessedit_pageseg_mode: mode === "sparse" ? PSM.SPARSE_TEXT : PSM.AUTO });
  const scaled = scaleImg(img, scale);
  const { data } = (await w.recognize(imgToCanvas(scaled), {}, { blocks: true, text: false })) as unknown as { data: TData };
  const words = (data.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)));
  return words.map((t) => ({
    text: t.text,
    confidence: t.confidence,
    x0: t.bbox.x0 / scale,
    y0: t.bbox.y0 / scale,
    x1: t.bbox.x1 / scale,
    y1: t.bbox.y1 / scale,
  }));
}

function ocrScale(img: Img) {
  // aim for ~2400px on the long side: small overlay text needs pixels
  return Math.max(0.6, Math.min(2.5, 2400 / Math.max(img.width, img.height)));
}

/**
 * Multi-pass detection, merged:
 *  1. sparse mode  2. page mode  3. inverted sparse (white-on-black overlays)
 *  4. verification: black out what was found, read again, add anything new
 *     (text hidden next to other text often only surfaces once neighbours are gone).
 */
export async function detectText(img: Img, onProgress?: (p: number, label: string) => void): Promise<RedactBox[]> {
  const s = ocrScale(img);
  const passes: [Img, Mode][] = [[img, "sparse"], [img, "page"], [invert(img), "sparse"]];
  const total = passes.length + 1;
  const words: OcrWord[] = [];
  for (let i = 0; i < passes.length; i++) {
    progressCb = (p) => onProgress?.((i + p) / total, `Reading text (pass ${i + 1} of ${total})…`);
    words.push(...(await recognizeWords(passes[i][0], s, passes[i][1])));
  }
  let boxes = wordsToBoxes(words, img.width, img.height);

  progressCb = (p) => onProgress?.((passes.length + p) / total, `Double-checking (pass ${total} of ${total})…`);
  const verify = await recognizeWords(applyRedactions(img, boxes), s, "page");
  const extra = wordsToBoxes(verify, img.width, img.height).filter((b) => !boxes.some((o) => o.redact && iou(o, b) > 0.2));
  if (extra.length) boxes = mergeLineBoxes(dedupe([...boxes, ...extra]));

  progressCb = null;
  onProgress?.(1, "Done");
  return boxes;
}

/**
 * Safety net after redaction: re-read the FINAL image and report any confident,
 * non-marker text that is still visible.
 */
export async function residualText(finalImg: Img): Promise<{ text: string; x: number; y: number; w: number; h: number }[]> {
  const s = ocrScale(finalImg);
  const words = [
    ...(await recognizeWords(finalImg, s, "page")),
    ...(await recognizeWords(finalImg, s, "sparse")),
    ...(await recognizeWords(invert(finalImg), s, "sparse")),
  ];
  const seen = new Set<string>();
  return words
    .filter((w) => w.confidence >= 65 && w.text.replace(/[^a-z0-9]/gi, "").length >= 3 && !classifyText(w.text).keep)
    .filter((w) => {
      const k = `${Math.round(w.x0 / 20)}:${Math.round(w.y0 / 20)}`;
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    })
    .map((w) => ({ text: w.text, x: w.x0, y: w.y0, w: w.x1 - w.x0, h: w.y1 - w.y0 }));
}

/** Load the OCR engine in the background so the first scan is quick and the app works offline afterwards. */
export async function warmUpOcr() {
  // Make sure the service worker controls the page first, so these fetches get cached.
  if ("serviceWorker" in navigator && navigator.serviceWorker.getRegistration && (await navigator.serviceWorker.getRegistration())) {
    if (!navigator.serviceWorker.controller) {
      await new Promise<void>((res) => {
        navigator.serviceWorker.addEventListener("controllerchange", () => res(), { once: true });
        setTimeout(res, 15000);
      });
    }
  }
  await fetch(await coreFile()).catch(() => undefined);
  await getWorker();
}

export async function terminateOcr() {
  if (workerP) (await workerP).terminate();
  workerP = null;
}
