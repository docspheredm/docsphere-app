# ScanVeil — share the scan, not the patient

A standalone, installable web app (PWA) that de-identifies clinical images **entirely on the device** before a
clinician posts them to Instagram, LinkedIn, Facebook, WhatsApp or a slide deck.

*"ScanVeil" is a working name — rename in `src/brand.ts` (and the icons) before launch; check trademarks first.*

## What v0.1 does
1. **Pick** — camera, gallery, drag-and-drop, paste, or Android *Share → ScanVeil*.
2. **Crop** — auto-detects the X-ray film / monitor / report in the photo; four draggable corners; perspective
   straighten.
3. **Redact** — on-device OCR (Tesseract, 3 passes + a verification pass) finds burned-in text.
   **Default-deny:** all text is blacked out except side/view markers (L, R, AP, LAT, T1/T2…) and
   measurements. Tap to toggle, drag to add boxes, one-tap "black out 4 corners" for PACS screenshots.
   Redaction is solid black paint, never blur.
4. **Check & share** — re-reads the cleaned image and outlines any text still visible; confirms the rebuilt file
   has no EXIF/GPS/XMP; random file name; optional "De-identified with ScanVeil" badge; Save / Share / Copy.
   The clinician must tick "I've looked at the whole image" before export is enabled.

## Privacy guarantees (and how they're enforced)
| Promise | Mechanism |
|---|---|
| Image never leaves the device | All processing in-browser; CSP `connect-src 'self'` blocks any upload; no server code exists (static export) |
| Works in airplane mode | Service worker precaches the app + OCR engine + model after one visit |
| No hidden data in output | File is re-encoded from pixels only; output verified by a metadata scanner |
| Nothing stored | Images live in memory only; never in localStorage/IndexedDB/cache. (The OCR *language model*, which is not patient data, is cached.) |

## Develop / build
```bash
npm install          # also copies the OCR engine + English model into public/ocr
npm run dev
npm test             # 28 engine unit tests (film detection, warp, text rules, redaction, metadata)
npm run build        # static site in out/ (+ service-worker precache list)
npm run e2e          # real browser: synthetic X-ray photo with PHI + GPS → full flow, desktop + offline phone
```
Deploy `out/` to any static host (Vercel, Cloudflare Pages, Netlify). Security headers are in `vercel.json` and `public/_headers`.

## Not yet (next slices)
- Face detection & blur for clinical photos (on-device model)
- DICOM files: strip standard **and private** tags, render, redact burned-in overlays
- Handwriting / non-English text (Hindi, Arabic OCR models)
- iPhone *Share* sheet entry (needs a native wrapper; iOS web apps can't be share targets)
- Batch mode, pricing tiers, removal of the badge for paid users
- Reuse in OrthoCRM `/capture` ("redact before upload") — the engine in `src/engine/` is framework-free for this
