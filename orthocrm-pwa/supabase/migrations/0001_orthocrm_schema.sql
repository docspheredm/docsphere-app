-- =============================================================================
-- OrthoCRM PWA — core multi-tenant schema, RLS, audit trail, reminder engine,
-- analytics. Target: Supabase Postgres 15+.
--
-- Invariants enforced IN THE DATABASE (not only in app code):
--   * Every clinical row carries tenant_id; child rows reference the parent with
--     a composite (tenant_id, id) FK, so a row can never point across tenants.
--   * Row-Level Security: a user only sees rows of tenants they are a member of.
--   * No DELETE on PHI tables for app users (soft delete via deleted_at/status).
--   * audit_log is append-only (UPDATE/DELETE/TRUNCATE raise, even for admins).
--   * A signed-off care plan is locked; only clinicians/owners can sign off.
--
-- Columns holding PHI are tagged with COMMENT ... IS 'PHI: <kind>'.
-- =============================================================================

-- gen_random_uuid() is built into Postgres 13+ (no extension needed).

create schema if not exists app;          -- internal helpers (NOT exposed via PostgREST)
revoke all on schema app from public;

-- ---------------------------------------------------------------------------
-- Generic helpers
-- ---------------------------------------------------------------------------
create or replace function app.touch_updated_at() returns trigger
language plpgsql as $$
begin
  new.updated_at := now();
  return new;
end $$;

create or replace function app.try_uuid(p text) returns uuid
language plpgsql immutable as $$
begin
  return p::uuid;
exception when others then
  return null;
end $$;

-- ---------------------------------------------------------------------------
-- Tenancy
-- ---------------------------------------------------------------------------
create table public.tenants (
  id            uuid primary key default gen_random_uuid(),
  name          text not null check (length(name) between 2 and 120),
  slug          text unique check (slug ~ '^[a-z0-9-]{2,60}$'),
  theme_color   text not null default '#0f766e' check (theme_color ~ '^#[0-9a-fA-F]{6}$'),
  logo_url      text,
  clinic_phone  text,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
comment on table public.tenants is 'Config data: clinic / white-label tenant. Must never contain PHI.';

create table public.memberships (
  tenant_id     uuid not null references public.tenants(id) on delete restrict,
  user_id       uuid not null references auth.users(id) on delete cascade,
  role          text not null check (role in ('owner','clinician','staff')),
  display_name  text,
  created_at    timestamptz not null default now(),
  primary key (tenant_id, user_id)
);
comment on column public.memberships.display_name is 'PII: clinician/staff name';
create index memberships_user_idx on public.memberships(user_id);

create table public.tenant_settings (
  tenant_id                    uuid primary key references public.tenants(id) on delete restrict,
  blood_overdue_hours          int  not null default 48  check (blood_overdue_hours between 1 and 720),
  imaging_overdue_days         int  not null default 4   check (imaging_overdue_days between 1 and 60),
  mri_discussion_days          int  not null default 0   check (mri_discussion_days between 0 and 60),
  post_procedure_checkin_days  int[] not null default '{3,14,42}',
  unbooked_lead_days           int  not null default 30  check (unbooked_lead_days between 1 and 365),
  digest_hour                  int  not null default 8   check (digest_hour between 0 and 23),
  timezone                     text not null default 'Asia/Kolkata',
  sheets_enabled               boolean not null default false,
  sheet_id                     text check (sheet_id is null or sheet_id ~ '^[A-Za-z0-9_-]{20,100}$'),
  sheet_tab                    text not null default 'OrthoCRM',
  sheets_include_identifiers   boolean not null default false,
  digest_webhook_url           text check (digest_webhook_url is null or digest_webhook_url ~ '^https://'),
  outreach_templates           jsonb not null default '{}'::jsonb,
  updated_at                   timestamptz not null default now()
);
comment on table public.tenant_settings is 'Config data: reminder thresholds + integrations. Must never contain PHI.';

-- Membership helpers. SECURITY DEFINER so policies can consult memberships
-- without recursive RLS evaluation. search_path pinned to avoid hijacking.
create or replace function app.is_member(p_tenant uuid) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.memberships m
    where m.tenant_id = p_tenant and m.user_id = auth.uid()
  );
$$;

create or replace function app.has_role(p_tenant uuid, p_roles text[]) returns boolean
language sql stable security definer set search_path = public, pg_temp as $$
  select exists (
    select 1 from public.memberships m
    where m.tenant_id = p_tenant and m.user_id = auth.uid() and m.role = any(p_roles)
  );
$$;

-- True only for the server-side service role (cron / reminder engine).
create or replace function app.is_service() returns boolean
language sql stable as $$
  select coalesce(auth.role(), '') = 'service_role';
$$;

-- ---------------------------------------------------------------------------
-- Clinical tables (PHI)
-- ---------------------------------------------------------------------------
create table public.patients (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null references public.tenants(id) on delete restrict,
  clinic_patient_id  text,
  full_name          text not null check (length(full_name) between 1 and 200),
  phone              text,
  dob                date,
  age_years          int check (age_years between 0 and 130),
  sex                text check (sex in ('M','F','O','U')),
  referral_source    text,
  notes              text,
  created_by         uuid default auth.uid(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  deleted_at         timestamptz,
  unique (tenant_id, id),
  unique (tenant_id, clinic_patient_id)
);
comment on column public.patients.clinic_patient_id is 'PHI: MRN / registration number';
comment on column public.patients.full_name        is 'PHI: name';
comment on column public.patients.phone            is 'PHI: phone';
comment on column public.patients.dob              is 'PHI: date of birth';
comment on column public.patients.age_years        is 'PHI: age';
comment on column public.patients.notes            is 'PHI: clinical notes';
create index patients_tenant_name_idx on public.patients(tenant_id, lower(full_name));

create table public.visits (
  id               uuid primary key default gen_random_uuid(),
  tenant_id        uuid not null,
  patient_id       uuid not null,
  visit_date       date not null default current_date,
  visit_type       text not null check (visit_type in ('new','follow_up','procedure','review')),
  referral_source  text,
  created_by       uuid default auth.uid(),
  created_at       timestamptz not null default now(),
  foreign key (tenant_id, patient_id) references public.patients(tenant_id, id) on delete restrict
);
comment on table public.visits is 'PHI: appointment/footfall record';
create index visits_tenant_date_idx on public.visits(tenant_id, visit_date);

create table public.captures (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null references public.tenants(id) on delete restrict,
  storage_path  text,
  doc_type      text check (doc_type in ('registration_sticker','handwritten_note','blood_report','xray_report','mri_report','other')),
  extracted     jsonb,      -- raw AI output (pre-review)
  reviewed      jsonb,      -- clinician-approved values
  model         text,
  status        text not null default 'pending_review' check (status in ('pending_review','saved','discarded')),
  patient_id    uuid,
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, patient_id) references public.patients(tenant_id, id) on delete restrict
);
comment on column public.captures.storage_path is 'PHI: path to clinical photo (private bucket)';
comment on column public.captures.extracted    is 'PHI: AI-extracted report data';
comment on column public.captures.reviewed     is 'PHI: clinician-reviewed report data';

create table public.diagnostics (
  id            uuid primary key default gen_random_uuid(),
  tenant_id     uuid not null,
  patient_id    uuid not null,
  kind          text not null check (kind in ('blood','xray','mri','ct','usg','other')),
  body_region   text,
  laterality    text check (laterality in ('left','right','bilateral','na')),
  status        text not null default 'ordered' check (status in ('ordered','received','discussed')),
  ordered_at    timestamptz not null default now(),
  received_at   timestamptz,
  discussed_at  timestamptz,
  findings      jsonb not null default '{}'::jsonb,
  impression    text,
  capture_id    uuid,
  created_by    uuid default auth.uid(),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, patient_id) references public.patients(tenant_id, id) on delete restrict,
  foreign key (tenant_id, capture_id) references public.captures(tenant_id, id) on delete restrict
);
comment on column public.diagnostics.findings   is 'PHI: report findings';
comment on column public.diagnostics.impression is 'PHI: report impression';
create index diagnostics_tenant_status_idx on public.diagnostics(tenant_id, kind, status);

create or replace function app.diagnostics_status_stamps() returns trigger
language plpgsql as $$
begin
  if new.status in ('received','discussed') and new.received_at is null then
    new.received_at := now();
  end if;
  if new.status = 'discussed' and new.discussed_at is null then
    new.discussed_at := now();
  end if;
  return new;
end $$;

create table public.care_plans (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null,
  patient_id         uuid not null,
  diagnostic_id      uuid,
  clinical_context   jsonb not null default '{}'::jsonb,
  suggestions        jsonb not null default '[]'::jsonb,
  suggestion_source  text not null default 'rules' check (suggestion_source in ('rules','rules+ai')),
  selected_pathway   text check (selected_pathway in ('conservative','prp_biologics','surgical_eval')),
  clinician_notes    text,
  status             text not null default 'draft' check (status in ('draft','signed_off','declined')),
  signed_off_by      uuid,
  signed_off_at      timestamptz,
  created_by         uuid default auth.uid(),
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, patient_id)    references public.patients(tenant_id, id)    on delete restrict,
  foreign key (tenant_id, diagnostic_id) references public.diagnostics(tenant_id, id) on delete restrict
);
comment on column public.care_plans.clinical_context is 'PHI: symptoms, history';
comment on column public.care_plans.suggestions      is 'PHI: decision-support output (not an order)';
comment on column public.care_plans.clinician_notes  is 'PHI: clinician notes';

-- Clinical decision support: suggestions are never orders. Sign-off is a
-- human act by a clinician/owner and locks the record.
create or replace function app.care_plan_guard() returns trigger
language plpgsql as $$
begin
  if tg_op = 'UPDATE' and old.status in ('signed_off','declined') then
    raise exception 'care plan % is locked after %', old.id, old.status
      using errcode = 'P0001';
  end if;
  if new.status = 'signed_off' then
    if auth.uid() is null or not app.has_role(new.tenant_id, array['owner','clinician']) then
      raise exception 'only a clinician can sign off a care plan' using errcode = '42501';
    end if;
    if new.selected_pathway is null then
      raise exception 'select a pathway before sign-off' using errcode = '23514';
    end if;
    new.signed_off_by := auth.uid();
    new.signed_off_at := now();
  elsif new.status = 'draft' then
    new.signed_off_by := null;
    new.signed_off_at := null;
  end if;
  return new;
end $$;

create table public.procedures (
  id              uuid primary key default gen_random_uuid(),
  tenant_id       uuid not null,
  patient_id      uuid not null,
  care_plan_id    uuid,
  kind            text not null check (kind in ('prp','biologic','surgery','injection','physio','other')),
  body_region     text,
  status          text not null default 'recommended' check (status in ('recommended','booked','done','declined','cancelled')),
  recommended_at  timestamptz not null default now(),
  booked_for      timestamptz,
  performed_at    timestamptz,
  session_number  int not null default 1 check (session_number between 1 and 20),
  notes           text,
  created_by      uuid default auth.uid(),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (tenant_id, id),
  foreign key (tenant_id, patient_id)   references public.patients(tenant_id, id)   on delete restrict,
  foreign key (tenant_id, care_plan_id) references public.care_plans(tenant_id, id) on delete restrict
);
comment on table public.procedures is 'PHI: procedure history';
create index procedures_tenant_status_idx on public.procedures(tenant_id, status);

create or replace function app.procedures_status_stamps() returns trigger
language plpgsql as $$
begin
  if new.status = 'done' and new.performed_at is null then
    new.performed_at := now();
  end if;
  return new;
end $$;

create table public.followups (
  id                 uuid primary key default gen_random_uuid(),
  tenant_id          uuid not null,
  patient_id         uuid not null,
  kind               text not null check (kind in ('blood_overdue','imaging_overdue','mri_discussion','post_procedure_checkin','unbooked_lead','manual')),
  source_type        text check (source_type in ('diagnostic','procedure','manual')),
  source_id          uuid,
  due_key            text not null default '',
  due_at             timestamptz not null default now(),
  status             text not null default 'open' check (status in ('open','snoozed','done','dismissed','resolved')),
  snoozed_until      timestamptz,
  last_contacted_at  timestamptz,
  contact_attempts   int not null default 0,
  notes              text,
  completed_at       timestamptz,
  completed_by       uuid,
  created_at         timestamptz not null default now(),
  updated_at         timestamptz not null default now(),
  foreign key (tenant_id, patient_id) references public.patients(tenant_id, id) on delete restrict
);
comment on column public.followups.notes is 'PHI: outreach notes';
-- Idempotency for the reminder engine (manual follow-ups use a random due_key).
create unique index followups_dedupe_idx on public.followups(tenant_id, kind, source_id, due_key) where source_id is not null;
create index followups_queue_idx on public.followups(tenant_id, status, due_at);

create table public.digests (
  id           uuid primary key default gen_random_uuid(),
  tenant_id    uuid not null references public.tenants(id) on delete restrict,
  digest_date  date not null,
  counts       jsonb not null,          -- counts only, never names
  delivered_at timestamptz,
  created_at   timestamptz not null default now(),
  unique (tenant_id, digest_date)
);

create table public.sheet_sync_log (
  id          uuid primary key default gen_random_uuid(),
  tenant_id   uuid not null references public.tenants(id) on delete restrict,
  capture_id  uuid,
  status      text not null check (status in ('ok','failed','skipped')),
  error_code  text,                      -- opaque code, never PHI
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------------------
-- Audit trail (append-only)
-- ---------------------------------------------------------------------------
create table public.audit_log (
  id          bigint generated always as identity primary key,
  tenant_id   uuid,
  actor       uuid,
  actor_role  text,
  action      text not null,      -- INSERT/UPDATE/DELETE/READ/EXPORT/AI_EXTRACT/...
  table_name  text not null,
  record_id   uuid,
  before      jsonb,
  after       jsonb,
  at          timestamptz not null default now()
);
create index audit_tenant_at_idx on public.audit_log(tenant_id, at desc);

create or replace function app.audit_row() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
begin
  insert into public.audit_log(tenant_id, actor, actor_role, action, table_name, record_id, before, after)
  values (
    app.try_uuid(v_row->>'tenant_id'),
    auth.uid(),
    coalesce(auth.role(), 'unknown'),
    tg_op,
    tg_table_name,
    app.try_uuid(coalesce(v_row->>'id', v_row->>'tenant_id')),
    v_old,
    v_new
  );
  return coalesce(new, old);
end $$;

create or replace function app.audit_immutable() returns trigger
language plpgsql as $$
begin
  raise exception 'audit_log is append-only' using errcode = '42501';
end $$;

create trigger audit_log_no_update before update or delete on public.audit_log
  for each row execute function app.audit_immutable();
create trigger audit_log_no_truncate before truncate on public.audit_log
  for each statement execute function app.audit_immutable();

-- Explicit access logging for reads/exports (Postgres cannot trigger on SELECT).
create or replace function public.log_phi_access(p_tenant uuid, p_table text, p_record uuid, p_action text)
returns void language plpgsql security definer set search_path = public, pg_temp as $$
begin
  if not app.is_member(p_tenant) then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  if p_action not in ('READ','EXPORT','PRINT','AI_EXTRACT','AI_SUGGEST','SHEETS_APPEND') then
    raise exception 'invalid action' using errcode = '22023';
  end if;
  insert into public.audit_log(tenant_id, actor, actor_role, action, table_name, record_id)
  values (p_tenant, auth.uid(), coalesce(auth.role(),'unknown'), p_action, p_table, p_record);
end $$;

-- ---------------------------------------------------------------------------
-- Triggers
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['tenants','tenant_settings','patients','captures','diagnostics','care_plans','procedures','followups'] loop
    execute format('create trigger %I_touch before update on public.%I for each row execute function app.touch_updated_at()', t, t);
  end loop;
  foreach t in array array['tenants','tenant_settings','memberships','patients','visits','captures','diagnostics','care_plans','procedures','followups'] loop
    execute format('create trigger %I_audit after insert or update or delete on public.%I for each row execute function app.audit_row()', t, t);
  end loop;
end $$;

create trigger diagnostics_stamps before insert or update on public.diagnostics
  for each row execute function app.diagnostics_status_stamps();
create trigger procedures_stamps before insert or update on public.procedures
  for each row execute function app.procedures_status_stamps();
create trigger care_plans_guard before insert or update on public.care_plans
  for each row execute function app.care_plan_guard();

-- ---------------------------------------------------------------------------
-- Row-Level Security
-- ---------------------------------------------------------------------------
alter table public.tenants          enable row level security;
alter table public.memberships      enable row level security;
alter table public.tenant_settings  enable row level security;
alter table public.patients         enable row level security;
alter table public.visits           enable row level security;
alter table public.captures         enable row level security;
alter table public.diagnostics      enable row level security;
alter table public.care_plans       enable row level security;
alter table public.procedures       enable row level security;
alter table public.followups        enable row level security;
alter table public.digests          enable row level security;
alter table public.sheet_sync_log   enable row level security;
alter table public.audit_log        enable row level security;

-- tenants: members read; owners update; creation only via create_tenant().
create policy tenants_select on public.tenants for select using (app.is_member(id));
create policy tenants_update on public.tenants for update
  using (app.has_role(id, array['owner'])) with check (app.has_role(id, array['owner']));

-- memberships: members see their tenant's roster; owners manage it.
create policy memberships_select on public.memberships for select using (app.is_member(tenant_id));
create policy memberships_write on public.memberships for all
  using (app.has_role(tenant_id, array['owner'])) with check (app.has_role(tenant_id, array['owner']));

-- settings: members read (reminder thresholds drive UI); owners write.
create policy settings_select on public.tenant_settings for select using (app.is_member(tenant_id));
create policy settings_update on public.tenant_settings for update
  using (app.has_role(tenant_id, array['owner'])) with check (app.has_role(tenant_id, array['owner']));

-- PHI tables: members read/insert/update; NO delete policy (soft delete only).
do $$
declare t text;
begin
  foreach t in array array['patients','visits','captures','diagnostics','care_plans','procedures','followups'] loop
    execute format('create policy %I_select on public.%I for select using (app.is_member(tenant_id))', t, t);
    execute format('create policy %I_insert on public.%I for insert with check (app.is_member(tenant_id))', t, t);
    execute format('create policy %I_update on public.%I for update using (app.is_member(tenant_id)) with check (app.is_member(tenant_id))', t, t);
  end loop;
end $$;

create policy digests_select   on public.digests        for select using (app.is_member(tenant_id));
create policy sheetlog_select  on public.sheet_sync_log for select using (app.is_member(tenant_id));
create policy sheetlog_insert  on public.sheet_sync_log for insert with check (app.is_member(tenant_id));
create policy audit_select     on public.audit_log      for select using (app.has_role(tenant_id, array['owner']));

-- ---------------------------------------------------------------------------
-- Grants (Supabase roles). anon gets nothing.
-- ---------------------------------------------------------------------------
revoke all on all tables in schema public from anon;
grant usage on schema app to authenticated, service_role;
grant execute on all functions in schema app to authenticated, service_role;

grant select, update                 on public.tenants         to authenticated;
grant select, insert, update, delete on public.memberships     to authenticated;
grant select, update                 on public.tenant_settings to authenticated;
grant select, insert, update on public.patients, public.visits, public.captures, public.diagnostics,
                                public.care_plans, public.procedures, public.followups to authenticated;
grant select                         on public.digests         to authenticated;
grant select, insert                 on public.sheet_sync_log  to authenticated;
grant select                         on public.audit_log       to authenticated;
revoke delete on public.patients, public.visits, public.captures, public.diagnostics,
                 public.care_plans, public.procedures, public.followups, public.audit_log from authenticated;
revoke insert, update, delete, truncate on public.audit_log from authenticated;
-- Supabase's default privileges grant TRUNCATE/REFERENCES/TRIGGER on new tables;
-- TRUNCATE bypasses RLS, so remove them from app roles everywhere.
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;

-- ---------------------------------------------------------------------------
-- RPC: onboarding
-- ---------------------------------------------------------------------------
create or replace function public.create_tenant(p_name text, p_display_name text default null)
returns uuid language plpgsql security definer set search_path = public, pg_temp as $$
declare v_id uuid;
begin
  if auth.uid() is null then
    raise exception 'not authenticated' using errcode = '42501';
  end if;
  insert into public.tenants(name) values (trim(p_name)) returning id into v_id;
  insert into public.tenant_settings(tenant_id) values (v_id);
  insert into public.memberships(tenant_id, user_id, role, display_name)
  values (v_id, auth.uid(), 'owner', p_display_name);
  return v_id;
end $$;

-- ---------------------------------------------------------------------------
-- Reminder engine. Idempotent: safe to run every hour, or on page load.
-- ---------------------------------------------------------------------------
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
    and pr.status = 'recommended' and pr.kind in ('prp','biologic','surgery')
    and pr.recommended_at + make_interval(days => s.unbooked_lead_days) <= now()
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

  -- Wake snoozed items.
  update public.followups set status = 'open', snoozed_until = null
  where tenant_id = p_tenant and status = 'snoozed' and snoozed_until <= now();

  return v_new;
end $$;

-- Follow-up queue joined with minimal patient + source context.
create or replace view public.followup_queue with (security_invoker = true) as
select f.id, f.tenant_id, f.patient_id, f.kind, f.status, f.due_at, f.snoozed_until,
       f.last_contacted_at, f.contact_attempts, f.notes, f.source_type, f.source_id, f.due_key,
       p.full_name, p.phone, p.clinic_patient_id,
       coalesce(d.kind, pr.kind)               as source_kind,
       coalesce(d.body_region, pr.body_region) as body_region,
       greatest(0, floor(extract(epoch from (now() - f.due_at)) / 86400))::int as days_overdue
from public.followups f
join public.patients p on p.tenant_id = f.tenant_id and p.id = f.patient_id and p.deleted_at is null
left join public.diagnostics d on f.source_type = 'diagnostic' and d.tenant_id = f.tenant_id and d.id = f.source_id
left join public.procedures pr on f.source_type = 'procedure'  and pr.tenant_id = f.tenant_id and pr.id = f.source_id;
revoke all on public.followup_queue from anon;
grant select on public.followup_queue to authenticated;

-- Daily digest: counts only (safe to push to a webhook / notification).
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
        where tenant_id = p_tenant and status = 'ordered')
  ) into v;
  insert into public.digests(tenant_id, digest_date, counts) values (p_tenant, p_date, v)
  on conflict (tenant_id, digest_date) do update set counts = excluded.counts;
  return v;
end $$;

-- ---------------------------------------------------------------------------
-- Analytics (SECURITY INVOKER: RLS applies; explicit membership check too)
-- ---------------------------------------------------------------------------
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
           bool_or(pr.kind = 'surgery')                                                  as rec_surg,
           bool_or(pr.kind = 'surgery' and pr.status in ('booked','done'))              as conv_surg
    from mri_pts m
    left join public.procedures pr on pr.tenant_id = p_tenant and pr.patient_id = m.patient_id
                                  and pr.recommended_at >= m.first_mri
    group by m.patient_id
  ),
  consult_pts as (
    select distinct patient_id from v_in where visit_type = 'new'
  ),
  consult_conv as (
    select c.patient_id,
           exists (select 1 from public.procedures pr
                   where pr.tenant_id = p_tenant and pr.patient_id = c.patient_id
                     and pr.kind in ('prp','biologic','surgery') and pr.status in ('booked','done')) as converted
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

revoke execute on function public.create_tenant(text, text)            from public, anon;
revoke execute on function public.generate_followups(uuid)             from public, anon;
revoke execute on function public.build_digest(uuid, date)             from public, anon;
revoke execute on function public.analytics_summary(uuid, date, date)  from public, anon;
revoke execute on function public.log_phi_access(uuid, text, uuid, text) from public, anon;
grant execute on function public.create_tenant(text, text)            to authenticated;
grant execute on function public.generate_followups(uuid)             to authenticated, service_role;
grant execute on function public.build_digest(uuid, date)             to authenticated, service_role;
grant execute on function public.analytics_summary(uuid, date, date)  to authenticated;
grant execute on function public.log_phi_access(uuid, text, uuid, text) to authenticated;
