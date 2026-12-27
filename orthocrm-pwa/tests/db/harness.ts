import { PGlite } from "@electric-sql/pglite";
import { readFileSync } from "node:fs";
import { join } from "node:path";

/** Minimal stand-ins for the Supabase pieces the migration depends on. */
const SUPABASE_STUBS = `
  create role anon nologin;
  create role authenticated nologin;
  create role service_role nologin bypassrls;
  create schema auth;
  create table auth.users (id uuid primary key, email text);
  create function auth.uid() returns uuid language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid $$;
  create function auth.role() returns text language sql stable as
    $$ select nullif(current_setting('request.jwt.claim.role', true), '') $$;
  grant usage on schema auth to anon, authenticated, service_role;
  grant usage on schema public to anon, authenticated, service_role;
`;

export type Db = Awaited<ReturnType<typeof createDb>>;

export async function createDb() {
  const pg = new PGlite();
  await pg.exec(SUPABASE_STUBS);
  const migration = readFileSync(join(__dirname, "../../supabase/migrations/0001_orthocrm_schema.sql"), "utf8");
  await pg.exec(migration);
  for (const m of ["0003_hardening.sql", "0004_patient_sheet.sql", "0005_referrals_pdfs_scans.sql", "0007_practice_kind.sql", "0008_agreements.sql", "0009_surgical_module.sql"]) {
    await pg.exec(readFileSync(join(__dirname, "../../supabase/migrations/" + m), "utf8"));
  }
  // service_role needs table access like on Supabase
  await pg.exec(`grant all on all tables in schema public to service_role;`);

  async function asSuperuser() {
    await pg.exec(`reset role; select set_config('request.jwt.claim.sub', '', false); select set_config('request.jwt.claim.role', '', false);`);
  }
  async function asUser(userId: string) {
    await asSuperuser();
    await pg.query(`select set_config('request.jwt.claim.sub', $1, false), set_config('request.jwt.claim.role', 'authenticated', false)`, [userId]);
    await pg.exec(`set role authenticated`);
  }
  async function asAnon() {
    await asSuperuser();
    await pg.exec(`select set_config('request.jwt.claim.role', 'anon', false); set role anon;`);
  }
  async function asService() {
    await asSuperuser();
    await pg.exec(`select set_config('request.jwt.claim.role', 'service_role', false); set role service_role;`);
  }
  async function createUser(id: string, email: string) {
    await asSuperuser();
    await pg.query(`insert into auth.users(id, email) values ($1, $2)`, [id, email]);
  }
  return { pg, asUser, asAnon, asService, asSuperuser, createUser };
}
