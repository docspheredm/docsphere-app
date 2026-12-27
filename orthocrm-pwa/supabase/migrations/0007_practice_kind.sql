-- A workspace is either an individual surgeon's practice or a clinic team.
alter table public.tenants
  add column kind text not null default 'clinic' check (kind in ('individual','clinic'));
comment on column public.tenants.kind is 'Config: individual practice or clinic team (wording only; isolation is identical)';
