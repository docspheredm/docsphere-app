import { z } from "zod";

/**
 * One Gemini call both classifies the photo and extracts structured data
 * (cheaper than classify-then-extract). The clinician ALWAYS reviews/edits the
 * result before anything is saved.
 */
export const DOC_TYPES = [
  "registration_sticker",
  "handwritten_note",
  "referral_letter",
  "blood_report",
  "xray_report",
  "mri_report",
  "ct_report",
  "xray_image",
  "mri_image",
  "ct_image",
  "other",
] as const;

/** Photos/screenshots of the scan itself (film, monitor, viewer) rather than a written report. */
export const SCAN_IMAGE_TYPES: DocType[] = ["xray_image", "mri_image", "ct_image"];
export const REPORT_TYPES: DocType[] = ["blood_report", "xray_report", "mri_report", "ct_report"];
export type DocType = (typeof DOC_TYPES)[number];

export const DOC_TYPE_LABEL: Record<DocType, string> = {
  registration_sticker: "Registration sticker",
  handwritten_note: "Handwritten note",
  referral_letter: "Referral letter",
  blood_report: "Blood report",
  xray_report: "X-ray report",
  mri_report: "MRI report",
  ct_report: "CT report",
  xray_image: "X-ray image",
  mri_image: "MRI image",
  ct_image: "CT scan image",
  other: "Other document",
};

const nullableStr = z.string().trim().max(2000).nullable().catch(null);

export const ReferringDoctorSchema = z
  .object({
    name: nullableStr,
    clinic: nullableStr,
    phone: nullableStr,
    specialty: nullableStr,
    reason: nullableStr,
  })
  .catch({ name: null, clinic: null, phone: null, specialty: null, reason: null });
export type ReferringDoctor = z.infer<typeof ReferringDoctorSchema>;

export const BloodResultSchema = z.object({
  test: z.string().trim().min(1).max(200),
  value: z.string().trim().max(100).catch(""),
  unit: nullableStr,
  reference_range: nullableStr,
  flag: z.enum(["high", "low", "normal", "critical", "unknown"]).catch("unknown"),
});

export const ImagingFindingSchema = z.object({
  structure: z.string().trim().min(1).max(200),
  finding: z.string().trim().min(1).max(1000),
  grade: nullableStr,
  severity: z.enum(["mild", "moderate", "severe", "unknown"]).catch("unknown"),
});

export const ExtractionSchema = z.object({
  doc_type: z.enum(DOC_TYPES).catch("other"),
  confidence: z.number().min(0).max(1).catch(0),
  patient: z
    .object({
      full_name: nullableStr,
      clinic_patient_id: nullableStr,
      age_years: z.number().int().min(0).max(130).nullable().catch(null),
      sex: z.enum(["M", "F", "O", "U"]).nullable().catch(null),
      dob: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().catch(null),
      phone: nullableStr,
      referral_source: nullableStr,
    })
    .catch({ full_name: null, clinic_patient_id: null, age_years: null, sex: null, dob: null, phone: null, referral_source: null }),
  report: z
    .object({
      report_date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().catch(null),
      facility: nullableStr,
      modality: z.enum(["blood", "xray", "mri", "ct", "usg", "other"]).nullable().catch(null),
      body_region: nullableStr,
      laterality: z.enum(["left", "right", "bilateral", "na"]).nullable().catch(null),
    })
    .catch({ report_date: null, facility: null, modality: null, body_region: null, laterality: null }),
  referring_doctor: ReferringDoctorSchema.default({ name: null, clinic: null, phone: null, specialty: null, reason: null }),
  blood_results: z.array(BloodResultSchema).max(100).catch([]),
  imaging_findings: z.array(ImagingFindingSchema).max(50).catch([]),
  impression: nullableStr,
  handwritten_text: nullableStr,
  warnings: z.array(z.string().max(300)).max(20).catch([]),
});
export type Extraction = z.infer<typeof ExtractionSchema>;

/** Lenient parse: bad individual fields become null rather than failing the whole capture. */
export function normalizeExtraction(raw: unknown): Extraction {
  const parsed = ExtractionSchema.parse(raw ?? {});
  if (parsed.patient.phone) {
    const digits = parsed.patient.phone.replace(/[^\d+]/g, "");
    parsed.patient.phone = digits.length >= 7 ? digits : null;
  }
  // Infer modality from doc type when the model left it blank.
  if (!parsed.report.modality) {
    const t = parsed.doc_type;
    parsed.report.modality =
      t === "blood_report" ? "blood"
      : t === "xray_report" || t === "xray_image" ? "xray"
      : t === "mri_report" || t === "mri_image" ? "mri"
      : t === "ct_report" || t === "ct_image" ? "ct"
      : null;
  }
  // A scan image carries no written findings: never keep model-invented ones.
  if (SCAN_IMAGE_TYPES.includes(parsed.doc_type)) {
    parsed.imaging_findings = [];
    parsed.impression = null;
  }
  // "Dr X" written as referral source also names the referring doctor.
  const ref = parsed.patient.referral_source;
  if (!parsed.referring_doctor.name && ref && /^(dr\.?|doctor)\s/i.test(ref)) parsed.referring_doctor.name = ref;
  return parsed;
}

/** Gemini responseSchema (OpenAPI subset) mirroring ExtractionSchema. */
const S = (description?: string) => ({ type: "STRING", nullable: true, ...(description ? { description } : {}) });
export const GEMINI_EXTRACTION_SCHEMA = {
  type: "OBJECT",
  properties: {
    doc_type: { type: "STRING", enum: [...DOC_TYPES] },
    confidence: { type: "NUMBER", description: "0..1 overall confidence in the extraction" },
    patient: {
      type: "OBJECT",
      properties: {
        full_name: S(),
        clinic_patient_id: S("UHID / MRN / registration number exactly as printed"),
        age_years: { type: "INTEGER", nullable: true },
        sex: { type: "STRING", enum: ["M", "F", "O", "U"], nullable: true },
        dob: S("YYYY-MM-DD"),
        phone: S(),
        referral_source: S("How the patient came: e.g. 'Dr Rao', 'Google', 'walk-in', if written"),
      },
    },
    referring_doctor: {
      type: "OBJECT",
      description: "The doctor who referred the patient, if the document names one (e.g. 'Ref by Dr X', referral letter author)",
      properties: {
        name: S("referring doctor's name as written, e.g. Dr A. Kumar"),
        clinic: S("their hospital / clinic"),
        phone: S("their phone"),
        specialty: S("their specialty if stated"),
        reason: S("reason for referral, verbatim, if a referral letter"),
      },
    },
    report: {
      type: "OBJECT",
      properties: {
        report_date: S("YYYY-MM-DD"),
        facility: S("lab or imaging centre name"),
        modality: { type: "STRING", enum: ["blood", "xray", "mri", "ct", "usg", "other"], nullable: true },
        body_region: S("e.g. knee, shoulder, lumbar spine"),
        laterality: { type: "STRING", enum: ["left", "right", "bilateral", "na"], nullable: true },
      },
    },
    blood_results: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          test: { type: "STRING" },
          value: { type: "STRING" },
          unit: S(),
          reference_range: S(),
          flag: { type: "STRING", enum: ["high", "low", "normal", "critical", "unknown"] },
        },
        required: ["test", "value", "flag"],
      },
    },
    imaging_findings: {
      type: "ARRAY",
      items: {
        type: "OBJECT",
        properties: {
          structure: { type: "STRING", description: "anatomical structure, e.g. medial meniscus" },
          finding: { type: "STRING", description: "finding verbatim or closely paraphrased" },
          grade: S("grade/classification as written, e.g. Grade III, KL 2, partial-thickness"),
          severity: { type: "STRING", enum: ["mild", "moderate", "severe", "unknown"] },
        },
        required: ["structure", "finding", "severity"],
      },
    },
    impression: S("report impression / conclusion verbatim"),
    handwritten_text: S("transcription of handwriting; for a referral letter, the letter's main body text"),
    warnings: { type: "ARRAY", items: { type: "STRING" }, description: "illegible parts, ambiguity" },
  },
  required: ["doc_type", "confidence", "patient", "referring_doctor", "report", "blood_results", "imaging_findings", "warnings"],
} as const;

export const EXTRACTION_SYSTEM_PROMPT = `You are a meticulous medical-records data-entry assistant for an orthopaedic and regenerative-medicine clinic.
You receive ONE photo or PDF: a patient registration sticker, a handwritten clinical note, a referral letter, a blood/lab report, an X-ray / MRI / CT report, or an image of the scan itself (an X-ray film, an MRI or CT image on a film, monitor or viewer screenshot).
Tasks:
1. Classify doc_type.
2. Extract ONLY information that is visibly present. Copy values verbatim (numbers, units, grades). Never guess, infer, or invent values; use null or empty arrays when absent or unreadable, and add a short note to "warnings".
3. Dates as YYYY-MM-DD (assume DD/MM/YYYY ordering when ambiguous and add a warning).
4. For blood reports, list every test row with its flag relative to the printed reference range.
5. For imaging reports, list each finding per structure with the grade exactly as written; put the report's impression/conclusion in "impression".
6. For a scan IMAGE (xray_image / mri_image / ct_image): read only the printed text overlays — patient name, ID, age/sex, study date, centre, body part, side — and set modality. Leave imaging_findings empty and impression null: do not describe or interpret the image.
7. If the document names a referring doctor ("Ref by Dr …", "Referred by", referral letter author), fill referring_doctor. For a referral letter, also put the letter's main body (history, findings, request) in handwritten_text.
8. A PDF may have several pages: read all of them.
9. Do NOT provide diagnoses, interpretations, treatment advice, or opinions. You are transcribing, not diagnosing.
10. Set confidence lower when the photo is blurred, cropped, or handwriting is hard to read.`;
