-- Tighten Supabase default privileges and pin search_path on helper functions.
-- (Supabase grants ALL on new public tables/views to anon/authenticated by default.)

revoke all on public.tenants, public.tenant_settings, public.digests, public.sheet_sync_log,
              public.followup_queue from authenticated;
grant select, update on public.tenants         to authenticated;
grant select, update on public.tenant_settings to authenticated;
grant select         on public.digests         to authenticated;
grant select, insert on public.sheet_sync_log  to authenticated;
grant select         on public.followup_queue  to authenticated;
revoke truncate, references, trigger on all tables in schema public from anon, authenticated;

alter function app.touch_updated_at()           set search_path = public, pg_temp;
alter function app.is_service()                 set search_path = public, pg_temp;
alter function app.try_uuid(text)               set search_path = public, pg_temp;
alter function app.diagnostics_status_stamps()  set search_path = public, pg_temp;
alter function app.care_plan_guard()            set search_path = public, pg_temp;
alter function app.procedures_status_stamps()   set search_path = public, pg_temp;
alter function app.audit_immutable()            set search_path = public, pg_temp;

-- Audit rows for the tenants table itself carry the tenant's own id as tenant_id.
create or replace function app.audit_row() returns trigger
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_old jsonb := case when tg_op in ('UPDATE','DELETE') then to_jsonb(old) end;
  v_new jsonb := case when tg_op in ('INSERT','UPDATE') then to_jsonb(new) end;
  v_row jsonb := coalesce(v_new, v_old);
  v_tenant uuid := app.try_uuid(coalesce(v_row->>'tenant_id', case when tg_table_name = 'tenants' then v_row->>'id' end));
begin
  insert into public.audit_log(tenant_id, actor, actor_role, action, table_name, record_id, before, after)
  values (v_tenant, auth.uid(), coalesce(auth.role(), 'unknown'), tg_op, tg_table_name,
          app.try_uuid(coalesce(v_row->>'id', v_row->>'tenant_id')), v_old, v_new);
  return coalesce(new, old);
end $$;
