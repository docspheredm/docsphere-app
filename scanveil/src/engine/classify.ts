import type { BoxReason, OcrWord, RedactBox } from "./types";

/**
 * Default-deny: every piece of detected text is blacked out EXCEPT a short
 * allow-list of clinically meaningful markers (side, view, measurements).
 * Low-confidence specks in the middle of the anatomy are suggested but off by
 * default, so OCR noise in bone texture doesn't black out the clinical image.
 */
const MARKERS = new Set([
  "L", "R", "LT", "RT", "LEFT", "RIGHT", "AP", "PA", "LAT", "LATERAL", "OBL", "OBLIQUE",
  "AXIAL", "SAG", "SAGITTAL", "COR", "CORONAL", "WB", "STANDING", "ERECT", "SUPINE", "PRONE",
  "T1", "T2", "STIR", "PD", "FLAIR", "FS",
]);
const MEASURE = /^[<>~]?\d{1,3}([.,]\d{1,2})?\s?(mm|cm|°|deg)$|^(mm|cm)$/i;
const DATE = /\b(\d{1,2}[\/.\-]\d{1,2}[\/.\-]\d{2,4}|\d{4}[\/.\-]\d{1,2}[\/.\-]\d{1,2}|\d{1,2}[\s\-]?(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*[\s\-]?\d{2,4})\b/i;
const ID = /\d{4,}|[A-Z]{1,4}\d{3,}|\d{3,}[A-Z]{1,4}/i;
const FACILITY = /(hospital|clinic|diagnostic|imaging|radiology|centre|center|scan|labs?|health|medical|ortho|institute|pvt|ltd|llc)/i;

export function classifyText(text: string): { keep: boolean; reason: BoxReason } {
  const t = text.trim().replace(/^[^\w<>~]+|[^\w°]+$/g, "");
  if (!t) return { keep: false, reason: "low_confidence" };
  if (MARKERS.has(t.toUpperCase())) return { keep: true, reason: "marker" };
  if (MEASURE.test(t)) return { keep: true, reason: "measurement" };
  if (DATE.test(t)) return { keep: false, reason: "date" };
  if (ID.test(t)) return { keep: false, reason: "id_number" };
  if (FACILITY.test(t)) return { keep: false, reason: "facility" };
  return { keep: false, reason: "name_or_word" };
}

let seq = 0;
const nid = (p: string) => `${p}${Date.now().toString(36)}${(seq++).toString(36)}`;

/** Edge band (fraction of each dimension) where overlay text usually lives. */
const MARGIN = 0.2;

export function wordsToBoxes(words: OcrWord[], imgW: number, imgH: number): RedactBox[] {
  const boxes: RedactBox[] = [];
  for (const w of words) {
    const text = w.text.trim();
    if (!text) continue;
    const bw = w.x1 - w.x0, bh = w.y1 - w.y0;
    if (bw < 2 || bh < 3) continue;
    // Ignore absurd "words" (huge boxes are usually anatomy mis-read as text)
    if (bw > imgW * 0.9 || bh > imgH * 0.25) continue;

    const { keep, reason } = classifyText(text);
    const alnum = text.replace(/[^a-z0-9]/gi, "").length;
    const cx = (w.x0 + w.x1) / 2 / imgW, cy = (w.y0 + w.y1) / 2 / imgH;
    const inMargin = cx < MARGIN || cx > 1 - MARGIN || cy < MARGIN || cy > 1 - MARGIN;
    const weak = w.confidence < 55 || alnum < 2;

    let redact = !keep;
    let r: BoxReason = reason;
    if (!keep && weak && !inMargin) {
      redact = false; // suggestion only
      r = "low_confidence";
    }
    if (!keep && alnum === 0) continue; // pure punctuation noise

    const pad = Math.max(2, Math.round(bh * 0.25));
    boxes.push({
      id: nid("o"),
      x: Math.max(0, w.x0 - pad),
      y: Math.max(0, w.y0 - pad),
      w: Math.min(imgW, w.x1 + pad) - Math.max(0, w.x0 - pad),
      h: Math.min(imgH, w.y1 + pad) - Math.max(0, w.y0 - pad),
      source: "ocr",
      reason: r,
      text,
      confidence: Math.round(w.confidence),
      redact,
    });
  }
  return mergeLineBoxes(dedupe(boxes));
}

export function iou(a: RedactBox, b: RedactBox) {
  const x0 = Math.max(a.x, b.x), y0 = Math.max(a.y, b.y);
  const x1 = Math.min(a.x + a.w, b.x + b.w), y1 = Math.min(a.y + a.h, b.y + b.h);
  const inter = Math.max(0, x1 - x0) * Math.max(0, y1 - y0);
  return inter / (a.w * a.h + b.w * b.h - inter || 1);
}

/** Merge duplicates from multiple OCR passes (keep the more cautious decision). */
export function dedupe(boxes: RedactBox[]): RedactBox[] {
  const out: RedactBox[] = [];
  for (const b of boxes) {
    const hit = out.find((o) => iou(o, b) > 0.4);
    if (!hit) { out.push(b); continue; }
    const x0 = Math.min(hit.x, b.x), y0 = Math.min(hit.y, b.y);
    hit.w = Math.max(hit.x + hit.w, b.x + b.w) - x0;
    hit.h = Math.max(hit.y + hit.h, b.y + b.h) - y0;
    hit.x = x0; hit.y = y0;
    if (b.redact && !hit.redact) { hit.redact = true; hit.reason = b.reason; hit.text = b.text; }
  }
  return out;
}

/** Join neighbouring redact boxes on the same text line into one bar (no gaps leaking letters). */
export function mergeLineBoxes(boxes: RedactBox[]): RedactBox[] {
  const keep = boxes.filter((b) => !b.redact);
  const red = boxes.filter((b) => b.redact).sort((a, b) => a.y - b.y || a.x - b.x);
  const out: RedactBox[] = [];
  for (const b of red) {
    const prev = out.find((o) => {
      const sameLine = Math.abs(o.y + o.h / 2 - (b.y + b.h / 2)) < Math.min(o.h, b.h) * 0.5;
      const gap = b.x - (o.x + o.w);
      return sameLine && gap < Math.max(o.h, b.h) * 1.5 && gap > -o.w;
    });
    if (!prev) { out.push({ ...b }); continue; }
    const x0 = Math.min(prev.x, b.x), y0 = Math.min(prev.y, b.y);
    prev.w = Math.max(prev.x + prev.w, b.x + b.w) - x0;
    prev.h = Math.max(prev.y + prev.h, b.y + b.h) - y0;
    prev.x = x0; prev.y = y0;
    prev.text = [prev.text, b.text].filter(Boolean).join(" ");
  }
  return [...out, ...keep];
}

/** Quick "black out the four corner header blocks" used by PACS/DICOM viewer screenshots. */
export function cornerBoxes(w: number, h: number, fw = 0.3, fh = 0.12): RedactBox[] {
  const bw = Math.round(w * fw), bh = Math.round(h * fh);
  return [
    [0, 0], [w - bw, 0], [0, h - bh], [w - bw, h - bh],
  ].map(([x, y], i) => ({ id: nid(`c${i}`), x, y, w: bw, h: bh, source: "corner" as const, reason: "corner" as const, redact: true }));
}
