import type { FollowupKind } from "@/lib/types";

/**
 * Patient outreach templates. Defaults deliberately contain NO clinical detail
 * (no test names, diagnoses or results) — a message can be seen by others on
 * the patient's phone and travels through third-party messaging apps.
 * Placeholders: {first_name} {clinic_name} {clinic_phone}
 */
export const DEFAULT_TEMPLATES: Record<FollowupKind, string> = {
  blood_overdue:
    "Hello {first_name}, this is {clinic_name}. We haven't received your recent test results yet. Could you share them or let us know when they'll be ready? Call us on {clinic_phone}.",
  imaging_overdue:
    "Hello {first_name}, this is {clinic_name}. Has your scan report come through? Please send it or bring it to your next visit so the doctor can review it. {clinic_phone}",
  mri_discussion:
    "Hello {first_name}, this is {clinic_name}. The doctor would like to go over your report with you. Please call {clinic_phone} to book a convenient time.",
  post_procedure_checkin:
    "Hello {first_name}, this is {clinic_name} checking in after your recent treatment. How are you feeling? Reply here or call {clinic_phone} if you have any concerns.",
  unbooked_lead:
    "Hello {first_name}, this is {clinic_name}. Just following up on the treatment options the doctor discussed with you. We're happy to answer any questions — call {clinic_phone}.",
  surgery_pending:
    "Hello {first_name}, this is {clinic_name}. Following up on the treatment plan the doctor discussed with you — we'd be glad to help you schedule it or answer any questions. Call {clinic_phone}.",
  post_op_review:
    "Hello {first_name}, this is {clinic_name}. A reminder that your review with the doctor is due. Please call {clinic_phone} to confirm a time.",
  manual: "Hello {first_name}, this is {clinic_name}. Please call us on {clinic_phone} at your convenience.",
};

export const FOLLOWUP_LABEL: Record<FollowupKind, string> = {
  blood_overdue: "Blood report overdue",
  imaging_overdue: "X-ray / imaging report overdue",
  mri_discussion: "MRI to discuss",
  post_procedure_checkin: "Post-procedure check-in",
  unbooked_lead: "Unbooked procedure lead",
  surgery_pending: "Waiting for surgery",
  post_op_review: "Post-op review due",
  manual: "Manual follow-up",
};

export function firstName(fullName: string): string {
  const cleaned = fullName.replace(/^(mr|mrs|ms|miss|dr|master|baby)\.?\s+/i, "").trim();
  return cleaned.split(/\s+/)[0] || "there";
}

export function renderTemplate(
  template: string,
  vars: { fullName: string; clinicName: string; clinicPhone?: string | null },
): string {
  return template
    .replaceAll("{first_name}", firstName(vars.fullName))
    .replaceAll("{clinic_name}", vars.clinicName)
    .replaceAll("{clinic_phone}", vars.clinicPhone || "the clinic")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** Normalises to E.164-ish digits for wa.me. Defaults to India (+91) for 10-digit numbers. */
export function whatsappNumber(phone: string | null | undefined, defaultCountry = "91"): string | null {
  if (!phone) return null;
  let d = phone.replace(/[^\d]/g, "");
  if (d.startsWith("00")) d = d.slice(2);
  if (d.length === 11 && d.startsWith("0")) d = d.slice(1);
  if (d.length === 10) d = defaultCountry + d;
  return d.length >= 11 && d.length <= 15 ? d : null;
}

export function whatsappLink(phone: string | null | undefined, message: string): string | null {
  const n = whatsappNumber(phone);
  return n ? `https://wa.me/${n}?text=${encodeURIComponent(message)}` : null;
}
