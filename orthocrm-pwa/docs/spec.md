# OrthoCRM PWA — Intent & Spec (v0.1)

## Who / pain
Orthopaedic & regenerative-medicine clinicians (solo doctor or small clinic with front-desk staff).
Paper stickers, handwritten notes and photographed reports pile up in WhatsApp galleries; ordered tests and
MRIs get lost; PRP/biologics recommendations go unbooked; nobody knows footfall or conversion numbers.

## MVP slice
Capture → review → patient record → follow-up queue → care-planner sign-off → analytics, multi-tenant from day one.

## Anti-goals
- No autonomous clinical orders, diagnoses or patient-facing AI messages. AI drafts; humans decide and send.
- No offline storage of PHI on devices.
- No EMR replacement (billing, prescriptions, PACS viewer are out of scope).

## Acceptance criteria (verified by tests unless noted)
- **AC-001 Tenant isolation** — user of clinic A queries clinic B by id → 0 rows; insert/update into B fails or affects 0 rows; cross-tenant child references rejected. *tests/db/rls.test.ts* — BLOCKING.
- **AC-002 Audit** — every PHI insert/update writes an audit row; audit rows cannot be updated/deleted even by superuser; reads/AI/Sheets calls logged via `log_phi_access`. *tests/db* — BLOCKING.
- **AC-003 No deletes** — app users cannot DELETE clinical rows. *tests/db* — BLOCKING.
- **AC-004 Sign-off** — staff cannot sign off; clinician must choose a pathway; signed plan is immutable. *tests/db* — BLOCKING.
- **AC-005 Reminder engine** — blood >N h, imaging >N d, MRI received-not-discussed, post-procedure day offsets, unbooked >N d; idempotent; auto-resolves when the condition clears. *tests/db*.
- **AC-006 Extraction robustness** — malformed AI output never crashes capture; bad fields become null. *tests/unit/vision-schema*.
- **AC-007 Care planner** — always returns 3 pathways + disclaimer; negations respected; red flags surfaced. *tests/unit/care-planner*.
- **AC-008 Outreach PHI-minimal** — default templates contain no clinical terms; first name only. *tests/unit/templates-sheets*.
- **AC-009 Sheets** — identifiers omitted unless opted in; formula injection neutralised. *tests/unit/templates-sheets*.
- **AC-010 PWA** — installable manifest; SW serves `/offline` for failed navigations and never caches pages/API. *Verified manually with Playwright (Pixel 7 emulation).*

## Data stores & where they live
| Store | Contents | Location |
|---|---|---|
| Supabase Postgres | all clinical records, audit log | **region chosen at project creation — choose ap-south-1 (Mumbai) for India / me-central-1 for UAE if available; confirm with counsel** |
| Supabase Storage `captures` | clinical photos | same project region |
| Gemini API | photo bytes per extraction (transient) | Google — see open questions |
| Google Sheets | optional per-clinic rows | the doctor's own Google account |

## Build-once plumbing reused
Supabase Auth + RLS multi-tenancy, tenant config (branding/thresholds/templates), deployment template (Vercel + cron).

## Open questions (need Doc / counsel)
1. **Gemini data terms** — photos contain PHI. Use a paid Gemini API tier or Vertex AI with no-training/limited retention terms and a DPA before real patient data. Free tier must not be used.
2. **Regulatory** — confirm DPDP Act (India) / UAE health-data law (incl. data-localisation) obligations and Supabase region per deployment.
3. **WhatsApp** — current flow opens WhatsApp with a pre-filled message (staff press send). WhatsApp Business API automation would need opt-in/consent capture first.
4. **Digest delivery** — currently in-app + optional counts-only webhook. Email/push delivery not yet built.
5. **Care-planner lexicon** — keyword rules need review by the clinical lead before go-live; add regression cases from real (de-identified) reports.
6. **Retention policy** — how long photos and audit logs are kept; no purge job exists yet.
