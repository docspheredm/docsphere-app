-- Doctor beta agreement & consent: one row per user per accepted version (append-only).
create table public.agreements (
  id           bigint generated always as identity primary key,
  user_id      uuid not null references auth.users(id) on delete cascade,
  version      text not null check (version ~ '^[0-9]+\.[0-9]+$'),
  items        jsonb not null,            -- each checkbox the doctor ticked
  accepted_at  timestamptz not null default now(),
  user_agent   text check (length(user_agent) <= 400),
  unique (user_id, version)
);
comment on table public.agreements is 'Record of each doctor accepting the beta agreement (evidence of consent)';

alter table public.agreements enable row level security;
create policy agreements_select_own on public.agreements for select using (user_id = auth.uid());
create policy agreements_insert_own on public.agreements for insert with check (user_id = auth.uid());
-- No update/delete policy: an acceptance record cannot be altered by the app.

revoke all on public.agreements from anon, authenticated;
grant select, insert on public.agreements to authenticated;
