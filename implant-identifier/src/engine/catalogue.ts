/**
 * Catalogue of common hip and knee implant designs and the radiographic features that set them apart.
 *
 * Rules for this file:
 * - Every feature names the design fact it rests on (`basis`) and the source(s) that state that fact.
 * - `verification` says how well that fact is sourced:
 *     "primary"    – manufacturer document, regulator record or peer-reviewed paper states it;
 *     "secondary"  – a distributor, aggregator or competitor document states it;
 *     "unverified" – not yet backed by a source we have read; listed so the gap is visible.
 *   Sources were checked on 2026-12-19 against search excerpts of the documents, not the full text.
 *   Before this ships, each "primary" fact needs a full-document check (see docs/implant-recognition-plan.md).
 * - `expect` is the silhouette category we expect on an AP film. Turning a design fact
 *   ("double-tapered") into a silhouette category ("strong taper") is DocSphere's inference,
 *   to be calibrated on the labelled reference library; it is never presented as the manufacturer's claim.
 * - Nothing here identifies an implant. The report says "design consistent with" and always asks the
 *   surgeon to confirm the make and model from the operation note or implant sticker.
 */

export type ComponentClass =
  | "hip_stem" // primary and revision THA stems (also used with modular bipolar / unipolar heads)
  | "hemi_stem" // monoblock hemiarthroplasty stems
  | "cup"
  | "tka_tibial"
  | "tka_femoral"
  | "uka_tibial"
  | "uka_femoral";

/** Features the engine can read from the segmented metal on an AP film, and their categories. */
export type FeatureValues = {
  /** proximal ÷ distal stem width: strong > 1.7, moderate 1.3–1.7, parallel < 1.3 */
  stemTaper: "strong" | "moderate" | "parallel";
  /** shoulder to tip: short < 110 mm, standard 110–190 mm, long > 190 mm (or length/width ratio without a scale) */
  stemLength: "short" | "standard" | "long";
  /** windows through the stem */
  fenestrations: "none" | "present";
  /** holes seen through the shell (screw holes and the apical hole) */
  shellHoles: "0" | "1-3" | "4+";
  /** keel depth below the tray ÷ tray width: pegs < 0.25, keel 0.25–0.9, long_stem > 0.9 */
  keelDepth: "pegs" | "keel" | "long_stem";
  /** keel width near its tip ÷ width just under the tray: tapered < 0.6, else parallel */
  keelShape: "tapered" | "parallel";
  /** keel centre relative to tray centre, towards the medial side: medialized > 4 % of tray width */
  keelPosition: "central" | "medialized";
};
export type MeasurableKey = keyof FeatureValues;
/** Features recorded for the catalogue and the future classifier, not yet read from the film. */
export type CatalogueOnlyKey = "femoralRadius" | "anteriorFlange" | "bearing" | "surface" | "crossSection" | "collar";
export type FeatureKey = MeasurableKey | CatalogueOnlyKey;

export type Verification = "primary" | "secondary" | "unverified";

export type Feature = {
  key: FeatureKey;
  /** silhouette categories consistent with the design (measurable keys only) */
  expect?: string[];
  /** the design fact, in words */
  basis: string;
  sources: SourceId[];
  verification: Verification;
};

export type CatalogueEntry = {
  id: string;
  name: string;
  manufacturer: string;
  component: ComponentClass;
  fixation: "cemented" | "uncemented" | "either";
  features: Feature[];
  notes?: string;
};

export type Source = { title: string; kind: "manufacturer" | "paper" | "regulator" | "secondary"; ref: string };

export const SOURCES = {
  // ── Implant identification literature ──
  karnutaHip2021: { kind: "paper", title: "Karnuta JM et al. Artificial intelligence to identify arthroplasty implants from radiographs of the hip. J Arthroplasty 2021;36:S290–S294", ref: "doi:10.1016/j.arth.2020.11.015" },
  karnutaKnee2021: { kind: "paper", title: "Karnuta JM et al. Artificial intelligence to identify arthroplasty implants from radiographs of the knee. J Arthroplasty 2021;36:935–940", ref: "doi:10.1016/j.arth.2020.10.021" },
  karnutaHip2023: { kind: "paper", title: "Karnuta JM et al. AI for automated implant identification in total hip arthroplasty: multicenter external validation. J Arthroplasty 2023", ref: "doi:10.1016/j.arth.2022.03.002" },
  karnutaKnee2023: { kind: "paper", title: "Karnuta JM et al. AI for automated implant identification in knee arthroplasty: multicenter external validation. J Arthroplasty 2023", ref: "doi:10.1016/j.arth.2023.03.039" },
  klemt2022: { kind: "paper", title: "Klemt C et al. The ability of deep learning models to identify total hip and knee arthroplasty implant design from plain radiographs. JAAOS 2022;30:409–415", ref: "doi:10.5435/JAAOS-D-21-00771" },
  patel2021: { kind: "paper", title: "Patel R et al. Automated identification of orthopedic implants on radiographs using deep learning. Radiol Artif Intell 2021;3:e200183 (code and radiographs released)", ref: "doi:10.1148/ryai.2021200183" },
  borjali2021: { kind: "paper", title: "Borjali A et al. Comparing a deep CNN with orthopedic surgeons on identification of total hip prosthesis design from plain radiographs. Med Phys 2021;48:2327–2336", ref: "doi:10.1002/mp.14705" },
  yi2020: { kind: "paper", title: "Yi PH et al. Automated detection & classification of knee arthroplasty using deep learning. Knee 2020;27:535–542", ref: "doi:10.1016/j.knee.2019.11.020" },
  mulford2025: { kind: "paper", title: "Mulford KL et al. TKA-AID: an uncertainty-aware deep learning classifier to identify total knee arthroplasty implants. J Arthroplasty 2025", ref: "doi:10.1016/j.arth.2025.01.019" },
  gong2022: { kind: "paper", title: "Gong Z et al. Automated identification of hip arthroplasty implants using artificial intelligence. Sci Rep 2022;12:12179", ref: "doi:10.1038/s41598-022-16534-3" },
  // ── Design classifications ──
  hegde2024: { kind: "paper", title: "Hegde V et al. Cemented stem design in THA: fixation philosophies, biomechanics, and an updated classification (taper-slip IA anatomic / IB double-taper / IC triple-taper; composite beam II). JAAOS 2024", ref: "doi:10.5435/JAAOS-D-23-00914" },
  khanuja2011: { kind: "paper", title: "Khanuja HS et al. Cementless femoral fixation in total hip arthroplasty (geometric stem classification). JBJS Am 2011;93:500–509", ref: "doi:10.2106/JBJS.J.00774" },
  // ── Hip stems ──
  exeter: { kind: "manufacturer", title: "Stryker. Exeter hip stem — product page (polished, collarless, double-tapered)", ref: "https://www.stryker.com/gb/en/joint-replacement/products/exeter.html" },
  corail: { kind: "manufacturer", title: "DePuy Synthes. CORAIL Hip System design rationale (fully HA-coated; quadrangular cross-section; vertical and horizontal grooves)", ref: "https://www.jnjmedtech.com/system/files/pdf/143211-200611%20CORAIL%20Hip%20System%20Design%20Rationale%20%281%29.pdf" },
  taperloc: { kind: "manufacturer", title: "Zimmer Biomet. Taperloc Complete Hip System design rationale (flat tapered wedge; reduced distal geometry)", ref: "https://www.zimmerbiomet.com/content/dam/zb-corporate/en/products/specialties/hip/taperloc-complete-femoral-hip-stem/1459.1-GLBL-en%20Taperloc%20Complete%20Hip%20System%20Design%20Rationale-digital.pdf" },
  accolade: { kind: "manufacturer", title: "Stryker. Accolade II — product page (morphometric tapered wedge; shortened stem length)", ref: "https://www.stryker.com/gb/en/joint-replacement/products/accolade-ii/index-eu.html" },
  summit: { kind: "secondary", title: "Distributor page: SUMMIT Tapered Hip System (DePuy) — cemented and cementless tapered stems", ref: "https://www.pei.ie/products/summit-r-tapered-hip-system" },
  cstem510k: { kind: "regulator", title: "FDA 510(k) summary, C-Stem AMT (DePuy): collarless, triple-tapered, polished, cemented (via Innolitics mirror; confirm K-number on accessdata.fda.gov)", ref: "https://fda.innolitics.com/device/K220216" },
  cptMhra: { kind: "regulator", title: "MHRA Device Safety Information DSI/2024/007: CPT Hip System femoral stem 12/14 neck taper — periprosthetic fracture risk", ref: "https://www.gov.uk/drug-device-alerts/cpt-hip-system-femoral-stem-12-slash-14-neck-taper-increased-risk-of-postoperative-periprosthetic-femoral-fracture-dsi-slash-2024-slash-007" },
  wagner: { kind: "manufacturer", title: "Zimmer Biomet. Wagner SL Revision hip system brochure (2° cone, round cross-section, eight longitudinal ribs)", ref: "https://www.zimmerbiomet.com/content/dam/zb-corporate/en/products/specialties/hip/wagner-sl-revision-hip-system/2435.1-GLBL-en_Wagner%20Brochure-FINAL-v3.pdf" },
  hemiMeta: { kind: "paper", title: "Cemented Thompson vs uncemented Austin Moore hemiarthroplasty: meta-analysis (Austin Moore: monobloc, cementless, collared, perforated stem)", ref: "https://www.ncbi.nlm.nih.gov/pmc/articles/PMC6753858/" },
  hemiTypes: { kind: "secondary", title: "Wheeless' Textbook of Orthopaedics — Types of hemiarthroplasty stems", ref: "https://www.wheelessonline.com/joints/types-of-hemiarthroplasty-stems/" },
  // ── Cups ──
  trident: { kind: "manufacturer", title: "Stryker. Trident acetabular system — product page (solidback; clusterhole 3 holes 42–50 mm, 5 holes 52–74 mm; multihole 8/10/12 holes)", ref: "https://www.stryker.com/us/en/joint-replacement/products/trident.html" },
  pinnacle: { kind: "secondary", title: "Which Medical Device: Pinnacle Acetabular Cup System (100: introducer hole only; 300: three spikes; Sector: 3 holes; Multihole)", ref: "https://whichmedicaldevice.com/by-manufacturer/86/254/view-news" },
  // ── Knees ──
  triathlonProtocol: { kind: "regulator", title: "ClinicalTrials.gov NCT02525562 protocol: Triathlon primary cemented tibial baseplate with central delta keel", ref: "https://cdn.clinicaltrials.gov/large-docs/62/NCT02525562/Prot_SAP_000.pdf" },
  triathlonRevision: { kind: "manufacturer", title: "Stryker. Triathlon Revision — product page (revision baseplate keel shorter in sizes 4–7)", ref: "https://www.stryker.com/us/en/joint-replacement/products/Triathlon_Revision.html" },
  persona: { kind: "manufacturer", title: "Zimmer Biomet. Persona OsseoTi Keel Tibia design rationale (anatomic tibia; keel medialized to sit central to the diaphysis)", ref: "https://www.zimmerbiomet.com/content/dam/zb-corporate/en/products/specialties/knee/persona-osseo-ti-keel-tibia/3834.2-US-en-Persona-OsseoTi-Keel-Tibia-Design-Rationale_FINAL.pdf" },
  attuneCompetitor: { kind: "secondary", title: "Competitor analysis document describing ATTUNE tibia as 10 symmetric sizes (not a DePuy source)", ref: "https://www.scribd.com/document/639107256/Attune-Competitive-Analysis" },
  nexgenLegacy: { kind: "manufacturer", title: "Zimmer NexGen Legacy surgical technique (stemmed tibial base plates: keeled, fluted, A/P wedge), hosted on a public procurement site", ref: "https://storage.mtender.gov.md/get/1a7ae6c6-a72d-42fd-bfca-c4ef55a2ef2c-1656621709710" },
  oxfordXray: { kind: "manufacturer", title: "Zimmer Biomet. Oxford Partial Knee X-ray guide", ref: "https://www.zimmerbiomet.com/content/dam/zb-corporate/en/products/specialties/knee/oxford-cementless-partial-knee-replacement/0224.1-GLBL-en-oxford-x-ray-guide.pdf" },
  lcsGudid: { kind: "regulator", title: "FDA GUDID: Sigma LCS Complete Porocoat tibial tray, rotating platform, cone and keel variants, sizes 2–7", ref: "https://accessgudid.nlm.nih.gov/devices/10603295025672" },
  lcsDuofix: { kind: "paper", title: "J Knee Surg micromotion study: LCS Complete Duofix Porocoat tibial tray, central stem without auxiliary pegs, rotating platform bearing", ref: "doi:10.1055/s-0039-1694055" },
  bpRotating: { kind: "paper", title: "Buechel FF, Pappas MJ. 31-year evolution of the rotating-platform total knee replacement (ASTM STP 1531): bearing rotation limited by a stop pin on the tibial component", ref: "https://store.astm.org/stp153120120003.html" },
  bpGudid: { kind: "regulator", title: "FDA GUDID: B-P Total Knee System tibial platform components (Endotec), cemented and BioCoat porous variants", ref: "https://accessgudid.nlm.nih.gov/devices/00814193021519" },
  ttkBp: { kind: "manufacturer", title: "TTK Healthcare (India): Buechel-Pappas knee range under BP Trust collaboration — primary CoCr, primary TiN-coated, revision and hinge", ref: "https://ttkhealthcare.com/medical-devices" },
  freedomKnee: { kind: "manufacturer", title: "Maxx Orthopedics Freedom primary knee: low-profile keel (30 mm total height), cobalt-chromium baseplate, insert locked peripherally", ref: "https://maxxortho.com/medical-professionals/freedom-primary-knee-system/" },
  freedom510k: { kind: "regulator", title: "FDA 510(k) K251717: Freedom Total Knee titanium tibial base plate, stemmed and unstemmed, cemented", ref: "https://www.accessdata.fda.gov/cdrh_docs/pdf25/K251717.pdf" },
  oxfordKeelBjj: { kind: "paper", title: "Bone Joint J 2014;96-B(3): unicompartmental knee series reporting lucency below the keel of the tibial component", ref: "doi:10.1302/0301-620X.96B3.33182" },
} satisfies Record<string, Source>;
export type SourceId = keyof typeof SOURCES;

const f = (key: FeatureKey, basis: string, sources: SourceId[], verification: Verification, expect?: string[]): Feature => ({ key, basis, sources, verification, expect });
const SOLID_STEM = f("fenestrations", "No windows through the stem in the design literature", [], "unverified", ["none"]);

export const CATALOGUE: CatalogueEntry[] = [
  // ─────────────── Hip stems, cemented ───────────────
  {
    id: "exeter-v40", name: "Exeter V40", manufacturer: "Stryker", component: "hip_stem", fixation: "cemented",
    features: [
      f("stemTaper", "Polished, collarless, double-tapered stem (taper-slip)", ["exeter", "hegde2024"], "primary", ["strong", "moderate"]),
      f("collar", "Collarless", ["exeter"], "primary"),
      f("surface", "Highly polished", ["exeter"], "primary"),
      f("stemLength", "Standard primary lengths (short and long versions exist)", [], "unverified", ["standard"]),
      SOLID_STEM,
    ],
  },
  {
    id: "c-stem-amt", name: "C-Stem AMT", manufacturer: "DePuy Synthes", component: "hip_stem", fixation: "cemented",
    features: [
      f("stemTaper", "Collarless triple-tapered polished stem (taper-slip, triple taper)", ["cstem510k", "hegde2024"], "secondary", ["strong", "moderate"]),
      f("collar", "Collarless", ["cstem510k"], "secondary"),
      f("stemLength", "Standard primary lengths", [], "unverified", ["standard"]),
      SOLID_STEM,
    ],
  },
  {
    id: "cpt", name: "CPT", manufacturer: "Zimmer Biomet", component: "hip_stem", fixation: "cemented",
    features: [
      f("stemTaper", "Collarless, polished, tapered stem", ["cptMhra"], "secondary", ["strong", "moderate"]),
      f("stemLength", "Small, primary and long stem ranges", [], "unverified", ["standard", "long"]),
      SOLID_STEM,
    ],
    notes: "MHRA 2024 safety notice on periprosthetic fracture risk (DSI/2024/007).",
  },
  // ─────────────── Hip stems, uncemented ───────────────
  {
    id: "corail", name: "Corail", manufacturer: "DePuy Synthes", component: "hip_stem", fixation: "uncemented",
    features: [
      f("stemTaper", "Straight stem with flared metaphysis tapering to a quadrangular distal section", ["corail"], "primary", ["strong", "moderate"]),
      f("surface", "Fully hydroxyapatite-coated, vertical and horizontal grooves (not visible in the metal outline)", ["corail"], "primary"),
      f("crossSection", "Quadrangular cross-section", ["corail"], "primary"),
      f("collar", "Collared and collarless versions", [], "unverified"),
      f("stemLength", "Standard primary lengths (revision lengths exist)", [], "unverified", ["standard"]),
      SOLID_STEM,
    ],
  },
  {
    id: "taperloc", name: "Taperloc / Taperloc Complete", manufacturer: "Zimmer Biomet", component: "hip_stem", fixation: "uncemented",
    features: [
      f("stemTaper", "Flat tapered wedge with reduced distal geometry", ["taperloc", "khanuja2011"], "primary", ["strong"]),
      f("surface", "Proximal circumferential porous plasma spray", ["taperloc"], "primary"),
      f("stemLength", "Standard and reduced-distal lengths", [], "unverified", ["short", "standard"]),
      SOLID_STEM,
    ],
  },
  {
    id: "accolade-ii", name: "Accolade II", manufacturer: "Stryker", component: "hip_stem", fixation: "uncemented",
    features: [
      f("stemTaper", "Morphometric tapered wedge", ["accolade", "khanuja2011"], "primary", ["strong"]),
      f("stemLength", "Shortened stem length for muscle-sparing approaches", ["accolade"], "primary", ["short", "standard"]),
      SOLID_STEM,
    ],
  },
  {
    id: "summit", name: "Summit", manufacturer: "DePuy Synthes", component: "hip_stem", fixation: "either",
    features: [
      f("stemTaper", "Tapered stem (cemented and cementless versions)", ["summit"], "secondary", ["strong", "moderate"]),
      f("stemLength", "Standard primary lengths", [], "unverified", ["standard"]),
      SOLID_STEM,
    ],
  },
  {
    id: "wagner-sl", name: "Wagner SL Revision", manufacturer: "Zimmer Biomet", component: "hip_stem", fixation: "uncemented",
    features: [
      f("stemTaper", "Long 2° conical stem: little width change shoulder to tip", ["wagner"], "primary", ["parallel", "moderate"]),
      f("stemLength", "Revision lengths, diaphyseal fixation", ["wagner"], "primary", ["long"]),
      f("crossSection", "Round cross-section with eight longitudinal ribs", ["wagner"], "primary"),
      SOLID_STEM,
    ],
  },
  // ─────────────── Hemiarthroplasty, monoblock ───────────────
  {
    id: "austin-moore", name: "Austin Moore type", manufacturer: "Various", component: "hemi_stem", fixation: "uncemented",
    features: [
      f("fenestrations", "Monobloc, cementless, collared stem with fenestrations (perforations)", ["hemiMeta", "hemiTypes"], "primary", ["present"]),
      f("collar", "Collared", ["hemiMeta"], "primary"),
    ],
    notes: "Generic design made by many manufacturers; not a brand.",
  },
  {
    id: "thompson", name: "Thompson type", manufacturer: "Various", component: "hemi_stem", fixation: "cemented",
    features: [
      f("fenestrations", "Monoblock stem without fenestrations, usually cemented", ["hemiTypes"], "secondary", ["none"]),
    ],
    notes: "Generic design made by many manufacturers; not a brand.",
  },
  // ─────────────── Acetabular shells ───────────────
  {
    id: "trident-solidback", name: "Trident hemispherical, Solidback", manufacturer: "Stryker", component: "cup", fixation: "uncemented",
    features: [f("shellHoles", "Solidback option: no screw holes (apical hole may show)", ["trident"], "primary", ["0", "1-3"])],
  },
  {
    id: "trident-clusterhole", name: "Trident hemispherical, Clusterhole", manufacturer: "Stryker", component: "cup", fixation: "uncemented",
    features: [f("shellHoles", "Clusterhole: 3 holes (42–50 mm) or 5 holes (52–74 mm)", ["trident"], "primary", ["1-3", "4+"])],
  },
  {
    id: "trident-multihole", name: "Trident Multi-hole", manufacturer: "Stryker", component: "cup", fixation: "uncemented",
    features: [f("shellHoles", "Multi-hole: 8, 10 or 12 holes by size", ["trident"], "primary", ["4+"])],
  },
  {
    id: "pinnacle-100", name: "Pinnacle 100 / 300", manufacturer: "DePuy Synthes", component: "cup", fixation: "uncemented",
    features: [f("shellHoles", "100: introducer hole only; 300: same with three spikes", ["pinnacle"], "secondary", ["0", "1-3"])],
  },
  {
    id: "pinnacle-sector", name: "Pinnacle Sector", manufacturer: "DePuy Synthes", component: "cup", fixation: "uncemented",
    features: [f("shellHoles", "Three screw holes (plus introducer hole)", ["pinnacle"], "secondary", ["1-3", "4+"])],
  },
  {
    id: "pinnacle-multihole", name: "Pinnacle Multihole", manufacturer: "DePuy Synthes", component: "cup", fixation: "uncemented",
    features: [f("shellHoles", "Multihole shell", ["pinnacle"], "secondary", ["4+"])],
  },
  // ─────────────── TKA tibial ───────────────
  {
    id: "triathlon-tibia", name: "Triathlon primary tibial baseplate", manufacturer: "Stryker", component: "tka_tibial", fixation: "either",
    features: [
      f("keelDepth", "Central delta keel", ["triathlonProtocol"], "primary", ["keel"]),
      f("keelShape", "Delta (triangular) keel narrows towards its tip", ["triathlonProtocol"], "primary", ["tapered"]),
      f("keelPosition", "Keel central on a symmetric baseplate", [], "unverified", ["central"]),
    ],
    notes: "Revision baseplate keel is shorter in sizes 4–7 (Stryker, Triathlon Revision).",
  },
  {
    id: "persona-tibia", name: "Persona tibia", manufacturer: "Zimmer Biomet", component: "tka_tibial", fixation: "either",
    features: [
      f("keelPosition", "Anatomic (asymmetric) tibia with medialized keel", ["persona"], "primary", ["medialized"]),
      f("keelDepth", "Keeled tibia", ["persona"], "primary", ["keel"]),
      f("keelShape", "Keel profile", [], "unverified", ["tapered", "parallel"]),
    ],
  },
  {
    id: "attune-tibia", name: "Attune fixed-bearing tibial base", manufacturer: "DePuy Synthes", component: "tka_tibial", fixation: "either",
    features: [
      f("keelPosition", "Symmetric tibial sizes (keel central)", ["attuneCompetitor"], "secondary", ["central"]),
      f("keelDepth", "Keeled tibial base", [], "unverified", ["keel"]),
    ],
  },
  {
    id: "nexgen-tibia", name: "NexGen stemmed tibial plate", manufacturer: "Zimmer Biomet", component: "tka_tibial", fixation: "either",
    features: [
      f("keelDepth", "Stemmed tibial base plates: keeled, fluted or A/P wedge", ["nexgenLegacy"], "primary", ["keel", "long_stem"]),
      f("keelPosition", "Stem central on a symmetric plate", [], "unverified", ["central"]),
    ],
  },
  {
    id: "genesis-ii-tibia", name: "Genesis II tibial baseplate", manufacturer: "Smith & Nephew", component: "tka_tibial", fixation: "either",
    features: [f("keelDepth", "Keeled baseplate (source needed)", [], "unverified", ["keel"])],
  },
  {
    id: "pfc-sigma-tibia", name: "P.F.C. Sigma tibial tray", manufacturer: "DePuy Synthes", component: "tka_tibial", fixation: "either",
    features: [f("keelDepth", "Keeled tray (source needed)", [], "unverified", ["keel"])],
  },
  {
    id: "lcs-rp-tibia", name: "LCS Complete rotating-platform tibial tray", manufacturer: "DePuy Synthes", component: "tka_tibial", fixation: "either",
    features: [
      f("bearing", "Rotating-platform mobile bearing", ["lcsGudid", "lcsDuofix"], "primary"),
      f("keelShape", "Cone variant: central cone stem without auxiliary pegs (a keel variant also exists)", ["lcsGudid", "lcsDuofix"], "primary", ["tapered"]),
      f("keelPosition", "Stem central on a symmetric tray", [], "unverified", ["central"]),
    ],
  },
  {
    id: "bp-rp-tibia", name: "Buechel-Pappas rotating-platform tibial tray (Endotec; TTK Healthcare in India)", manufacturer: "Endotec / TTK Healthcare", component: "tka_tibial", fixation: "either",
    features: [
      f("bearing", "Rotating-platform bearing; rotation limited by a stop pin on the tibial component", ["bpRotating", "ttkBp"], "primary"),
      f("surface", "Cemented and porous-coated (BioCoat) tray variants; TiN-coated primary range in India", ["bpGudid", "ttkBp"], "primary"),
      f("keelPosition", "Central stem (source needed)", [], "unverified", ["central"]),
    ],
  },
  {
    id: "freedom-tibia", name: "Freedom Total Knee tibial baseplate", manufacturer: "Maxx Orthopedics", component: "tka_tibial", fixation: "cemented",
    features: [
      f("keelDepth", "Low-profile keel in all sizes, 30 mm total height; stemmed option exists", ["freedomKnee", "freedom510k"], "primary", ["keel", "long_stem"]),
      f("bearing", "Insert locked to the baseplate at five peripheral points (fixed bearing)", ["freedomKnee"], "secondary"),
    ],
  },
  // ─────────────── TKA femoral (catalogue only: not yet measured from the film) ───────────────
  {
    id: "triathlon-femur", name: "Triathlon femoral component", manufacturer: "Stryker", component: "tka_femoral", fixation: "either",
    features: [f("femoralRadius", "Single-radius femoral design, lateral view (source needed: Stryker Triathlon design rationale)", [], "unverified")],
  },
  {
    id: "attune-femur", name: "Attune femoral component", manufacturer: "DePuy Synthes", component: "tka_femoral", fixation: "either",
    features: [f("femoralRadius", "Gradually reducing sagittal radius (source needed)", [], "unverified")],
  },
  {
    id: "any-tka-femur-flange", name: "Anterior flange outline (all TKA femoral designs)", manufacturer: "—", component: "tka_femoral", fixation: "either",
    features: [f("anteriorFlange", "Anterior flange shape is a distinguishing feature between TKA models", ["yi2020"], "primary")],
    notes: "Placeholder for the reference library: flange outline is what a CNN attended to in Yi 2020.",
  },
  // ─────────────── UKA ───────────────
  {
    id: "oxford-uka-tibia", name: "Oxford Partial Knee tibial component", manufacturer: "Zimmer Biomet", component: "uka_tibial", fixation: "either",
    features: [
      f("keelDepth", "Flat tibial tray with a keel", ["oxfordKeelBjj", "oxfordXray"], "primary", ["keel"]),
      f("bearing", "Mobile polyethylene bearing with radiographic markers", ["oxfordXray"], "primary"),
    ],
  },
  {
    id: "oxford-uka-femur", name: "Oxford Partial Knee femoral component", manufacturer: "Zimmer Biomet", component: "uka_femoral", fixation: "either",
    features: [f("femoralRadius", "Spherical femoral component (source needed)", [], "unverified")],
  },
];

/** Which catalogue classes a component on a given procedure may belong to. */
export function classesFor(kind: "femoral_stem" | "acetabular_cup" | "tibial" | "femoral_knee" | "patella", procedure: string): ComponentClass[] {
  const uni = /uni/i.test(procedure), hemi = /hemi/i.test(procedure);
  switch (kind) {
    case "femoral_stem": return hemi ? ["hemi_stem", "hip_stem"] : ["hip_stem"];
    case "acetabular_cup": return ["cup"];
    case "tibial": return uni ? ["uka_tibial"] : ["tka_tibial"];
    case "femoral_knee": return uni ? ["uka_femoral"] : ["tka_femoral"];
    default: return [];
  }
}
