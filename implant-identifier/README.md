# Prosthetic Joint Identifier v1

Compares a **baseline** and a **current** X-ray of a hip or knee replacement, measures radiolucent lines zone by zone, grades them against the published classifications and sets out the ICM 2018 infection work-up. Films are processed in the browser and never uploaded.

## What it does
- **Implant segmentation**: metal is the brightest material; tap it, and the app flood-fills the connected metal (two-level Otsu threshold, adjustable; optional box to keep a touching component out).
- **Zones**: Gruen 1–7 (AP) / 8–14 (lateral) for femoral stems (primary, revision, hemiarthroplasty); DeLee–Charnley I–III for cups (auto circle fit, or three rim/dome taps); plateau + keel zones for tibial components (total and unicondylar); zones around a tapped bone point for the femoral knee component, patella (skyline) and lateral cup.
- **Radiolucent lines**: intensity profiles outward from the implant edge; a band darker than the surrounding bone is measured in pixels.
- **Millimetres**: scale bar / calibration marker ÷ magnification factor, or a known implant size (cup diameter, tray width). If only one film is calibrated, the other is matched through the implant's size.
- **Change over time**: zone widths baseline vs current; subsidence (stem, tibia) and cup migration + inclination change from landmarks tapped on both AP films.
- **Classification** (no "loose" wording — categories only): Harris (cemented stem), Engh (cementless stem), Hodgkinson (cemented cup), DeLee–Charnley with migration (cementless cup), Knee Society 1989 summed radiolucency + Modern Knee Society 2015 zonal documentation.
- **Infection work-up**: ICM 2018 (Parvizi 2018) serum and synovial markers with the preoperative score.
- **Design read-out**: stem length/taper/fenestrations, cup diameter/holes, tray width/keel depth/keel shape/keel position → design family plus a ranked "design consistent with" shortlist from a sourced catalogue (`src/engine/catalogue.ts`; each feature flagged primary / secondary / unverified). Always confirm the make and model from the operation note or sticker. Plan for the reference library and on-device classifier: `docs/implant-recognition-plan.md`.

Default thresholds (clinical lead, 18 Dec 2026): line > 2 mm significant; widening > 1 mm progressive; cup migration > 5 mm or > 5°; subsidence > 5 mm. They live in `src/engine/compare.ts` (`DEFAULT_THRESHOLDS`).

## Run
```
npm install
npm run dev        # http://localhost:3000
npm test           # engine tests on synthetic films
npm run build      # static export in out/
```

## Deploy
Static export (`out/`), so the same build runs:
- on a phone (installable PWA, works offline),
- on DocSphere's cloud (Vercel: root directory `implant-identifier`, Next.js preset),
- on a hospital server with no internet — serve `out/` from any web server (nginx, IIS). Keep the security headers in `vercel.json` / `public/_headers`.

## Limits
Plain-radiograph measurement; rotation between films, overlapping cement and poor exposure affect readings. Decision support only: the surgeon confirms every zone. Not yet validated on clinical films.
