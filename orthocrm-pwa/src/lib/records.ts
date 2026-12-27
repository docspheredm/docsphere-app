export type SheetRow = {
  id: string;
  full_name: string;
  clinic_patient_id: string | null;
  phone: string | null;
  age_years: number | null;
  sex: string | null;
  referral_source: string | null;
  created_at: string;
  last_visit: string | null;
  visit_count: number;
  last_test: string | null;
  last_test_status: string | null;
  last_test_region: string | null;
  last_test_at: string | null;
  last_procedure: string | null;
  last_procedure_status: string | null;
  open_followups: number;
  referring_doctor_name: string | null;
  referring_doctor_clinic: string | null;
};

export const SHEET_COLUMNS = [
  "full_name", "clinic_patient_id", "phone", "age_years", "sex", "referral_source",
  "last_visit", "visit_count", "last_test", "last_test_status", "last_test_region",
  "last_procedure", "last_procedure_status", "open_followups",
  "referring_doctor_name", "referring_doctor_clinic", "created_at",
] as const;
export const SHEET_SELECT = ["id", ...SHEET_COLUMNS].join(", ");
