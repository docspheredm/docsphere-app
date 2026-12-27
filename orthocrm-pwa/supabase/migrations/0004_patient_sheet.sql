-- One row per patient with the latest activity, for the in-app Records sheet.
-- SECURITY INVOKER: the caller's RLS applies to every underlying table.
create or replace view public.patient_sheet with (security_invoker = true) as
select
  p.id, p.tenant_id, p.full_name, p.clinic_patient_id, p.phone, p.age_years, p.sex,
  p.referral_source, p.created_at,
  v.last_visit, coalesce(v.visit_count, 0)::int as visit_count,
  d.kind as last_test, d.status as last_test_status, d.body_region as last_test_region, d.ordered_at as last_test_at,
  pr.kind as last_procedure, pr.status as last_procedure_status,
  coalesce(f.open_followups, 0)::int as open_followups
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
comment on view public.patient_sheet is 'PHI: patient list with latest activity (Records sheet)';
