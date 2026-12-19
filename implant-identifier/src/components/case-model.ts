import type { Calibration, ComponentKind, Fixation, Img, Joint, Point, Roi, Side, View } from "@/engine";

export type Procedure = "tha" | "revision_tha" | "hemi" | "tka" | "revision_tka" | "uka";
export type FilmKey = "baseline" | "current";

export const PROCEDURES: { id: Procedure; joint: Joint; label: string }[] = [
  { id: "tha", joint: "hip", label: "Total hip arthroplasty" },
  { id: "revision_tha", joint: "hip", label: "Revision total hip arthroplasty" },
  { id: "hemi", joint: "hip", label: "Hemiarthroplasty (unipolar / bipolar)" },
  { id: "tka", joint: "knee", label: "Total knee arthroplasty" },
  { id: "revision_tka", joint: "knee", label: "Revision total knee arthroplasty" },
  { id: "uka", joint: "knee", label: "Unicondylar knee arthroplasty" },
];

export const COMPONENT_LABEL: Record<ComponentKind, string> = {
  femoral_stem: "Femoral stem",
  acetabular_cup: "Acetabular cup",
  tibial: "Tibial component",
  femoral_knee: "Femoral component",
  patella: "Patellar component",
};

export const VIEW_LABEL: Record<View, string> = { ap: "AP", lateral: "Lateral", skyline: "Patella skyline" };

export type CaseSetup = {
  procedure: Procedure;
  side: Side;
  patellaResurfaced: boolean;
  fixation: Partial<Record<ComponentKind, Fixation>>;
  /** lateral views: which side of the image the patient's front faces */
  anteriorOnImage: "left" | "right";
};

export function jointOf(p: Procedure): Joint {
  return PROCEDURES.find((x) => x.id === p)!.joint;
}

export function componentsFor(s: CaseSetup): ComponentKind[] {
  switch (s.procedure) {
    case "tha":
    case "revision_tha": return ["femoral_stem", "acetabular_cup"];
    case "hemi": return ["femoral_stem"];
    case "uka": return ["tibial", "femoral_knee"];
    default: return s.patellaResurfaced ? ["tibial", "femoral_knee", "patella"] : ["tibial", "femoral_knee"];
  }
}

/** Views the case needs (hip: AP pelvis / hip AP + lateral; knee: AP + lateral, + skyline when the patella is resurfaced). */
export function viewsFor(s: CaseSetup): View[] {
  if (jointOf(s.procedure) === "hip") return ["ap", "lateral"];
  return s.patellaResurfaced && s.procedure !== "uka" ? ["ap", "lateral", "skyline"] : ["ap", "lateral"];
}

export function componentsInView(s: CaseSetup, v: View): ComponentKind[] {
  const all = componentsFor(s);
  if (v === "skyline") return all.filter((c) => c === "patella");
  return all.filter((c) => c !== "patella");
}

/** AP-film landmarks used to measure migration. */
export function landmarkSpec(kind: ComponentKind): { count: number; hint: string } | null {
  if (kind === "femoral_stem") return { count: 1, hint: "Tap the tip of the greater trochanter (or the lesser trochanter), the same point on both films" };
  if (kind === "acetabular_cup") return { count: 2, hint: "Tap the teardrop on this side, then the teardrop on the other side" };
  if (kind === "tibial") return { count: 1, hint: "Tap a fixed bony point below the tray (e.g. tip of the fibular head), the same point on both films" };
  return null;
}

export type Marks = {
  seed?: Point;
  anchor?: Point;
  roi?: Roi;
  rim?: Point[];
  landmarks: Point[];
  threshold?: number;
};

export type FilmState = {
  img: Img;
  fileName: string;
  date: string;
  scale: Point[];
  lengthMm: number;
  magnification: number;
  /** optional: a known implant size (cup outer diameter / tibial tray width), mm */
  knownSizeMm?: number;
  marks: Partial<Record<ComponentKind, Marks>>;
};

export function calibrationOf(f: FilmState): Calibration {
  return f.scale.length === 2 && f.lengthMm > 0
    ? { mode: "scale", a: f.scale[0], b: f.scale[1], lengthMm: f.lengthMm, magnification: f.magnification || 1 }
    : { mode: "none" };
}
