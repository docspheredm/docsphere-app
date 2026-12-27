"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { z } from "zod";
import { requireContext, TENANT_COOKIE, canSignOff } from "@/lib/tenant";
import { safeError, UserFacingError } from "@/lib/errors";
import { ExtractionSchema, REPORT_TYPES, SCAN_IMAGE_TYPES, type Extraction } from "@/lib/vision/schema";
import { appendRow, buildSheetRow, ensureHeader, sheetsConfigured, SHEET_HEADERS } from "@/lib/sheets";
import { ClinicalContextSchema, suggestCarePlan, type Finding } from "@/lib/care-planner/rules";
import { addAiNotes, carePlannerAiEnabled } from "@/lib/care-planner/ai";
import { createAdminClient } from "@/lib/supabase/admin";

export type ActionResult<T = undefined> = { ok: true; data?: T } | { ok: false; error: string; ref?: string };

const uuid = z.string().uuid();

function fail(err: unknown, context: string): ActionResult<never> {
  const e = safeError(err, context);
  return { ok: false, error: e.message, ref: e.ref };
}

/** Unwraps a Supabase response; throws on error or (for selects) a missing row. */
function check<T>(res: { data: T; error: { code?: string } | null }): NonNullable<T> {
  if (res.error) throw res.error;
  if (res.data === null || res.data === undefined) throw Object.assign(new Error("not_found"), { code: "not_found" });
  return res.data as NonNullable<T>;
}

/** For writes that return no data. */
function ok(res: { error: { code?: string } | null }): void {
  if (res.error) throw res.error;
}

// ---------------------------------------------------------------------------
// Tenant
// ---------------------------------------------------------------------------
export async function setActiveTenant(formData: FormData) {
  const id = uuid.safeParse(formData.get("tenant_id"));
  if (id.success) {
    (await cookies()).set(TENANT_COOKIE, id.data, { httpOnly: true, sameSite: "lax", secure: true, path: "/" });
  }
  redirect("/");
}

// ---------------------------------------------------------------------------
// Capture → review → save
// ---------------------------------------------------------------------------
const SaveCaptureSchema = z.object({
  capture_id: uuid,
  extraction: ExtractionSchema,
  patient_mode: z.enum(["new", "existing"]),
  existing_patient_id: uuid.optional().nullable(),
  visit_type: z.enum(["none", "new", "follow_up", "procedure", "review"]),
  /** Tests ordered on a handwritten note → create 'ordered' diagnostics (drives overdue reminders). */
  ordered_tests: z.array(z.enum(["blood", "xray", "mri", "ct", "usg"])).default([]),
  sync_to_sheets: z.boolean().default(true),
});

export async function saveCapture(input: z.input<typeof SaveCaptureSchema>): Promise<ActionResult<{ patientId: string; sheets: string }>> {
  try {
    const ctx = await requireContext();
    const v = SaveCaptureSchema.parse(input);
    const e: Extraction = v.extraction;
    const db = ctx.supabase;
    const t = ctx.tenant.id;

    const capture = check(await db.from("captures").select("id, status").eq("id", v.capture_id).single());
    if (capture.status !== "pending_review") throw new UserFacingError("This capture was already processed.");

    // 1. Patient
    let patientId: string;
    if (v.patient_mode === "existing") {
      if (!v.existing_patient_id) throw new UserFacingError("Choose a patient.");
      patientId = v.existing_patient_id;
      const existing = check(
        await db
          .from("patients")
          .select("id, phone, dob, age_years, sex, clinic_patient_id, referral_source, referring_doctor_name, referring_doctor_clinic, referring_doctor_phone, referring_doctor_specialty, referring_doctor_notes")
          .eq("id", patientId)
          .single(),
      );
      // Fill only blanks; never overwrite clinician-entered data from OCR.
      const patch: Record<string, unknown> = {};
      if (!existing.phone && e.patient.phone) patch.phone = e.patient.phone;
      if (!existing.dob && e.patient.dob) patch.dob = e.patient.dob;
      if (!existing.age_years && e.patient.age_years) patch.age_years = e.patient.age_years;
      if (!existing.sex && e.patient.sex) patch.sex = e.patient.sex;
      if (!existing.clinic_patient_id && e.patient.clinic_patient_id) patch.clinic_patient_id = e.patient.clinic_patient_id;
      if (!existing.referral_source && e.patient.referral_source) patch.referral_source = e.patient.referral_source;
      const rd = e.referring_doctor;
      if (!existing.referring_doctor_name && rd.name) patch.referring_doctor_name = rd.name;
      if (!existing.referring_doctor_clinic && rd.clinic) patch.referring_doctor_clinic = rd.clinic;
      if (!existing.referring_doctor_phone && rd.phone) patch.referring_doctor_phone = rd.phone;
      if (!existing.referring_doctor_specialty && rd.specialty) patch.referring_doctor_specialty = rd.specialty;
      if (!existing.referring_doctor_notes && rd.reason) patch.referring_doctor_notes = rd.reason;
      if (Object.keys(patch).length) ok(await db.from("patients").update(patch).eq("id", patientId));
    } else {
      if (!e.patient.full_name) throw new UserFacingError("Patient name is required.");
      const ins = await db
        .from("patients")
        .insert({
          tenant_id: t,
          full_name: e.patient.full_name,
          clinic_patient_id: e.patient.clinic_patient_id,
          phone: e.patient.phone,
          dob: e.patient.dob,
          age_years: e.patient.age_years,
          sex: e.patient.sex,
          referral_source: e.patient.referral_source ?? (e.referring_doctor.name ? "Doctor referral" : null),
          referring_doctor_name: e.referring_doctor.name,
          referring_doctor_clinic: e.referring_doctor.clinic,
          referring_doctor_phone: e.referring_doctor.phone,
          referring_doctor_specialty: e.referring_doctor.specialty,
          referring_doctor_notes: e.referring_doctor.reason,
        })
        .select("id")
        .single();
      if (ins.error?.code === "23505") throw new UserFacingError("A patient with this registration number already exists — choose 'Existing patient'.");
      patientId = check(ins).id;
    }

    // 2. Footfall
    if (v.visit_type !== "none") {
      ok(
        await db.from("visits").insert({ tenant_id: t, patient_id: patientId, visit_type: v.visit_type, referral_source: e.patient.referral_source }),
      );
    }

    // 3. Diagnostic report received → close a matching open order, else log a new received report.
    const modality = e.report.modality;
    const isScanImage = SCAN_IMAGE_TYPES.includes(e.doc_type);
    const isReport = REPORT_TYPES.includes(e.doc_type) || isScanImage || (e.doc_type === "other" && modality && modality !== "other");
    if (isReport && modality) {
      const findings = {
        blood_results: e.blood_results,
        imaging_findings: e.imaging_findings,
        report_date: e.report.report_date,
        facility: e.report.facility,
        ...(isScanImage ? { image_only: true } : {}), // the written report may still be pending
      };
      const open = check(
        await db
          .from("diagnostics")
          .select("id")
          .eq("patient_id", patientId)
          .eq("kind", modality)
          .eq("status", "ordered")
          .order("ordered_at", { ascending: false })
          .limit(1),
      );
      const fields = {
        status: "received",
        body_region: e.report.body_region,
        laterality: e.report.laterality,
        findings,
        impression: e.impression,
        capture_id: v.capture_id,
      };
      if (open.length) {
        ok(await db.from("diagnostics").update(fields).eq("id", open[0].id));
      } else {
        ok(
          await db.from("diagnostics").insert({
            tenant_id: t,
            patient_id: patientId,
            kind: modality,
            ...fields,
            ordered_at: e.report.report_date ? new Date(e.report.report_date).toISOString() : new Date().toISOString(),
          }),
        );
      }
    }

    // 4. Tests ordered on a note
    if (v.ordered_tests.length) {
      ok(
        await db.from("diagnostics").insert(
          v.ordered_tests.map((kind) => ({ tenant_id: t, patient_id: patientId, kind, status: "ordered", body_region: e.report.body_region })),
        ),
      );
    }
    if ((e.doc_type === "handwritten_note" || e.doc_type === "referral_letter") && e.handwritten_text) {
      const p = check(await db.from("patients").select("notes").eq("id", patientId).single());
      const stamp = new Date().toISOString().slice(0, 10);
      const notes = [p.notes, `[${stamp}] ${e.handwritten_text}`].filter(Boolean).join("\n").slice(-20000);
      ok(await db.from("patients").update({ notes }).eq("id", patientId));
    }

    // 5. Mark capture saved
    ok(await db.from("captures").update({ status: "saved", reviewed: e, patient_id: patientId, doc_type: e.doc_type }).eq("id", v.capture_id));

    // 6. Optional Google Sheets append (never blocks the save)
    let sheets = "off";
    if (v.sync_to_sheets && ctx.settings.sheets_enabled && ctx.settings.sheet_id && sheetsConfigured()) {
      try {
        await appendRow(
          ctx.settings.sheet_id,
          ctx.settings.sheet_tab,
          buildSheetRow(e, { captureId: v.capture_id, capturedAt: new Date(), includeIdentifiers: ctx.settings.sheets_include_identifiers }),
        );
        await db.from("sheet_sync_log").insert({ tenant_id: t, capture_id: v.capture_id, status: "ok" });
        await db.rpc("log_phi_access", { p_tenant: t, p_table: "captures", p_record: v.capture_id, p_action: "SHEETS_APPEND" });
        sheets = "ok";
      } catch (err) {
        const code = err instanceof Error ? err.message.slice(0, 40) : "unknown";
        await db.from("sheet_sync_log").insert({ tenant_id: t, capture_id: v.capture_id, status: "failed", error_code: code });
        sheets = "failed";
      }
    }

    await db.rpc("generate_followups", { p_tenant: t });
    revalidatePath("/", "layout");
    return { ok: true, data: { patientId, sheets } };
  } catch (err) {
    return fail(err, "saveCapture");
  }
}

export async function discardCapture(captureId: string): Promise<ActionResult> {
  try {
    const ctx = await requireContext();
    ok(await ctx.supabase.from("captures").update({ status: "discarded" }).eq("id", uuid.parse(captureId)).eq("status", "pending_review"));
    return { ok: true };
  } catch (err) {
    return fail(err, "discardCapture");
  }
}

// ---------------------------------------------------------------------------
// Follow-ups
// ---------------------------------------------------------------------------
export async function refreshFollowups(): Promise<ActionResult<number>> {
  try {
    const ctx = await requireContext();
    const n = check(await ctx.supabase.rpc("generate_followups", { p_tenant: ctx.tenant.id })) as number;
    revalidatePath("/followups");
    return { ok: true, data: n };
  } catch (err) {
    return fail(err, "refreshFollowups");
  }
}

const FollowupUpdate = z.object({
  id: uuid,
  action: z.enum(["contacted", "done", "snooze", "dismiss", "reopen"]),
  snooze_days: z.coerce.number().int().min(1).max(90).optional(),
  notes: z.string().max(2000).optional(),
});

export async function updateFollowup(input: z.input<typeof FollowupUpdate>): Promise<ActionResult> {
  try {
    const ctx = await requireContext();
    const v = FollowupUpdate.parse(input);
    const db = ctx.supabase;
    const cur = check(await db.from("followups").select("contact_attempts, notes").eq("id", v.id).single());
    const now = new Date().toISOString();
    const notes = v.notes?.trim() ? [cur.notes, `[${now.slice(0, 10)}] ${v.notes.trim()}`].filter(Boolean).join("\n") : cur.notes;
    let patch: Record<string, unknown> = { notes };
    switch (v.action) {
      case "contacted":
        patch = { ...patch, last_contacted_at: now, contact_attempts: cur.contact_attempts + 1 };
        break;
      case "done":
        patch = { ...patch, status: "done", completed_at: now, completed_by: ctx.user.id };
        break;
      case "snooze":
        patch = { ...patch, status: "snoozed", snoozed_until: new Date(Date.now() + (v.snooze_days ?? 2) * 86400_000).toISOString() };
        break;
      case "dismiss":
        patch = { ...patch, status: "dismissed", completed_at: now, completed_by: ctx.user.id };
        break;
      case "reopen":
        patch = { ...patch, status: "open", snoozed_until: null, completed_at: null };
        break;
    }
    ok(await db.from("followups").update(patch).eq("id", v.id));
    revalidatePath("/followups");
    return { ok: true };
  } catch (err) {
    return fail(err, "updateFollowup");
  }
}

// ---------------------------------------------------------------------------
// Patients, visits, diagnostics, procedures
// ---------------------------------------------------------------------------
const PatientSchema = z.object({
  full_name: z.string().trim().min(1).max(200),
  clinic_patient_id: z.string().trim().max(60).optional().transform((s) => s || null),
  phone: z.string().trim().max(30).optional().transform((s) => s || null),
  // Blank stays blank (z.coerce would turn "" into 0).
  age_years: z.preprocess((v) => (v === "" || v === null ? undefined : v), z.coerce.number().int().min(0).max(130).optional()),
  sex: z.enum(["M", "F", "O", "U"]).optional().or(z.literal("").transform(() => undefined)),
  referral_source: z.string().trim().max(120).optional().transform((s) => s || null),
  referring_doctor_name: z.string().trim().max(200).optional().transform((s) => s || null),
  referring_doctor_clinic: z.string().trim().max(200).optional().transform((s) => s || null),
  referring_doctor_phone: z.string().trim().max(40).optional().transform((s) => s || null),
  referring_doctor_specialty: z.string().trim().max(120).optional().transform((s) => s || null),
  referring_doctor_notes: z.string().trim().max(2000).optional().transform((s) => s || null),
  log_visit: z.enum(["none", "new", "follow_up"]).default("new"),
});

export async function createPatient(formData: FormData) {
  const ctx = await requireContext();
  const v = PatientSchema.safeParse(Object.fromEntries(formData));
  if (!v.success) redirect("/patients?e=invalid");
  const { log_visit, ...p } = v.data;
  const res = await ctx.supabase.from("patients").insert({ tenant_id: ctx.tenant.id, ...p }).select("id").single();
  if (res.error) redirect(res.error.code === "23505" ? "/patients?e=duplicate" : "/patients?e=failed");
  if (log_visit !== "none") {
    await ctx.supabase.from("visits").insert({ tenant_id: ctx.tenant.id, patient_id: res.data.id, visit_type: log_visit, referral_source: p.referral_source });
  }
  redirect(`/patients/${res.data.id}`);
}

const PatientAction = z.discriminatedUnion("op", [
  z.object({ op: z.literal("visit"), patient_id: uuid, visit_type: z.enum(["new", "follow_up", "procedure", "review"]) }),
  z.object({
    op: z.literal("order"),
    patient_id: uuid,
    kind: z.enum(["blood", "xray", "mri", "ct", "usg", "other"]),
    body_region: z.string().max(100).optional(),
  }),
  z.object({ op: z.literal("diagnostic_status"), patient_id: uuid, id: uuid, status: z.enum(["ordered", "received", "discussed"]) }),
  z.object({
    op: z.literal("procedure"),
    patient_id: uuid,
    kind: z.enum(["prp", "biologic", "surgery", "injection", "physio", "other"]),
    status: z.enum(["recommended", "booked", "done"]),
    body_region: z.string().max(100).optional(),
    booked_for: z.string().optional(),
  }),
  z.object({
    op: z.literal("procedure_status"),
    patient_id: uuid,
    id: uuid,
    status: z.enum(["recommended", "booked", "done", "declined", "cancelled"]),
    booked_for: z.string().optional(),
  }),
]);

export async function patientAction(input: z.input<typeof PatientAction>): Promise<ActionResult> {
  try {
    const ctx = await requireContext();
    const v = PatientAction.parse(input);
    const db = ctx.supabase;
    const t = ctx.tenant.id;
    const when = (s?: string) => (s ? new Date(s).toISOString() : null);
    switch (v.op) {
      case "visit":
        ok(await db.from("visits").insert({ tenant_id: t, patient_id: v.patient_id, visit_type: v.visit_type }));
        break;
      case "order":
        ok(await db.from("diagnostics").insert({ tenant_id: t, patient_id: v.patient_id, kind: v.kind, body_region: v.body_region || null }));
        break;
      case "diagnostic_status":
        ok(await db.from("diagnostics").update({ status: v.status }).eq("id", v.id));
        break;
      case "procedure":
        ok(
          await db.from("procedures").insert({
            tenant_id: t,
            patient_id: v.patient_id,
            kind: v.kind,
            status: v.status,
            body_region: v.body_region || null,
            booked_for: when(v.booked_for),
          }),
        );
        break;
      case "procedure_status": {
        const patch: Record<string, unknown> = { status: v.status };
        if (v.booked_for) patch.booked_for = when(v.booked_for);
        ok(await db.from("procedures").update(patch).eq("id", v.id));
        break;
      }
    }
    await db.rpc("generate_followups", { p_tenant: t });
    revalidatePath(`/patients/${v.patient_id}`);
    return { ok: true };
  } catch (err) {
    return fail(err, "patientAction");
  }
}

// ---------------------------------------------------------------------------
// MRI-to-Care Planner (decision support; clinician sign-off required)
// ---------------------------------------------------------------------------
const DraftPlan = z.object({ patient_id: uuid, diagnostic_id: uuid.nullable(), context: ClinicalContextSchema });

export async function draftCarePlan(input: z.input<typeof DraftPlan>): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireContext();
    const v = DraftPlan.parse(input);
    const db = ctx.supabase;
    let findings: Finding[] = [];
    let impression: string | null = null;
    if (v.diagnostic_id) {
      const d = check(await db.from("diagnostics").select("findings, impression, body_region").eq("id", v.diagnostic_id).single());
      findings = (d.findings?.imaging_findings ?? []) as Finding[];
      impression = d.impression;
      if (!v.context.body_region && d.body_region) v.context.body_region = d.body_region;
    }
    const suggestion = suggestCarePlan(findings, impression, v.context);
    let source: "rules" | "rules+ai" = "rules";
    if (carePlannerAiEnabled()) {
      try {
        await addAiNotes(suggestion, findings, impression, v.context);
        source = "rules+ai";
        await db.rpc("log_phi_access", { p_tenant: ctx.tenant.id, p_table: "diagnostics", p_record: v.diagnostic_id, p_action: "AI_SUGGEST" });
      } catch {
        // AI is optional — rules output stands on its own.
      }
    }
    const row = check(
      await db
        .from("care_plans")
        .insert({
          tenant_id: ctx.tenant.id,
          patient_id: v.patient_id,
          diagnostic_id: v.diagnostic_id,
          clinical_context: v.context,
          suggestions: suggestion,
          suggestion_source: source,
        })
        .select("id")
        .single(),
    );
    revalidatePath("/care-planner");
    return { ok: true, data: { id: row.id } };
  } catch (err) {
    return fail(err, "draftCarePlan");
  }
}

const SignOff = z.object({
  id: uuid,
  decision: z.enum(["signed_off", "declined"]),
  selected_pathway: z.enum(["conservative", "prp_biologics", "surgical_eval"]).nullable(),
  clinician_notes: z.string().max(4000).optional(),
  create_lead: z.boolean().default(true),
});

export async function signOffCarePlan(input: z.input<typeof SignOff>): Promise<ActionResult> {
  try {
    const ctx = await requireContext();
    if (!canSignOff(ctx.role)) throw new UserFacingError("Only a clinician can sign off a care plan.", 403);
    const v = SignOff.parse(input);
    const db = ctx.supabase;
    const plan = check(
      await db.from("care_plans").update({
        status: v.decision,
        selected_pathway: v.selected_pathway,
        clinician_notes: v.clinician_notes ?? null,
      }).eq("id", v.id).select("patient_id, diagnostic_id, clinical_context").single(),
    );
    // Record the recommendation as a tracked lead (drives the 30-day unbooked follow-up).
    const region = (plan.clinical_context as { body_region?: string })?.body_region || null;
    if (v.decision === "signed_off" && v.create_lead && v.selected_pathway === "prp_biologics") {
      ok(await db.from("procedures").insert({ tenant_id: ctx.tenant.id, patient_id: plan.patient_id, care_plan_id: v.id, kind: "prp", status: "recommended", body_region: region }));
    }
    if (v.decision === "signed_off" && v.create_lead && v.selected_pathway === "surgical_eval") {
      // Surgery advised -> waiting list (reminder if not scheduled after N days).
      ok(await db.from("surgeries").insert({ tenant_id: ctx.tenant.id, patient_id: plan.patient_id, care_plan_id: v.id, status: "advised", body_region: region }));
    }
    if (plan.diagnostic_id) {
      await db.from("diagnostics").update({ status: "discussed" }).eq("id", plan.diagnostic_id).neq("status", "discussed");
    }
    await db.rpc("generate_followups", { p_tenant: ctx.tenant.id });
    revalidatePath("/care-planner");
    return { ok: true };
  } catch (err) {
    return fail(err, "signOffCarePlan");
  }
}

// ---------------------------------------------------------------------------
// Settings (owner only — also enforced by RLS)
// ---------------------------------------------------------------------------
async function requireOwner() {
  const ctx = await requireContext();
  if (ctx.role !== "owner") throw new UserFacingError("Only the clinic owner can change settings.", 403);
  return ctx;
}

const Branding = z.object({
  name: z.string().trim().min(2).max(120),
  theme_color: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  logo_url: z.string().trim().url().startsWith("https://").max(500).optional().or(z.literal("").transform(() => null)),
  clinic_phone: z.string().trim().max(30).optional().transform((s) => s || null),
});

export async function updateBranding(input: z.input<typeof Branding>): Promise<ActionResult> {
  try {
    const ctx = await requireOwner();
    const v = Branding.parse(input);
    ok(await ctx.supabase.from("tenants").update(v).eq("id", ctx.tenant.id));
    revalidatePath("/", "layout");
    return { ok: true };
  } catch (err) {
    return fail(err, "updateBranding");
  }
}

const Thresholds = z.object({
  blood_overdue_hours: z.coerce.number().int().min(1).max(720),
  imaging_overdue_days: z.coerce.number().int().min(1).max(60),
  mri_discussion_days: z.coerce.number().int().min(0).max(60),
  post_procedure_checkin_days: z.array(z.coerce.number().int().min(1).max(365)).min(1).max(8),
  unbooked_lead_days: z.coerce.number().int().min(1).max(365),
  surgery_pending_days: z.coerce.number().int().min(1).max(365),
  digest_hour: z.coerce.number().int().min(0).max(23),
  timezone: z.string().min(3).max(60).refine((tz) => {
    try {
      new Intl.DateTimeFormat("en", { timeZone: tz });
      return true;
    } catch {
      return false;
    }
  }),
  digest_webhook_url: z.string().trim().url().startsWith("https://").optional().or(z.literal("").transform(() => null)),
});

export async function updateThresholds(input: z.input<typeof Thresholds>): Promise<ActionResult> {
  try {
    const ctx = await requireOwner();
    const v = Thresholds.parse(input);
    v.post_procedure_checkin_days = [...new Set(v.post_procedure_checkin_days)].sort((a, b) => a - b);
    ok(await ctx.supabase.from("tenant_settings").update(v).eq("tenant_id", ctx.tenant.id));
    revalidatePath("/settings");
    return { ok: true };
  } catch (err) {
    return fail(err, "updateThresholds");
  }
}

const SheetsSettings = z.object({
  sheets_enabled: z.boolean(),
  sheet_id: z
    .string()
    .trim()
    .transform((s) => s.match(/\/d\/([A-Za-z0-9_-]{20,100})/)?.[1] ?? s) // accept a full sheet URL
    .pipe(z.string().regex(/^[A-Za-z0-9_-]{20,100}$/).or(z.literal("")))
    .transform((s) => s || null),
  sheet_tab: z.string().trim().min(1).max(80),
  sheets_include_identifiers: z.boolean(),
});

export async function updateSheets(input: z.input<typeof SheetsSettings>): Promise<ActionResult<{ tested: boolean }>> {
  try {
    const ctx = await requireOwner();
    const v = SheetsSettings.parse(input);
    if (v.sheets_enabled && !v.sheet_id) throw new UserFacingError("Paste the Google Sheet link or ID first.");
    let tested = false;
    if (v.sheets_enabled && v.sheet_id) {
      if (!sheetsConfigured()) throw new UserFacingError("Google Sheets isn't configured on the server yet (service account missing).");
      try {
        await ensureHeader(v.sheet_id, v.sheet_tab, SHEET_HEADERS);
        tested = true;
      } catch {
        throw new UserFacingError(
          `Couldn't reach that sheet. Share it with ${process.env.GOOGLE_SA_EMAIL} as Editor and make sure a tab named "${v.sheet_tab}" exists.`,
        );
      }
    }
    ok(await ctx.supabase.from("tenant_settings").update(v).eq("tenant_id", ctx.tenant.id));
    revalidatePath("/settings");
    return { ok: true, data: { tested } };
  } catch (err) {
    return fail(err, "updateSheets");
  }
}

const Templates = z.record(
  z.enum(["blood_overdue", "imaging_overdue", "mri_discussion", "post_procedure_checkin", "unbooked_lead", "manual"]),
  z.string().max(1000),
);

export async function updateTemplates(input: z.input<typeof Templates>): Promise<ActionResult> {
  try {
    const ctx = await requireOwner();
    const v = Templates.parse(input);
    const cleaned = Object.fromEntries(Object.entries(v).filter(([, s]) => s.trim().length > 0));
    ok(await ctx.supabase.from("tenant_settings").update({ outreach_templates: cleaned }).eq("tenant_id", ctx.tenant.id));
    revalidatePath("/settings");
    return { ok: true };
  } catch (err) {
    return fail(err, "updateTemplates");
  }
}

const Invite = z.object({ email: z.string().trim().email(), role: z.enum(["clinician", "staff", "owner"]), display_name: z.string().max(120).optional() });

export async function inviteMember(input: z.input<typeof Invite>): Promise<ActionResult> {
  try {
    const ctx = await requireOwner();
    const v = Invite.parse(input);
    const admin = createAdminClient(); // needed only to create/look up the auth user
    const origin = process.env.NEXT_PUBLIC_SITE_URL;
    const inv = await admin.auth.admin.inviteUserByEmail(v.email, origin ? { redirectTo: `${origin}/auth/callback` } : undefined);
    let userId = inv.data.user?.id;
    if (!userId) {
      // Already registered: find by email.
      const list = await admin.auth.admin.listUsers({ perPage: 1000 });
      userId = list.data.users.find((u) => u.email?.toLowerCase() === v.email.toLowerCase())?.id;
    }
    if (!userId) throw new UserFacingError("Couldn't invite that email address.");
    // Membership insert runs as the owner (RLS-checked), not as service role.
    const res = await ctx.supabase
      .from("memberships")
      .upsert({ tenant_id: ctx.tenant.id, user_id: userId, role: v.role, display_name: v.display_name || null });
    ok(res);
    revalidatePath("/settings");
    return { ok: true };
  } catch (err) {
    return fail(err, "inviteMember");
  }
}

// ---------------------------------------------------------------------------
// Records sheet: inline edits (whitelisted fields only; audited by trigger)
// ---------------------------------------------------------------------------
const PatientField = z.discriminatedUnion("field", [
  z.object({ id: uuid, field: z.literal("full_name"), value: z.string().trim().min(1).max(200) }),
  z.object({ id: uuid, field: z.literal("clinic_patient_id"), value: z.string().trim().max(60).transform((s) => s || null) }),
  z.object({ id: uuid, field: z.literal("phone"), value: z.string().trim().max(30).transform((s) => s || null) }),
  z.object({ id: uuid, field: z.literal("referral_source"), value: z.string().trim().max(120).transform((s) => s || null) }),
  z.object({ id: uuid, field: z.literal("referring_doctor_name"), value: z.string().trim().max(200).transform((s) => s || null) }),
  z.object({ id: uuid, field: z.literal("referring_doctor_clinic"), value: z.string().trim().max(200).transform((s) => s || null) }),
  z.object({ id: uuid, field: z.literal("referring_doctor_phone"), value: z.string().trim().max(40).transform((s) => s || null) }),
  z.object({ id: uuid, field: z.literal("referring_doctor_specialty"), value: z.string().trim().max(120).transform((s) => s || null) }),
  z.object({ id: uuid, field: z.literal("referring_doctor_notes"), value: z.string().trim().max(2000).transform((s) => s || null) }),
  z.object({
    id: uuid,
    field: z.literal("age_years"),
    value: z.string().trim().transform((s, ctx) => {
      if (!s) return null;
      const n = Number(s);
      if (!Number.isInteger(n) || n < 0 || n > 130) {
        ctx.addIssue({ code: "custom", message: "age 0–130" });
        return z.NEVER;
      }
      return n;
    }),
  }),
  z.object({ id: uuid, field: z.literal("sex"), value: z.enum(["", "M", "F", "O", "U"]).transform((s) => s || null) }),
]);

const FIELD_HELP: Record<string, string> = {
  full_name: "Name can't be empty.",
  clinic_patient_id: "UHID must be 60 characters or fewer.",
  phone: "Phone must be 30 characters or fewer.",
  referral_source: "Referral must be 120 characters or fewer.",
  referring_doctor_name: "Referring doctor name must be 200 characters or fewer.",
  referring_doctor_clinic: "Clinic must be 200 characters or fewer.",
  referring_doctor_phone: "Phone must be 40 characters or fewer.",
  referring_doctor_specialty: "Specialty must be 120 characters or fewer.",
  referring_doctor_notes: "Notes must be 2000 characters or fewer.",
  age_years: "Age must be a whole number from 0 to 130.",
  sex: "Choose M, F or Other.",
};

export async function updatePatientField(input: z.input<typeof PatientField>): Promise<ActionResult> {
  try {
    const ctx = await requireContext();
    const parsed = PatientField.safeParse(input);
    if (!parsed.success) throw new UserFacingError(FIELD_HELP[String(input?.field)] ?? "Please check the value.");
    const v = parsed.data;
    const res = await ctx.supabase.from("patients").update({ [v.field]: v.value }).eq("id", v.id);
    if (res.error?.code === "23505") throw new UserFacingError("Another patient already has that UHID.");
    ok(res);
    revalidatePath("/records");
    return { ok: true };
  } catch (err) {
    return fail(err, "updatePatientField");
  }
}


// ---------------------------------------------------------------------------
// Surgical module: plan -> waiting -> operation record -> discharge -> reviews
// ---------------------------------------------------------------------------
const optText = (max: number) => z.string().trim().max(max).optional().nullable().transform((s) => s || null);
const optDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional().nullable().or(z.literal("").transform(() => null)).transform((s) => s || null);
const ImplantSchema = z.object({
  name: z.string().trim().min(1).max(200),
  manufacturer: optText(120),
  size: optText(60),
  lot: optText(80),
  quantity: z.coerce.number().int().min(1).max(50).optional().nullable(),
});
const SurgeryFields = z.object({
  status: z.enum(["advised", "scheduled", "done", "declined", "cancelled"]).optional(),
  procedure_name: optText(300),
  body_region: optText(100),
  laterality: z.enum(["left", "right", "bilateral", "na"]).optional().nullable().or(z.literal("").transform(() => null)),
  pre_op_diagnosis: optText(2000),
  post_op_diagnosis: optText(2000),
  hospital: optText(200),
  scheduled_for: z.string().optional().nullable().transform((s) => (s ? new Date(s).toISOString() : null)),
  surgery_date: optDate,
  surgeon: optText(200),
  assistants: optText(300),
  anaesthesia: optText(120),
  operative_notes: optText(20000),
  complications: optText(4000),
  implants: z.array(ImplantSchema).max(40).optional(),
  admission_date: optDate,
  discharge_date: optDate,
  discharge_summary: optText(20000),
  discharge_advice: optText(4000),
});
export type SurgeryInput = z.input<typeof SurgeryFields>;

export async function adviseSurgery(input: { patient_id: string } & SurgeryInput): Promise<ActionResult<{ id: string }>> {
  try {
    const ctx = await requireContext();
    const { patient_id, ...rest } = input;
    const v = SurgeryFields.parse(rest);
    const row = check(
      await ctx.supabase.from("surgeries").insert({ tenant_id: ctx.tenant.id, patient_id: uuid.parse(patient_id), status: "advised", ...v }).select("id").single(),
    );
    await ctx.supabase.rpc("generate_followups", { p_tenant: ctx.tenant.id });
    revalidatePath(`/patients/${patient_id}`);
    revalidatePath("/surgery");
    return { ok: true, data: { id: row.id } };
  } catch (err) {
    return fail(err, "adviseSurgery");
  }
}

export async function updateSurgery(id: string, input: SurgeryInput): Promise<ActionResult> {
  try {
    const ctx = await requireContext();
    const v = SurgeryFields.parse(input);
    const patch = Object.fromEntries(Object.entries(v).filter(([, x]) => x !== undefined));
    ok(await ctx.supabase.from("surgeries").update(patch).eq("id", uuid.parse(id)));
    await ctx.supabase.rpc("generate_followups", { p_tenant: ctx.tenant.id });
    revalidatePath(`/surgery/${id}`);
    revalidatePath("/surgery");
    return { ok: true };
  } catch (err) {
    return fail(err, "updateSurgery");
  }
}

const ReviewAdd = z.object({
  surgery_id: uuid,
  reviews: z.array(z.object({ due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/), label: z.string().trim().min(1).max(120) })).min(1).max(20),
});

export async function addReviews(input: z.input<typeof ReviewAdd>): Promise<ActionResult> {
  try {
    const ctx = await requireContext();
    const v = ReviewAdd.parse(input);
    const s = check(await ctx.supabase.from("surgeries").select("patient_id").eq("id", v.surgery_id).single());
    ok(
      await ctx.supabase.from("surgery_reviews").insert(
        v.reviews.map((r) => ({ tenant_id: ctx.tenant.id, patient_id: s.patient_id, surgery_id: v.surgery_id, ...r })),
      ),
    );
    await ctx.supabase.rpc("generate_followups", { p_tenant: ctx.tenant.id });
    revalidatePath(`/surgery/${v.surgery_id}`);
    revalidatePath("/surgery");
    return { ok: true };
  } catch (err) {
    return fail(err, "addReviews");
  }
}

const ReviewUpdate = z.object({
  id: uuid,
  status: z.enum(["due", "done", "missed", "cancelled"]).optional(),
  notes: optText(8000),
  due_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
});

export async function updateReview(input: z.input<typeof ReviewUpdate>): Promise<ActionResult> {
  try {
    const ctx = await requireContext();
    const v = ReviewUpdate.parse(input);
    const { id, ...rest } = v;
    const patch = Object.fromEntries(Object.entries(rest).filter(([, x]) => x !== undefined));
    ok(await ctx.supabase.from("surgery_reviews").update(patch).eq("id", id));
    await ctx.supabase.rpc("generate_followups", { p_tenant: ctx.tenant.id });
    revalidatePath("/surgery");
    return { ok: true };
  } catch (err) {
    return fail(err, "updateReview");
  }
}
