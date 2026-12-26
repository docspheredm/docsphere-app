# OrthoCRM PWA

Multi-tenant, installable Progressive Web App for orthopaedic & regenerative-medicine clinicians:
capture clinical photos → AI-extracted structured data → clinician review → patient record,
follow-up queue, MRI-to-care decision support, Google Sheets sync, and footfall/conversion analytics.

**Stack:** Next.js 16 (App Router, TypeScript, Tailwind v4) · Supabase (Postgres + RLS, Auth, Storage) ·
Gemini API (structured JSON output) · Google Sheets API (service account) · Vercel Cron.

## Modules

| Route | What it does |
|---|---|
| `/capture` | Snap/upload → on-device downscale → `/api/vision/extract` (one Gemini call classifies + extracts) → editable review form → **Confirm & save** creates/updates patient, logs visit, closes the matching ordered test or logs the report, optional Sheets row. |
| `/followups` | Queue tabs: blood overdue (>48h), X-ray/imaging overdue (>4d), MRI to discuss, post-PRP/procedure check-ins (day 3/14/42), unbooked PRP/biologics/surgery leads (>30d). Copy / WhatsApp / Call, contacted, done, snooze, dismiss, notes. |
| `/care-planner` | MRI findings + clinical context → ranked Conservative / PRP-Biologics / Surgical-evaluation options with rationale, red flags and PRP safety checks. **Decision support only** — a clinician must sign off (enforced in the DB). |
| `/analytics` | Footfall, new vs follow-up, referral sources, diagnostic turnaround, consult→procedure and MRI→PRP/biologics/surgery conversion. |
| `/settings` | White-label branding, reminder thresholds, digest hour/timezone/webhook, Google Sheets connection + template CSV, outreach templates, team invites. |
| `/` | Today: morning digest counts + today's booked procedures. |
| `/patients` | Patient list and timeline (diagnostics, procedures, care plans, visits). |

## Setup

1. **Supabase**: create a project, then run `supabase/migrations/0001_orthocrm_schema.sql` and
   `0002_storage.sql` in the SQL editor (or `supabase db push`). Enable Email auth.
   Set Auth → URL configuration → Site URL to your deployment and add `/auth/callback` as a redirect URL.
2. `cp .env.example .env.local` and fill in values (see comments there).
3. `npm install && npm run dev` → open http://localhost:3000, sign up, create your clinic.
4. **Gemini**: set `GEMINI_API_KEY` (`GEMINI_MODEL` defaults to `gemini-2.5-flash`). Without it, capture still
   works with manual entry.
5. **Google Sheets (optional)**: create a Google Cloud service account with the Sheets API enabled; put its
   email and private key in `GOOGLE_SA_EMAIL` / `GOOGLE_SA_PRIVATE_KEY`. Each doctor shares their sheet
   with that email as Editor and pastes the link in Settings.
6. **Reminder engine**: `vercel.json` runs `/api/cron/reminders` daily at 04:30 UTC (10:00 India, 08:30 UAE),
   which works on Vercel Hobby; on Pro change it to hourly (`0 * * * *`) so overdue items appear sooner. Set
   `CRON_SECRET`. (Any scheduler that sends `Authorization: Bearer $CRON_SECRET` works.)

### Install as an app
- **Windows desktop (Edge/Chrome):** open the site → install icon in the address bar (or the in-app
  **Install app** button). Runs in its own window with window-controls-overlay.
- **Android:** Chrome menu → *Install app*. **iPhone/iPad:** Safari → Share → *Add to Home Screen*.

## Deployment (current)
- Vercel project `orthocrm` (team docspheres-projects), Git-connected to `docspheredm/docsphere-app`,
  root directory `orthocrm-pwa`, production branch `claude/orthocrm-pwa-multitenant-ml6pvn` — every push deploys.
- Supabase project `orthocrm` (ap-south-1, Mumbai). Migrations 0001–0003 are applied.
- Secrets (`GEMINI_API_KEY`, `SUPABASE_SERVICE_ROLE_KEY`, `CRON_SECRET`) live only in Vercel env vars.

## White-label / clone for another clinic group
- Per-tenant (in-app): clinic name, theme colour, logo, phone, thresholds, templates, Sheets.
- Per-deployment (env): `NEXT_PUBLIC_APP_NAME`, `NEXT_PUBLIC_APP_SHORT_NAME`, `NEXT_PUBLIC_THEME_COLOR`
  drive the install manifest and login screen; replace `public/icons/*` for a fully branded install.

## Tests
```bash
npm test          # 34 tests: PGlite (real Postgres in-process) RLS/isolation/audit/reminders/analytics + unit tests
npm run typecheck
npm run lint
```

## Security & PHI design (summary — see docs/spec.md)
- Tenant isolation in the **database**: RLS on every table + composite `(tenant_id, id)` foreign keys.
- No DELETE on clinical tables; append-only `audit_log` (writes via triggers; reads/exports/AI calls via `log_phi_access`).
- Signed-off care plans are locked; only clinician/owner roles can sign off.
- Service worker never caches pages or API responses; patient search uses POST bodies, not URLs;
  errors returned to clients are generic with an opaque ref; server logs carry codes/ids only.
- Photos live in a private bucket under `<tenant_id>/…`; Sheets rows exclude identifiers unless the clinic opts in.
- Default outreach templates contain no clinical detail.
