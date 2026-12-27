-- Surgical module: plan -> waiting list -> surgery record (diagnoses, notes, implants)
-- -> discharge summary -> post-op review dates, with reminders and digest counts.

alter table public.tenant_settings
  add column surgery_pending_days int not null default 14 check (surgery_pending_days between 1 and 365);

create table public.surgeries (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null,
  patient_id         uuid not null,
  care_plan_id       uuid,
  status             text not null default 'advised' check (status in ('advised','scheduled','done','declined','cancelled')),
  advised_at         timestamptz not null default now(),
  procedure_name     text check (length(procedure_name) <= 300),
  body_region        text check (length(body_region) <= 100),
  laterality         text check (laterality in ('left','right','bilateral','na')),
  pre_op_diagnosis   text check (length(pre_op_diagnosis) <= 2000),
  post_op_diagnosis  text check (length(post_op_diagnosis) <= 2000),
  hospital           text check (length(hospital) <= 200),
  scheduled_for      timestamptz,
  surgery_date       date,
  surgeon            text check (length(surgeon) <= 200),
  assistants         text check (length(assistants) <= 300),
  anaesthesia        text check (length(anaesthesia) <= 120),
  operative_notes    text check (length(operative_notes) <= 20000),
  complications      text check (length(complications) <= 4000),
  implants           jsonb not null default '[]'::jsonb check (jsonb_typeof(implants) = 'array'),
  admission_date     date,
  discharge_date     date,
  discharge_summary  text check (length(discharge_summary) <= 20000),
  discharge_advice   text check (length(discharge_advice) <= 4000),
  discharge_capture_id uuid,
  created_by         uuid default auth.uid(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, patient_id)   references public.patients(tenant_id, id)   on delete restrict,
  foreign key (tenant_id, care_plan_id) references public.care_plans(tenant_id, id) on delete restrict,
  foreign key (tenant_id, discharge_capture_id) references public.captures(tenant_id, id) on delete restrict
);
comment on table  public.surgeries is 'PHI: surgical plan and operative record';
comment on column public.surgeries.pre_op_diagnosis  is 'PHI: diagnosis';
comment on column public.surgeries.post_op_diagnosis is 'PHI: diagnosis';
comment on column public.surgeries.operative_notes   is 'PHI: operative notes';
comment on column public.surgeries.implants          is 'PHI: implants [{name, manufacturer, size, lot, quantity}]';
comment on column public.surgeries.discharge_summary is 'PHI: discharge summary';
create index surgeries_tenant_status_idx on public.surgeries(tenant_id, status);

create table public.surgery_reviews (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null,
  patient_id  uuid not null,
  surgery_id  uuid not null,
  due_date    date not null,
  label       text not null default 'Post-op review' check (length(label) <= 120),
  status      text not null default 'due' check (status in ('due','done','missed','cancelled')),
  done_at     timestamptz,
  notes       text check (length(notes) <= 8000),
  created_by  uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, patient_id) references public.patients(tenant_id, id)  on delete restrict,
  foreign key (tenant_id, surgery_id) references public.surgeries(tenant_id, id) on delete restrict
);
comment on table public.surgery_reviews is 'PHI: post-operative review schedule and follow-up notes';
create index surgery_reviews_due_idx on public.surgery_reviews(tenant_id, status, due_date);

create or replace function app.review_done_stamp() returns trigger
language plpgsql set search_path = public, pg_temp as $$
begin
  if new.status = 'done' and new.done_at is null then new.done_at := now(); end if;
  return new;
end $$;
create trigger surgery_reviews_stamp before insert or update on public.surgery_reviews
  for each row execute function app.review_done_stamp();

do $$
declare t text;
begin
  foreach t in array array['surgeries','surgery_reviews'] loop
    execute format('create trigger %I_touch before update on public.%I for each row execute function app.touch_updated_at()', t, t);
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function app.audit_row()', t, t);
    execute format('alter table public.%I enable row level security', t);
    execute format('create policy %I_select on public.%I for select using (app.is_member(tenant_id))', t, t);
    execute format('create policy %I_insert on public.%I for insert with check (app.is_member(tenant_id))', t, t);
    execute format('create policy %I_update on public.%I for update using (app.is_member(tenant_id)) with check (app.is_member(tenant_id))', t, t);
    execute format('revoke all on public.%I from anon, authenticated', t);
    execute format('grant select, insert, update on public.%I to authenticated', t);
  end loop;
end $$;
grant execute on function app.review_done_stamp() to authenticated, service_role;

alter table public.captures drop constraint if exists captures_doc_type_check;
alter table public.captures add constraint captures_doc_type_check check (doc_type in (
  'registration_sticker','handwritten_note','referral_letter',
  'blood_report','xray_report','mri_report','ct_report',
  'xray_image','mri_image','ct_image','discharge_summary','operative_note','other'));

alter table public.followups drop constraint if exists followups_kind_check;
alter table public.followups add constraint followups_kind_check check (kind in (
  'blood_overdue','imaging_overdue','mri_discussion','post_procedure_checkin','unbooked_lead',
  'surgery_pending','post_op_review','manual'));
alter table public.followups drop constraint if exists followups_source_type_check;
alter table public.followups add constraint followups_source_type_check check (source_type in ('diagnostic','procedure','surgery','review','manual'));

create or replace function public.generate_followups(p_tenant uuid)
returns integer language plpgsql security definer set search_path = public, pg_temp as $$
declare
  s public.tenant_settings;
  v_new int := 0;
  v_n int;
begin
  if not app.is_service() and not app.is_member(p_tenant) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  select * into s from public.tenant_settings where tenant_id = p_tenant;
  if not found then return 0; end if;

  -- (a) Blood reports not back within N hours of ordering
  insert into public.followups(tenant_id, patient_id, kind, source_type, source_id, due_at)
  select d.tenant_id, d.patient_id, 'blood_overdue', 'diagnostic', d.id,
         d.ordered_at + make_interval(hours => s.blood_overdue_hours)
  from public.diagnostics d join public.patients p on p.tenant_id = d.tenant_id and p.id = d.patient_id
  where d.tenant_id = p_tenant and p.deleted_at is null
    and d.kind = 'blood' and d.status = 'ordered'
    and d.ordered_at + make_interval(hours => s.blood_overdue_hours) <= now()
  on conflict (tenant_id, kind, source_id, due_key) where source_id is not null do nothing;
  get diagnostics v_n = row_count; v_new := v_new + v_n;

  -- (b) X-ray / MRI / CT / USG reports not back within N days
  insert into public.followups(tenant_id, patient_id, kind, source_type, source_id, due_at)
  select d.tenant_id, d.patient_id, 'imaging_overdue', 'diagnostic', d.id,
         d.ordered_at + make_interval(days => s.imaging_overdue_days)
  from public.diagnostics d join public.patients p on p.tenant_id = d.tenant_id and p.id = d.patient_id
  where d.tenant_id = p_tenant and p.deleted_at is null
    and d.kind in ('xray','mri','ct','usg') and d.status = 'ordered'
    and d.ordered_at + make_interval(days => s.imaging_overdue_days) <= now()
  on conflict (tenant_id, kind, source_id, due_key) where source_id is not null do nothing;
  get diagnostics v_n = row_count; v_new := v_new + v_n;

  -- (c) MRI received but not yet discussed with the patient
  insert into public.followups(tenant_id, patient_id, kind, source_type, source_id, due_at)
  select d.tenant_id, d.patient_id, 'mri_discussion', 'diagnostic', d.id,
         d.received_at + make_interval(days => s.mri_discussion_days)
  from public.diagnostics d join public.patients p on p.tenant_id = d.tenant_id and p.id = d.patient_id
  where d.tenant_id = p_tenant and p.deleted_at is null
    and d.kind = 'mri' and d.status = 'received'
    and d.received_at + make_interval(days => s.mri_discussion_days) <= now()
  on conflict (tenant_id, kind, source_id, due_key) where source_id is not null do nothing;
  get diagnostics v_n = row_count; v_new := v_new + v_n;

  -- (d) Post-PRP / biologic / procedure check-ins at configured day offsets.
  --     Only offsets that fell due in the last 30 days (no flood of history).
  insert into public.followups(tenant_id, patient_id, kind, source_type, source_id, due_key, due_at)
  select pr.tenant_id, pr.patient_id, 'post_procedure_checkin', 'procedure', pr.id, off::text,
         pr.performed_at + make_interval(days => off)
  from public.procedures pr
  join public.patients p on p.tenant_id = pr.tenant_id and p.id = pr.patient_id
  cross join lateral unnest(s.post_procedure_checkin_days) as off
  where pr.tenant_id = p_tenant and p.deleted_at is null
    and pr.status = 'done' and pr.kind in ('prp','biologic','injection','surgery')
    and pr.performed_at + make_interval(days => off) <= now()
    and pr.performed_at + make_interval(days => off) > now() - interval '30 days'
  on conflict (tenant_id, kind, source_id, due_key) where source_id is not null do nothing;
  get diagnostics v_n = row_count; v_new := v_new + v_n;

  -- (e) PRP / biologics / surgery recommended but still unbooked after N days
  insert into public.followups(tenant_id, patient_id, kind, source_type, source_id, due_at)
  select pr.tenant_id, pr.patient_id, 'unbooked_lead', 'procedure', pr.id,
         pr.recommended_at + make_interval(days => s.unbooked_lead_days)
  from public.procedures pr join public.patients p on p.tenant_id = pr.tenant_id and p.id = pr.patient_id
  where pr.tenant_id = p_tenant and p.deleted_at is null
    and pr.status = 'recommended' and pr.kind in ('prp','biologic')
    and pr.recommended_at + make_interval(days => s.unbooked_lead_days) <= now()
  on conflict (tenant_id, kind, source_id, due_key) where source_id is not null do nothing;
  get diagnostics v_n = row_count; v_new := v_new + v_n;

  -- (f) Surgery advised but not yet scheduled after N days: remind the patient.
  insert into public.followups(tenant_id, patient_id, kind, source_type, source_id, due_at)
  select su.tenant_id, su.patient_id, 'surgery_pending', 'surgery', su.id,
         su.advised_at + make_interval(days => s.surgery_pending_days)
  from public.surgeries su join public.patients p on p.tenant_id = su.tenant_id and p.id = su.patient_id
  where su.tenant_id = p_tenant and p.deleted_at is null
    and su.status = 'advised'
    and su.advised_at + make_interval(days => s.surgery_pending_days) <= now()
  on conflict (tenant_id, kind, source_id, due_key) where source_id is not null do nothing;
  get diagnostics v_n = row_count; v_new := v_new + v_n;

  -- (g) Post-operative reviews due today (or missed), from the discharge plan.
  insert into public.followups(tenant_id, patient_id, kind, source_type, source_id, due_at)
  select r.tenant_id, r.patient_id, 'post_op_review', 'review', r.id, r.due_date::timestamptz
  from public.surgery_reviews r join public.patients p on p.tenant_id = r.tenant_id and p.id = r.patient_id
  where r.tenant_id = p_tenant and p.deleted_at is null
    and r.status = 'due' and r.due_date <= (now() at time zone s.timezone)::date
  on conflict (tenant_id, kind, source_id, due_key) where source_id is not null do nothing;
  get diagnostics v_n = row_count; v_new := v_new + v_n;

  -- Auto-resolve items whose underlying condition no longer holds.
  update public.followups f set status = 'resolved', completed_at = now()
  from public.diagnostics d
  where f.tenant_id = p_tenant and f.status in ('open','snoozed')
    and f.source_type = 'diagnostic' and d.tenant_id = f.tenant_id and d.id = f.source_id
    and ((f.kind in ('blood_overdue','imaging_overdue') and d.status <> 'ordered')
      or (f.kind = 'mri_discussion' and d.status = 'discussed'));

  update public.followups f set status = 'resolved', completed_at = now()
  from public.procedures pr
  where f.tenant_id = p_tenant and f.status in ('open','snoozed')
    and f.kind = 'unbooked_lead' and pr.tenant_id = f.tenant_id and pr.id = f.source_id
    and pr.status <> 'recommended';

  update public.followups f set status = 'resolved', completed_at = now()
  from public.surgeries su
  where f.tenant_id = p_tenant and f.status in ('open','snoozed')
    and f.kind = 'surgery_pending' and su.tenant_id = f.tenant_id and su.id = f.source_id
    and su.status <> 'advised';

  update public.followups f set status = 'resolved', completed_at = now()
  from public.surgery_reviews r
  where f.tenant_id = p_tenant and f.status in ('open','snoozed')
    and f.kind = 'post_op_review' and r.tenant_id = f.tenant_id and r.id = f.source_id
    and r.status <> 'due';

  -- Wake snoozed items.
  update public.followups set status = 'open', snoozed_until = null
  where tenant_id = p_tenant and status = 'snoozed' and snoozed_until <= now();

  return v_new;
end $$;

create or replace function public.build_digest(p_tenant uuid, p_date date default current_date)
returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare v jsonb;
begin
  if not app.is_service() and not app.is_member(p_tenant) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  perform public.generate_followups(p_tenant);
  select jsonb_build_object(
    'date', p_date,
    'open_followups', (select count(*) from public.followups where tenant_id = p_tenant and status = 'open'),
    'by_kind', coalesce((select jsonb_object_agg(kind, n) from (
        select kind, count(*) n from public.followups
        where tenant_id = p_tenant and status = 'open' group by kind) k), '{}'::jsonb),
    'procedures_today', (select count(*) from public.procedures
        where tenant_id = p_tenant and status = 'booked' and booked_for::date = p_date),
    'footfall_yesterday', (select count(*) from public.visits
        where tenant_id = p_tenant and visit_date = p_date - 1),
    'reports_pending', (select count(*) from public.diagnostics
        where tenant_id = p_tenant and status = 'ordered'),
    'post_op_reviews_today', (select count(*) from public.surgery_reviews
        where tenant_id = p_tenant and status = 'due' and due_date = p_date),
    'post_op_reviews_overdue', (select count(*) from public.surgery_reviews
        where tenant_id = p_tenant and status = 'due' and due_date < p_date),
    'awaiting_surgery', (select count(*) from public.surgeries
        where tenant_id = p_tenant and status in ('advised','scheduled')),
    'surgeries_today', (select count(*) from public.surgeries
        where tenant_id = p_tenant and status = 'scheduled' and scheduled_for::date = p_date)
  ) into v;
  insert into public.digests(tenant_id, digest_date, counts) values (p_tenant, p_date, v)
  on conflict (tenant_id, digest_date) do update set counts = excluded.counts;
  return v;
end $$;

create or replace function public.analytics_summary(p_tenant uuid, p_from date, p_to date)
returns jsonb language plpgsql stable security invoker set search_path = public, pg_temp as $$
declare v jsonb;
begin
  if not app.is_member(p_tenant) then
    raise exception 'forbidden' using errcode = '42501';
  end if;

  with v_in as (
    select v.*, coalesce(v.referral_source, p.referral_source, 'Unknown') as ref
    from public.visits v join public.patients p on p.tenant_id = v.tenant_id and p.id = v.patient_id
    where v.tenant_id = p_tenant and v.visit_date between p_from and p_to
  ),
  mri_pts as (
    select d.patient_id, min(d.ordered_at) as first_mri
    from public.diagnostics d
    where d.tenant_id = p_tenant and d.kind = 'mri' and d.ordered_at::date between p_from and p_to
    group by d.patient_id
  ),
  mri_conv as (
    select m.patient_id,
           bool_or(pr.kind in ('prp','biologic'))                                        as rec_bio,
           bool_or(pr.kind in ('prp','biologic') and pr.status in ('booked','done'))     as conv_bio,
           exists (select 1 from public.surgeries su where su.tenant_id = p_tenant and su.patient_id = m.patient_id
                   and su.advised_at >= m.first_mri)                                   as rec_surg,
           exists (select 1 from public.surgeries su where su.tenant_id = p_tenant and su.patient_id = m.patient_id
                   and su.advised_at >= m.first_mri and su.status in ('scheduled','done')) as conv_surg
    from mri_pts m
    left join public.procedures pr on pr.tenant_id = p_tenant and pr.patient_id = m.patient_id
                                  and pr.recommended_at >= m.first_mri
    group by m.patient_id, m.first_mri
  ),
  consult_pts as (
    select distinct patient_id from v_in where visit_type = 'new'
  ),
  consult_conv as (
    select c.patient_id,
           (exists (select 1 from public.procedures pr
                   where pr.tenant_id = p_tenant and pr.patient_id = c.patient_id
                     and pr.kind in ('prp','biologic','surgery') and pr.status in ('booked','done'))
            or exists (select 1 from public.surgeries su
                   where su.tenant_id = p_tenant and su.patient_id = c.patient_id and su.status in ('scheduled','done'))) as converted
    from consult_pts c
  )
  select jsonb_build_object(
    'range', jsonb_build_object('from', p_from, 'to', p_to),
    'footfall', jsonb_build_object(
      'total',      (select count(*) from v_in),
      'new',        (select count(*) from v_in where visit_type = 'new'),
      'follow_up',  (select count(*) from v_in where visit_type in ('follow_up','review')),
      'procedure',  (select count(*) from v_in where visit_type = 'procedure'),
      'by_day',     coalesce((select jsonb_agg(jsonb_build_object('date', d, 'total', n) order by d)
                              from (select visit_date d, count(*) n from v_in group by visit_date) x), '[]'::jsonb)
    ),
    'referral_sources', coalesce((select jsonb_agg(jsonb_build_object('source', ref, 'count', n) order by n desc)
                                  from (select ref, count(*) n from v_in where visit_type = 'new' group by ref) r), '[]'::jsonb),
    'turnaround_hours', coalesce((select jsonb_object_agg(kind, jsonb_build_object(
                                   'avg', round(avg_h::numeric, 1), 'received', n_recv, 'pending', n_pend))
                                  from (
                                    select kind,
                                      avg(extract(epoch from (received_at - ordered_at)) / 3600)
                                        filter (where received_at is not null) as avg_h,
                                      count(*) filter (where received_at is not null) as n_recv,
                                      count(*) filter (where status = 'ordered') as n_pend
                                    from public.diagnostics
                                    where tenant_id = p_tenant and ordered_at::date between p_from and p_to
                                    group by kind) t), '{}'::jsonb),
    'mri_conversion', jsonb_build_object(
      'mri_patients',        (select count(*) from mri_conv),
      'recommended_biologics', (select count(*) from mri_conv where rec_bio),
      'converted_biologics',   (select count(*) from mri_conv where conv_bio),
      'recommended_surgery',   (select count(*) from mri_conv where rec_surg),
      'converted_surgery',     (select count(*) from mri_conv where conv_surg)
    ),
    'consult_conversion', jsonb_build_object(
      'new_patients', (select count(*) from consult_conv),
      'converted',    (select count(*) from consult_conv where converted)
    ),
    'care_plans', coalesce((select jsonb_object_agg(selected_pathway, n) from (
                    select selected_pathway, count(*) n from public.care_plans
                    where tenant_id = p_tenant and status = 'signed_off'
                      and signed_off_at::date between p_from and p_to
                    group by selected_pathway) c), '{}'::jsonb)
  ) into v;
  return v;
end $$;

-- Follow-up queue: also show surgical context.
create or replace view public.followup_queue with (security_invoker = true) as
select f.id, f.tenant_id, f.patient_id, f.kind, f.status, f.due_at, f.snoozed_until,
       f.last_contacted_at, f.contact_attempts, f.notes, f.source_type, f.source_id, f.due_key,
       p.full_name, p.phone, p.clinic_patient_id,
       coalesce(d.kind, pr.kind, case when su.id is not null or rv.id is not null then 'surgery' end) as source_kind,
       coalesce(d.body_region, pr.body_region, su.body_region, rsu.body_region) as body_region,
       greatest(0, floor(extract(epoch from (now() - f.due_at)) / 86400))::int as days_overdue
from public.followups f
join public.patients p on p.tenant_id = f.tenant_id and p.id = f.patient_id and p.deleted_at is null
left join public.diagnostics d on f.source_type = 'diagnostic' and d.tenant_id = f.tenant_id and d.id = f.source_id
left join public.procedures pr on f.source_type = 'procedure'  and pr.tenant_id = f.tenant_id and pr.id = f.source_id
left join public.surgeries su on f.source_type = 'surgery' and su.tenant_id = f.tenant_id and su.id = f.source_id
left join public.surgery_reviews rv on f.source_type = 'review' and rv.tenant_id = f.tenant_id and rv.id = f.source_id
left join public.surgeries rsu on rsu.tenant_id = rv.tenant_id and rsu.id = rv.surgery_id;
revoke all on public.followup_queue from anon, authenticated;
grant select on public.followup_queue to authenticated;

-- Records sheet: surgery status and next review (appended columns).
create or replace view public.patient_sheet with (security_invoker = true) as
select
  p.id, p.tenant_id, p.full_name, p.clinic_patient_id, p.phone, p.age_years, p.sex,
  p.referral_source, p.created_at,
  v.last_visit, coalesce(v.visit_count, 0)::int as visit_count,
  d.kind as last_test, d.status as last_test_status, d.body_region as last_test_region, d.ordered_at as last_test_at,
  pr.kind as last_procedure, pr.status as last_procedure_status,
  coalesce(f.open_followups, 0)::int as open_followups,
  p.referring_doctor_name, p.referring_doctor_clinic,
  su.status as surgery_status, su.procedure_name as surgery_procedure,
  rv.next_review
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
left join lateral (
  select status, procedure_name from public.surgeries
  where tenant_id = p.tenant_id and patient_id = p.id order by advised_at desc limit 1
) su on true
left join lateral (
  select min(due_date) as next_review from public.surgery_reviews
  where tenant_id = p.tenant_id and patient_id = p.id and status = 'due'
) rv on true
where p.deleted_at is null;
revoke all on public.patient_sheet from anon, authenticated;
grant select on public.patient_sheet to authenticated;
