/** Plain RGBA image (structurally compatible with browser ImageData). */
export type Img = { width: number; height: number; data: Uint8ClampedArray };

export type Point = { x: number; y: number };

export type Joint = "hip" | "knee";
/**
 * Which component is being assessed on this pair of films.
 * femoral_stem covers primary, revision (long) stems and hemiarthroplasty stems;
 * tibial covers total and unicondylar tibial components.
 */
export type ComponentKind = "femoral_stem" | "acetabular_cup" | "tibial" | "femoral_knee" | "patella";
export type View = "ap" | "lateral" | "skyline";
/** Per-film orientation facts the zone layout needs. */
export type FilmSetup = {
  view: View;
  side: Side;
  /** lateral views only: which edge of the image the patient's front faces */
  anteriorOnImage?: "left" | "right";
};
export type Fixation = "cemented" | "uncemented";
/** Patient side. Films are assumed to be displayed in the standard way (patient's right on the viewer's left). */
export type Side = "left" | "right";

/**
 * How pixels become millimetres on one film.
 * - "scale": the user draws a line over a scale bar / calibration marker of known length.
 *   `magnification` divides the result: use the film's magnification factor (e.g. 1.15) when the
 *   reference sits at the detector (a printed scale bar), or 1 when it sits at bone level
 *   (e.g. a calibration ball placed next to the hip).
 * - "none": no scale; results are reported relative to the implant's own size.
 */
export type Calibration =
  | { mode: "none" }
  | { mode: "scale"; a: Point; b: Point; lengthMm: number; magnification: number };

export type Mask = {
  width: number;
  height: number;
  /** 1 = implant (metal) pixel */
  data: Uint8Array;
  count: number;
  bbox: { x0: number; y0: number; x1: number; y1: number };
  /** enclosed holes in the metal (fenestrations, screw holes) */
  holes: number;
  /** gray level used to separate metal from bone */
  threshold: number;
};

/** One ray from the implant edge outwards, where the bone–implant interface is examined. */
export type RaySpec = {
  zone: string;
  origin: Point;
  dir: Point;
  /** true: the bone lies between origin and implant, so measure where the ray first meets metal, looking back */
  entry?: boolean;
};

export type RayResult = RaySpec & {
  /** implant edge where the ray leaves the metal */
  edge: Point | null;
  /** lucent band width in pixels (0 = no lucency) */
  widthPx: number;
  /** false when the ray runs into soft tissue instead of bone, or never meets the implant edge */
  valid: boolean;
  reason?: "no_edge" | "no_bone";
};

export type ZoneResult = {
  zone: string;
  rays: number;
  validRays: number;
  /** share of valid rays that show a lucent band (0–1) */
  coverage: number;
  /** a lucent line is counted in the zone when at least half of its valid rays show one */
  lucent: boolean;
  /** median width of the lucent rays, px */
  widthPx: number;
  widthMm: number | null;
};

/** Geometry of the component needed for zones, migration and scale matching between films. */
export type Geometry =
  | { kind: "femoral_stem"; axisOrigin: Point; axisDir: Point; tStart: number; tEnd: number; halfWidth: number; shoulder: Point; tip: Point; sizePx: number }
  | { kind: "acetabular_cup"; center: Point; radius: number; dome: Point; sizePx: number; rim?: [Point, Point] }
  | { kind: "tibial"; trayTop: number; trayBottom: number; trayX0: number; trayX1: number; center: Point; sizePx: number }
  | { kind: "generic"; center: Point; sizePx: number };

export type FilmAnalysis = {
  mask: Mask;
  geometry: Geometry;
  rays: RayResult[];
  zones: ZoneResult[];
  mmPerPx: number | null;
};
