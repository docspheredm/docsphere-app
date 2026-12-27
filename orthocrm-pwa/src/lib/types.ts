export type Role = "owner" | "clinician" | "staff";

export type Tenant = {
  id: string;
  name: string;
  theme_color: string;
  logo_url: string | null;
  clinic_phone: string | null;
  kind: "individual" | "clinic";
};

export type TenantSettings = {
  tenant_id: string;
  blood_overdue_hours: number;
  imaging_overdue_days: number;
  mri_discussion_days: number;
  post_procedure_checkin_days: number[];
  unbooked_lead_days: number;
  surgery_pending_days: number;
  digest_hour: number;
  timezone: string;
  sheets_enabled: boolean;
  sheet_id: string | null;
  sheet_tab: string;
  sheets_include_identifiers: boolean;
  digest_webhook_url: string | null;
  outreach_templates: Partial<Record<FollowupKind, string>>;
};

export type FollowupKind =
  | "blood_overdue"
  | "imaging_overdue"
  | "mri_discussion"
  | "post_procedure_checkin"
  | "unbooked_lead"
  | "surgery_pending"
  | "post_op_review"
  | "manual";

export type FollowupStatus = "open" | "snoozed" | "done" | "dismissed" | "resolved";

export type FollowupRow = {
  id: string;
  patient_id: string;
  kind: FollowupKind;
  status: FollowupStatus;
  due_at: string;
  snoozed_until: string | null;
  last_contacted_at: string | null;
  contact_attempts: number;
  notes: string | null;
  due_key: string;
  full_name: string;
  phone: string | null;
  clinic_patient_id: string | null;
  source_kind: string | null;
  body_region: string | null;
  days_overdue: number;
};

export type Pathway = "conservative" | "prp_biologics" | "surgical_eval";

export type Implant = { name: string; manufacturer?: string | null; size?: string | null; lot?: string | null; quantity?: number | null };
export type SurgeryStatus = "advised" | "scheduled" | "done" | "declined" | "cancelled";
