import type { Extraction } from "@/lib/vision/schema";

export const SHEET_HEADERS = [
  "Captured at",
  "Capture ref",
  "Document type",
  "Patient ID",
  "Patient name",
  "Phone",
  "Age",
  "Sex",
  "Referral source",
  "Report date",
  "Modality",
  "Body region",
  "Laterality",
  "Key findings",
  "Impression",
  "Abnormal blood results",
] as const;

/** Prevent spreadsheet formula injection from OCR'd text. */
export function cell(v: unknown): string {
  if (v === null || v === undefined) return "";
  const s = String(v).replace(/[\r\n]+/g, " ").slice(0, 2000);
  return /^[=+\-@\t]/.test(s) ? `'${s}` : s;
}

export function buildSheetRow(
  e: Extraction,
  opts: { captureId: string; capturedAt: Date; includeIdentifiers: boolean },
): string[] {
  const findings = e.imaging_findings.map((f) => `${f.structure}: ${f.finding}${f.grade ? ` (${f.grade})` : ""}`).join("; ");
  const abnormal = e.blood_results
    .filter((b) => b.flag !== "normal" && b.flag !== "unknown")
    .map((b) => `${b.test} ${b.value}${b.unit ? ` ${b.unit}` : ""} [${b.flag}]`)
    .join("; ");
  const id = opts.includeIdentifiers;
  return [
    opts.capturedAt.toISOString(),
    opts.captureId.slice(0, 8),
    e.doc_type,
    id ? e.patient.clinic_patient_id : "",
    id ? e.patient.full_name : "",
    id ? e.patient.phone : "",
    e.patient.age_years ?? "",
    e.patient.sex ?? "",
    e.patient.referral_source,
    e.report.report_date,
    e.report.modality,
    e.report.body_region,
    e.report.laterality,
    findings,
    e.impression,
    abnormal,
  ].map(cell);
}

export function templateCsv(): string {
  return SHEET_HEADERS.map((h) => `"${h}"`).join(",") + "\n";
}
