/** Plain RGBA image (structurally compatible with browser ImageData). */
export type Img = { width: number; height: number; data: Uint8ClampedArray };

export type Point = { x: number; y: number };
/** Corners in order: top-left, top-right, bottom-right, bottom-left. */
export type Quad = [Point, Point, Point, Point];

export type BoxSource = "ocr" | "manual" | "corner";
export type BoxReason = "name_or_word" | "date" | "id_number" | "facility" | "marker" | "measurement" | "low_confidence" | "manual" | "corner";

export type RedactBox = {
  id: string;
  x: number;
  y: number;
  w: number;
  h: number;
  source: BoxSource;
  reason: BoxReason;
  text?: string;
  confidence?: number;
  /** true → painted solid black on export */
  redact: boolean;
};

export type OcrWord = { text: string; confidence: number; x0: number; y0: number; x1: number; y1: number };
