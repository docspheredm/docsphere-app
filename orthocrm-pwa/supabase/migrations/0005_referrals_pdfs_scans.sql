-- Referring doctor details on the patient, more capture document types, PDF uploads.

alter table public.patients
  add column referring_doctor_name      text check (length(referring_doctor_name) <= 200),
  add column referring_doctor_clinic    text check (length(referring_doctor_clinic) <= 200),
  add column referring_doctor_phone     text check (length(referring_doctor_phone) <= 40),
  add column referring_doctor_specialty text check (length(referring_doctor_specialty) <= 120),
  add column referring_doctor_notes     text check (length(referring_doctor_notes) <= 2000);
comment on column public.patients.referring_doctor_name  is 'PII: referring clinician name';
comment on column public.patients.referring_doctor_phone is 'PII: referring clinician phone';
comment on column public.patients.referring_doctor_notes is 'PHI: referral notes';

alter table public.captures drop constraint if exists captures_doc_type_check;
alter table public.captures add constraint captures_doc_type_check check (doc_type in (
  'registration_sticker','handwritten_note','referral_letter',
  'blood_report','xray_report','mri_report','ct_report',
  'xray_image','mri_image','ct_image','other'));

-- Sheet view gains the referring doctor (new columns appended at the end).
create or replace view public.patient_sheet with (security_invoker = true) as
select
  p.id, p.tenant_id, p.full_name, p.clinic_patient_id, p.phone, p.age_years, p.sex,
  p.referral_source, p.created_at,
  v.last_visit, coalesce(v.visit_count, 0)::int as visit_count,
  d.kind as last_test, d.status as last_test_status, d.body_region as last_test_region, d.ordered_at as last_test_at,
  pr.kind as last_procedure, pr.status as last_procedure_status,
  coalesce(f.open_followups, 0)::int as open_followups,
  p.referring_doctor_name, p.referring_doctor_clinic
from public.patients p
left join lateral (
  select max(visit_date) as last_visit, count(*) as visit_count
  from public.visits where tenant_id = p.tenant_id and patient_id = p.id
) v on true
left join lateral (
  select kind, status, body_region, ordered_at from public.diagnostics
  where tenant_id = p.tenant_id and patient_id = p.id order by ordered_at desc limit 1
) d on true
left join lateral (
  select kind, status from public.procedures
  where tenant_id = p.tenant_id and patient_id = p.id order by recommended_at desc limit 1
) pr on true
left join lateral (
  select count(*) as open_followups from public.followups
  where tenant_id = p.tenant_id and patient_id = p.id and status = 'open'
) f on true
where p.deleted_at is null;
revoke all on public.patient_sheet from anon, authenticated;
grant select on public.patient_sheet to authenticated;
