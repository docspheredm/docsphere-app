# ScanVeil — Product brief (Stage 0, draft for Doc)

**Who:** Individual doctors — orthopaedic surgeons, radiologists, physicians, dentists — in India and the UAE who post
case images on Instagram, LinkedIn, Facebook and WhatsApp groups, or in conference slides. Second buyer: hospital
marketing teams.

**Pain:** Case photos are routinely shared with the patient's name, UHID, date and hospital visible on the film or
viewer, plus GPS in the photo file. Cropping or covering in PowerPoint does not remove it (RSNA guidance). The
existing tool that handles this (Figure 1) only works inside its own network; enterprise DICOM de-identification
doesn't touch phone photos.

**Why now:** Privacy laws (India DPDP Act; UAE health-data rules) and regulator scrutiny of doctors' social media.

**Smallest MVP (built, v0.1):** Photo → auto-crop film → on-device text blackout (default-deny) → safety re-check →
metadata-free export. No account, no upload, works offline.

**Anti-goals:** No cloud processing of images. No diagnosis or AI interpretation. No storage of images. Not a
DICOM/PACS replacement.

**Success metric (proposal):** In a test set of 50 real (consented / synthetic) case images, ≥ 98% of identifying
text regions are blacked out automatically, and 100% are blocked from export without the clinician either redacting
them or explicitly confirming. Plus: 500 weekly active clinicians within 90 days of launch.

**Revenue shape (proposal):** Free with badge (growth loop). Pro (₹299–499 / AED 15–25 per month): no badge, batch,
DICOM, faces. Team / hospital licence for marketing departments and conferences.

**Repurposability test:** Same engine runs inside OrthoCRM `/capture` (redact before upload) and any DocSphere
clinic tool — dental OPGs, polyclinic reports — with only brand config changing.

**Open decisions for Doc:**
1. Final brand name (trademark check needed).
2. Pricing and whether the free badge is mandatory.
3. Collect 30–50 real de-identified/consented examples (X-ray on lightbox, PACS monitor photo, MRI viewer screenshot,
   lab report) to build the regression test set.
4. Native iOS wrapper for the Share sheet — later or at launch?
