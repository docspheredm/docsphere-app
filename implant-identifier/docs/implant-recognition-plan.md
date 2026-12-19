# Implant recognition: catalogue now, reference library and on-device classifier next

Status: plan, 19 Dec 2026. Decision support only. The app never identifies an implant. It says
"design consistent with A, B, C" and always tells the surgeon to confirm the make and model from the
operation note or implant sticker. No report text uses the word "loose".

## 1. What ships in this change

| Piece | File | What it does |
|---|---|---|
| Catalogue | `src/engine/catalogue.ts` | 27 designs: hip stems (cemented and uncemented), monoblock hemiarthroplasty stems, shells, TKA tibial and femoral, UKA tibial and femoral. Each feature carries the design fact, its sources and a verification level (`primary` / `secondary` / `unverified`). |
| Feature extraction | `src/engine/recognise.ts` | Reads the following from the existing mask and geometry on the current AP film: stem taper, stem length, windows, shell holes, keel depth, keel shape and keel position (medial vs central, using the patient side). |
| Shortlist | `src/engine/recognise.ts`, shown in `results.tsx` | Ranks catalogue designs with no mismatched feature: the procedure's own class first, then the most matched features, then the best-sourced facts. It shows the top 3, the number of other designs that fit equally well, the features it read and a caveat. |

**Known limits of silhouette features.** A metal outline separates design families, not brands.
Coatings, grooves, flutes and the cross-section do not show in a binary mask. Many stems share "moderate
taper, standard length". The shortlist therefore usually ties, and the app reports the tie
(`tiedBeyond`) instead of hiding it. Brand-level discrimination needs the learned classifier in §4. The
literature reports 95–99 % accuracy for CNNs on 4–24 models (Karnuta 2021/2023, Klemt 2022, Patel 2021,
Mulford 2025). Borjali 2021 found that a CNN matched or beat at least one surgeon on 8 of 9 hip designs.

**Before release, finish the catalogue.**
1. Full-document check of every `primary` fact. The current check covered search excerpts of the cited
   documents, not the full text.
2. Close the `unverified` gaps. The biggest gaps are the Genesis II, P.F.C. Sigma and Attune tibial keels, the Triathlon
   single-radius femur and the Oxford spherical femur. Use each manufacturer's surgical technique.
3. Replace the `secondary` sources (distributor pages, a competitor analysis, a 510(k) mirror) with
   manufacturer or regulator documents.
4. Add designs common in India and the UAE (DocSphere's markets), checked against registry and hospital
   procurement data. Candidates include Meril (Freedom knee, Latitud hip), S&N Journey II and Legion,
   Zimmer LCCK, Triathlon constrained and press-fit, and Mako-placed partial knees. For hips, candidates
   from the hipandkneebook.com hip atlas list are Tri-Lock, Actis, S-ROM, AML, Anthology, Synergy,
   Polarstem, Echelon, Emperion, Redapt, Restoration, M/L Taper, Avenir, Versys and Arcos (the atlas is
   a checklist, not a feature source).
5. Calibrate the category thresholds in `recognise.ts` (taper 1.3 / 1.7, keel 0.25 / 0.9, keel-tip
   ratio 0.6, medialization 4 %) on the reference library in §2. They are engineering defaults, not
   published cut-offs.

## 2. Labelled reference-image library

### Sources, in order of preference

| Source | What | Licence / permission | Use |
|---|---|---|---|
| **DocSphere partner hospitals (own data)** | AP and lateral hip and knee films with the make, model and size from the op note or sticker | Institutional data-sharing agreement plus ethics committee approval (India: institutional EC under ICMR 2017 guidelines and DPDP Act 2023; UAE: DoH/DHA research approval and the UAE PDPL). Patient consent or EC waiver for retrospective de-identified data. | Training, validation and test. The main source. |
| **Patel et al. 2021, Radiol AI** (doi:10.1148/ryai.2021200183) | 1349 hip and knee AP radiographs, 12 models, released with code | Check the repository licence before use; cite the paper. Do not assume commercial use is allowed. | Pre-training and an external benchmark |
| **Published-paper figures** (Karnuta, Klemt, Borjali, Mulford, Yi) | Example images only | Publisher copyright; reading only | Not for training. Use for checking features only. |
| **Manufacturer X-ray guides and surgical techniques** (e.g. the Oxford X-ray guide) | Template and reference radiographs | Manufacturer copyright; ask for written permission | Catalogue facts. Images only with written permission. |
| **hipandkneebook.com Knee Systems Atlas** (`/kneesystemsatlas`) and **Hip Systems atlas** (`/hipsystems`), Arthroplasty Education Foundation | Knee: 13 captioned systems (Sigma, Attune, Genesis II, Journey II, Legion, Journey UKA, NexGen, Persona, Oxford, LCCK, Triathlon constrained and press-fit, Mako partial knee). Hip: 20 captioned designs (Tri-Lock, Actis, Corail, Summit cemented, S-ROM, AML, Anthology, Synergy, Polarstem, Echelon, Emperion, Redapt, Accolade I, Restoration, M/L Taper, Avenir, Versys, Arcos, Austin Moore, a modular hip). Images with captions only. | The site terms prohibit downloading or distributing copyrighted material without the owner's permission. The images carry no credit or licence, and the page has no feature text. | Shows which systems are common, and the foundation is a possible partner. Not for training or citation without written permission. |
| **Orthonet data** (Kaggle `jamesphoward/orthonet-data`, the released Patel 2021 set) | 5.16 GB, 12 models (e.g. Corail, Exeter, Furlong Evolution, S&N Legion), train and test CSVs with patient IDs | Kaggle licence "Unknown". Permission requested 19 Dec 2026. | Internal prototype only (`ml/`) |
| UCI "Shoulder implant X-ray manufacturer classification" (UCI 517) | 597 shoulder films, 4 manufacturers | Per the UCI record | Not hip or knee; method benchmark only |
| Kaggle "Aseptic Loose Hip Implant X-Ray Database" (HipXNet) | Hip films labelled by implant state, not by model | Check the Kaggle licence | Negatives and segmentation only |
| GitHub search, 19 Dec 2026 | No public hip or knee implant-model weights or datasets. `tamilmetaverse/hip-implant-ai` (MIT) is a code scaffold reporting 62 % top-1 on an unnamed hip set. Published models (Karnuta, Klemt, Mayo THA-AID / TKA-AID) did not release code or weights. | — | Nothing reusable beyond ideas |
| Public archives (MURA, OAI, etc.) | Some arthroplasty films, rarely labelled by model | Dataset licence, often non-commercial | Negatives and robustness (unknown-implant class) only |

### Manufacturer images (checked 19 Dec 2026)
Requested knees: Buechel-Pappas (TTK Healthcare), Maxx Freedom, DePuy P.F.C. Sigma, DePuy ATTUNE, and DePuy LCS (LCS is a DePuy design, not Zimmer).
None can be used as library images. Their published terms forbid reuse:
- **TTK Healthcare:** content is for personal use only, and reproduction is prohibited ([terms](https://ttkhealthcare.com/terms-of-use)). No radiographs were found on its site.
- **Maxx Orthopedics:** "All Rights Reserved", with no reuse terms. Its Freedom page shows one X-ray image.
- **J&J MedTech (DePuy):** personal, non-commercial use only ([terms](https://www.jnjmedtech.com/en-US/legal-policy/)).

So the catalogue takes their **stated design features** with citations (lcs-rp-tibia, bp-rp-tibia, freedom-tibia), and no images. To get real images:
1. Ask each company (or its Indian distributor) for written permission to use the radiographs in their surgical technique guides.
2. Better: collect films of these implants from partner hospitals in India, where all five are widely used.

Open-access papers under CC BY are the only public images reusable commercially. Check each article's licence: CC BY-NC and CC BY-ND do not qualify.

### Public datasets checked for these knees (19 Dec 2026)
None has reusable, model-labelled films of the TTK, Maxx or DePuy knees:
- **Orthonet (Patel 2021):** P.F.C. Sigma. Licence unknown; permission requested.
- **Kim 2022 (Medicina):** labels components, not models. Images available on request only.
- **OAI:** no implant model recorded, as far as could be found. Free under a data-use agreement, but the commercial terms are unconfirmed.
- **Radiopaedia:** believed to be non-commercial (CC BY-NC-SA). Not confirmed: its licence page was unreachable.
- **Kaggle and Mendeley knee sets:** osteoarthritis grading only.

**Best lead:** Sharma S, Batta V et al., Indian J Orthop 2021;55:1295 ([doi:10.1007/s43465-021-00529-9](https://doi.org/10.1007/s43465-021-00529-9)).
- Holds 127 labelled **Maxx Freedom** films, plus Optetrak, Legion, NRG, Zimmer LPS and Persona, from New Delhi, Chennai, Hyderabad, Manipal and Stanford hospitals.
- Not public, with no data statement. Approach the authors (V. Batta; SRM Chennai). Belete, Batta & Kunz 2021 (588 knee films) is probably the same group.

### De-identification (ScanVeil)
1. Each film passes through ScanVeil's pipeline on the contributing site's own device before it leaves the
   hospital. ScanVeil OCRs burned-in text and blacks it out by default, keeping side and view markers and
   measurements. It rebuilds the image from pixels only (no EXIF, XMP or DICOM header) and gives the file
   a random name. A person reviews the whole image before export.
2. DICOM films: export pixel data only. Keep only `PixelSpacing` / `ImagerPixelSpacing`, and only if
   calibration is needed. Drop every patient, study and institution tag.
3. The label (manufacturer, model, size, fixation, side, procedure, months since surgery) goes in a
   separate record keyed by a random case ID. The hospital keeps the key that links that ID to the MRN.
   DocSphere never receives it.
4. A second-pass check runs on receipt: an OCR text scan and a metadata scan. A failed check sends the
   film back to the site, never into the library.
5. Photos of the patient's face or skin, and the implant sticker image, are never part of the library.
   The sticker is read at the site and turned into the label.

### Labelling
- Ground truth is the operation note or implant sticker (as in Karnuta 2021), never a reader's guess.
  Two-person check for each label.
- Per film: joint, view, side, component(s), manufacturer, model, variant (for example Trident
  Clusterhole vs Multihole), fixation, size, and a quality flag (rotation, cropping, exposure).
- Store the existing engine's mask for each film. A surgeon corrects it in the app, which gives
  segmentation labels at no extra cost.
- Models below the sizing target go into an "other / not in library" class, so the app says so and does not guess.

### How many films per implant model
Count **patients**, not films: several films of one patient show the same implant and add little.
The Orthonet prototype (section 5) shows that what matters is how distinctive the design is.

| Orthonet model | Training films | Patients | Test (15 films each) |
|---|---|---|---|
| Furlong, no collar | 27 | 13 | 15/15 |
| Legion | 29 | 10 | 15/15 |
| Accolade II | 48 | 21 | 15/15 |
| Furlong, collar | 49 | 20 | 14/15 (called no-collar) |
| Polarstem | 72 | 39 | 13/15 (called Corail, Exeter) |
| Exeter | 218 | 108 | 15/15 |

Targets per model:

| Design type | Training patients | Films (approx.) |
|---|---|---|
| Distinctive (Oxford UKA, Exeter, revision knees, hemi stems) | ≥ 30 | 50–60 |
| Lookalike families (straight tapered cementless stems, similar TKA trays, collared vs collarless variants) | 100 | 150–200 |
| Held-out test, never trained on, ideally another hospital | 20–30 more | 30–50 |

Also needed:
- **"Other implant" set:** 300–500 films covering as many different models outside the library as possible. A coarse label ("not one of ours") is enough. This is the planned fix for lookalikes that pass the unknown-implant gate (`ml/README.md`).
- **Variety within each model:** sizes, cemented and cementless, AP and lateral, several X-ray machines and hospitals, poor-quality films, osteoporotic bone. Fifty patients from three hospitals beat 100 from one machine.
- **Scale:** a first library of the 30–40 commonest implants in India and the UAE needs roughly 2,000–4,000 patients. That is realistic from 3–4 partner hospitals' arthroplasty records. Start with the commonest 10–15 models, and collect more for each lookalike family than for distinctive designs.

## 3. On-device classifier

- **Input:** the current film, cropped to the segmented component with a fixed margin. Use the AP film and,
  where present, the lateral film (Mulford 2025 used all common views). Optionally add the zero-masked
  channel (Patel 2021).
- **Model:** a small CNN (EfficientNet-B0 / MobileNetV3 class) fine-tuned per component class. Export to
  ONNX or TF.js, int8-quantized to under 10 MB, served from the app's own origin. Run with
  onnxruntime-web (WASM/WebGPU) or TF.js under the existing CSP (`connect-src 'self'`). No image leaves
  the device and there is no server inference. Training runs offline on DocSphere hardware with the
  de-identified library only.
- **Output:** the top-3 models with calibrated probabilities. The catalogue shortlist stays alongside as
  the explainable layer, showing which features agree. Conformal prediction sets plus an out-of-distribution
  detector (following Mulford 2025) let the app say "not confident / implant may not be in the library"
  instead of naming a model.
- **Wording does not change:** "Design consistent with …; confirm from the operation note or implant
  sticker." Never "identified as", and never "loose".

## 4. Validation

1. **Internal:** hold out 15 % of the library by patient, not by film. Report top-1 and top-3 accuracy,
   per-model sensitivity, and calibration (ECE).
2. **External:** films from a hospital that contributed no training data, plus the Patel 2021 set where
   its licence allows. Karnuta 2023 showed that external validation is essential. The training and
   external test populations there differed significantly.
3. **Reader study:** the app's shortlist vs fellowship-trained arthroplasty surgeons, on the same blinded
   films (the Borjali 2021 and Patel 2021 design). The primary endpoint is top-3 inclusion of the
   true model.
4. **Safety checks:** out-of-library films must give "not confident" at least 90 % of the time. Test the
   no-"loose" wording in CI (already done in `tests/`). Run a de-identification audit on a random 5 % of
   library films every quarter.
5. **Release gate:** run DocSphere's PHI guard and build gates before any clinic rollout. Report results
   per manufacturer so a poorly served brand is visible.

## 5. Prototype result (19 Dec 2026)
A single MobileNetV3 (17 MB ONNX) trained on Orthonet scored **98.3 % top-1 and 99.4 % top-3** on the
paper's held-out 180-film test set, re-scored identically through onnxruntime. Details and caveats are in
`ml/README.md`: no test yet on implants outside the 12 classes, single-hospital data, and licence pending. The
weights are internal only.

Leave-one-model-out tests on all 12 models chose the unknown-implant gate. kNN distance in feature space flagged a mean of
75 % of unseen-model films while answering 90 % of known films; the model's own confidence flagged 62 %.
- **Weak spots:** lookalike stems (Polarstem vs Corail, 54 %), collar variants of one stem (Furlong, 53 %), and above all primary TKAs.
- **Primary TKAs:** with only Sigma and Genesis II in the library, an unseen primary TKA was called the other one and flagged only 14–29 %. Knee model names must not be shown until the library holds many primary TKA designs plus an "other TKA" class (see "How many films per implant model").

## 6. Next steps (owner: clinical lead + DocSphere)
1. Pick 1–2 partner hospitals and start the EC and data-sharing paperwork.
2. Run the full-document source check and fill the unverified catalogue gaps (§1).
3. Pilot ScanVeil-based contribution on 50 films. Measure de-identification failures and label agreement.
4. Train v0 on the hip stems with the most films. Validate internally, then externally, before showing
   any learned prediction in the app.
