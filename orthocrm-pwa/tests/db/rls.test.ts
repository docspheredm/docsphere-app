import { beforeAll, describe, expect, it } from "vitest";
import { createDb, type Db } from "./harness";

const A_OWNER = "00000000-0000-4000-8000-00000000000a";
const A_STAFF = "00000000-0000-4000-8000-0000000000a5";
const B_OWNER = "00000000-0000-4000-8000-00000000000b";
const OUTSIDER = "00000000-0000-4000-8000-0000000000ff";

let db: Db;
let tenantA: string;
let tenantB: string;
let patientA: string;
let patientB: string;

async function one<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T> {
  const r = await db.pg.query<T>(sql, params);
  return r.rows[0];
}
async function rows<T = Record<string, unknown>>(sql: string, params: unknown[] = []): Promise<T[]> {
  return (await db.pg.query<T>(sql, params)).rows;
}

beforeAll(async () => {
  db = await createDb();
  for (const [id, e] of [[A_OWNER, "a@x"], [A_STAFF, "as@x"], [B_OWNER, "b@x"], [OUTSIDER, "o@x"]]) {
    await db.createUser(id, e);
  }
  await db.asUser(A_OWNER);
  tenantA = (await one<{ id: string }>(`select public.create_tenant('Clinic A', 'Dr A') as id`)).id;
  await db.pg.query(`insert into memberships(tenant_id, user_id, role) values ($1, $2, 'staff')`, [tenantA, A_STAFF]);
  patientA = (await one<{ id: string }>(
    `insert into patients(tenant_id, full_name, phone, referral_source) values ($1, 'Asha Rao', '+910000000001', 'Google') returning id`,
    [tenantA],
  )).id;

  await db.asUser(B_OWNER);
  tenantB = (await one<{ id: string }>(`select public.create_tenant('Clinic B') as id`)).id;
  patientB = (await one<{ id: string }>(
    `insert into patients(tenant_id, full_name) values ($1, 'Bilal Khan') returning id`,
    [tenantB],
  )).id;
});

describe("tenant isolation (BLOCKING)", () => {
  it("clinic A sees only its own patients", async () => {
    await db.asUser(A_OWNER);
    const r = await rows<{ id: string }>(`select id from patients`);
    expect(r.map((x) => x.id)).toEqual([patientA]);
  });

  it("clinic A querying clinic B by id returns zero rows", async () => {
    await db.asUser(A_OWNER);
    expect(await rows(`select * from patients where id = $1`, [patientB])).toHaveLength(0);
    expect(await rows(`select * from tenants where id = $1`, [tenantB])).toHaveLength(0);
    expect(await rows(`select * from tenant_settings where tenant_id = $1`, [tenantB])).toHaveLength(0);
  });

  it("clinic A cannot insert into clinic B", async () => {
    await db.asUser(A_OWNER);
    await expect(db.pg.query(`insert into patients(tenant_id, full_name) values ($1, 'x')`, [tenantB])).rejects.toThrow();
  });

  it("clinic A cannot update clinic B rows (silently 0 rows)", async () => {
    await db.asUser(A_OWNER);
    const r = await db.pg.query(`update patients set full_name = 'hacked' where id = $1`, [patientB]);
    expect(r.affectedRows).toBe(0);
  });

  it("a row in clinic A cannot reference a clinic B patient (composite FK)", async () => {
    await db.asUser(A_OWNER);
    await expect(
      db.pg.query(`insert into diagnostics(tenant_id, patient_id, kind) values ($1, $2, 'mri')`, [tenantA, patientB]),
    ).rejects.toThrow();
  });

  it("an authenticated outsider with no membership sees nothing", async () => {
    await db.asUser(OUTSIDER);
    expect(await rows(`select * from patients`)).toHaveLength(0);
    expect(await rows(`select * from followup_queue`)).toHaveLength(0);
    await expect(db.pg.query(`select public.analytics_summary($1, '2020-01-01', '2030-01-01')`, [tenantA])).rejects.toThrow();
    await expect(db.pg.query(`select public.generate_followups($1)`, [tenantA])).rejects.toThrow();
    await expect(db.pg.query(`select public.log_phi_access($1, 'patients', $2, 'READ')`, [tenantA, patientA])).rejects.toThrow();
  });

  it("anon has no table access at all", async () => {
    await db.asAnon();
    await expect(db.pg.query(`select * from patients`)).rejects.toThrow();
    await expect(db.pg.query(`select public.create_tenant('x')`)).rejects.toThrow();
  });
});

describe("data integrity (BLOCKING)", () => {
  it("app users cannot delete PHI rows", async () => {
    await db.asUser(A_OWNER);
    await expect(db.pg.query(`delete from patients where id = $1`, [patientA])).rejects.toThrow();
  });

  it("writes produce audit entries, visible to owner only", async () => {
    await db.asUser(A_OWNER);
    const r = await rows<{ action: string }>(
      `select action from audit_log where table_name = 'patients' and record_id = $1`,
      [patientA],
    );
    expect(r.map((x) => x.action)).toContain("INSERT");
    const t = await rows(`select * from audit_log where table_name = 'tenants' and tenant_id = $1`, [tenantA]);
    expect(t.length).toBeGreaterThan(0); // clinic creation is visible in its own audit trail
    await db.asUser(A_STAFF);
    expect(await rows(`select * from audit_log`)).toHaveLength(0);
  });

  it("audit log is append-only even for the superuser", async () => {
    await db.asSuperuser();
    await expect(db.pg.query(`update audit_log set action = 'x'`)).rejects.toThrow(/append-only/);
    await expect(db.pg.query(`delete from audit_log`)).rejects.toThrow(/append-only/);
  });

  it("explicit READ access is logged", async () => {
    await db.asUser(A_STAFF);
    await db.pg.query(`select public.log_phi_access($1, 'patients', $2, 'READ')`, [tenantA, patientA]);
    await db.asUser(A_OWNER);
    const r = await rows(`select * from audit_log where action = 'READ' and actor = $1`, [A_STAFF]);
    expect(r).toHaveLength(1);
  });

  it("staff cannot change tenant settings; owner can", async () => {
    await db.asUser(A_STAFF);
    const r = await db.pg.query(`update tenant_settings set blood_overdue_hours = 1 where tenant_id = $1`, [tenantA]);
    expect(r.affectedRows).toBe(0);
    await db.asUser(A_OWNER);
    const r2 = await db.pg.query(`update tenant_settings set blood_overdue_hours = 48 where tenant_id = $1`, [tenantA]);
    expect(r2.affectedRows).toBe(1);
  });
});

describe("care plan sign-off (decision support, never autonomous)", () => {
  it("staff cannot sign off; clinician/owner can; signed plan is locked", async () => {
    await db.asUser(A_STAFF);
    const plan = await one<{ id: string }>(
      `insert into care_plans(tenant_id, patient_id, suggestions) values ($1, $2, '[]') returning id`,
      [tenantA, patientA],
    );
    await expect(
      db.pg.query(`update care_plans set status = 'signed_off', selected_pathway = 'prp_biologics' where id = $1`, [plan.id]),
    ).rejects.toThrow(/clinician/);

    await db.asUser(A_OWNER);
    await expect(db.pg.query(`update care_plans set status = 'signed_off' where id = $1`, [plan.id])).rejects.toThrow(/pathway/);
    await db.pg.query(`update care_plans set status = 'signed_off', selected_pathway = 'prp_biologics' where id = $1`, [plan.id]);
    const signed = await one<{ signed_off_by: string; signed_off_at: string }>(
      `select signed_off_by, signed_off_at from care_plans where id = $1`,
      [plan.id],
    );
    expect(signed.signed_off_by).toBe(A_OWNER);
    expect(signed.signed_off_at).toBeTruthy();
    await expect(db.pg.query(`update care_plans set clinician_notes = 'edit' where id = $1`, [plan.id])).rejects.toThrow(/locked/);
  });
});

describe("reminder engine", () => {
  it("creates overdue items per threshold, is idempotent, and auto-resolves", async () => {
    await db.asUser(A_OWNER);
    const blood = await one<{ id: string }>(
      `insert into diagnostics(tenant_id, patient_id, kind, ordered_at) values ($1, $2, 'blood', now() - interval '50 hours') returning id`,
      [tenantA, patientA],
    );
    await db.pg.query(
      `insert into diagnostics(tenant_id, patient_id, kind, ordered_at) values ($1, $2, 'blood', now() - interval '10 hours')`,
      [tenantA, patientA],
    ); // not yet overdue
    await db.pg.query(
      `insert into diagnostics(tenant_id, patient_id, kind, body_region, ordered_at) values ($1, $2, 'xray', 'knee', now() - interval '5 days')`,
      [tenantA, patientA],
    );
    const mri = await one<{ id: string }>(
      `insert into diagnostics(tenant_id, patient_id, kind, body_region, status, ordered_at) values ($1, $2, 'mri', 'shoulder', 'received', now() - interval '2 days') returning id`,
      [tenantA, patientA],
    );
    await db.pg.query(
      `insert into procedures(tenant_id, patient_id, kind, status, performed_at) values ($1, $2, 'prp', 'done', now() - interval '15 days')`,
      [tenantA, patientA],
    );
    const lead = await one<{ id: string }>(
      `insert into surgeries(tenant_id, patient_id, status, procedure_name, advised_at) values ($1, $2, 'advised', 'TKR', now() - interval '31 days') returning id`,
      [tenantA, patientA],
    );

    const created = await one<{ n: number }>(`select public.generate_followups($1) as n`, [tenantA]);
    // blood(1) + xray(1) + mri discussion(1) + PRP day 3 & 14 (2) + surgery advised, not scheduled (1)
    expect(created.n).toBe(6);
    const again = await one<{ n: number }>(`select public.generate_followups($1) as n`, [tenantA]);
    expect(again.n).toBe(0);

    const kinds = (await rows<{ kind: string }>(`select kind from followup_queue where status = 'open' order by kind`)).map((r) => r.kind);
    expect(kinds).toEqual([
      "blood_overdue",
      "imaging_overdue",
      "mri_discussion",
      "post_procedure_checkin",
      "post_procedure_checkin",
      "surgery_pending",
    ]);

    await db.pg.query(`update diagnostics set status = 'received' where id = $1`, [blood.id]);
    await db.pg.query(`update diagnostics set status = 'discussed' where id = $1`, [mri.id]);
    await db.pg.query(`update surgeries set status = 'scheduled', scheduled_for = now() + interval '3 days' where id = $1`, [lead.id]);
    await db.pg.query(`select public.generate_followups($1)`, [tenantA]);
    const open = (await rows<{ kind: string }>(`select kind from followup_queue where status = 'open' order by kind`)).map((r) => r.kind);
    expect(open).toEqual(["imaging_overdue", "post_procedure_checkin", "post_procedure_checkin"]);
  });

  it("service role can run it for any tenant (cron)", async () => {
    await db.asService();
    const r = await one<{ n: number }>(`select public.generate_followups($1) as n`, [tenantB]);
    expect(r.n).toBe(0);
    const d = await one<{ v: { open_followups: number } }>(`select public.build_digest($1) as v`, [tenantA]);
    expect(d.v.open_followups).toBe(3);
  });

  it("clinic B never sees clinic A follow-ups", async () => {
    await db.asUser(B_OWNER);
    expect(await rows(`select * from followup_queue`)).toHaveLength(0);
    expect(await rows(`select * from followups`)).toHaveLength(0);
  });
});

describe("analytics", () => {
  it("computes footfall, referral mix and MRI→procedure conversion", async () => {
    await db.asUser(A_OWNER);
    const p2 = (await one<{ id: string }>(
      `insert into patients(tenant_id, full_name, referral_source) values ($1, 'C D', 'GP referral') returning id`,
      [tenantA],
    )).id;
    await db.pg.query(
      `insert into visits(tenant_id, patient_id, visit_type) values ($1, $2, 'new'), ($1, $3, 'new'), ($1, $2, 'follow_up')`,
      [tenantA, patientA, p2],
    );
    type Summary = { footfall: Record<string, number>; referral_sources: unknown[]; mri_conversion: Record<string, number>; consult_conversion: Record<string, number>; turnaround_hours: Record<string, { received: number }> };
    const r = await one<{ v: Summary }>(
      `select public.analytics_summary($1, current_date - 60, current_date) as v`,
      [tenantA],
    );
    expect(r.v.footfall.total).toBe(3);
    expect(r.v.footfall.new).toBe(2);
    expect(r.v.footfall.follow_up).toBe(1);
    expect(r.v.referral_sources).toHaveLength(2);
    expect(r.v.mri_conversion.mri_patients).toBe(1);
    expect(r.v.mri_conversion.recommended_surgery).toBe(0); // surgery was advised before the MRI
    expect(r.v.consult_conversion.new_patients).toBe(2);
    expect(r.v.consult_conversion.converted).toBe(1); // patient A has a scheduled surgery + done PRP
    expect(r.v.turnaround_hours.blood.received).toBe(1);
  });
});

describe("no table wipes", () => {
  it("signed-in users cannot TRUNCATE clinical tables (TRUNCATE bypasses RLS)", async () => {
    await db.asSuperuser();
    await db.pg.exec(`grant truncate on public.patients to authenticated`); // simulate Supabase default privileges
    await db.pg.exec(`revoke truncate, references, trigger on all tables in schema public from anon, authenticated`);
    await db.asUser(A_OWNER);
    await expect(db.pg.query(`truncate public.patients cascade`)).rejects.toThrow();
  });
});

describe("records sheet view", () => {
  it("shows each clinic only its own patients, with latest activity", async () => {
    await db.asUser(A_OWNER);
    const a = await rows<{ full_name: string; visit_count: number; open_followups: number; last_test: string | null }>(
      `select full_name, visit_count, open_followups, last_test from patient_sheet order by full_name`,
    );
    expect(a.map((r) => r.full_name)).toEqual(["Asha Rao", "C D"]);
    const asha = a.find((r) => r.full_name === "Asha Rao")!;
    expect(asha.visit_count).toBeGreaterThan(0);
    expect(asha.last_test).not.toBeNull();
    await db.asUser(B_OWNER);
    const b = await rows<{ full_name: string }>(`select full_name from patient_sheet`);
    expect(b.map((r) => r.full_name)).toEqual(["Bilal Khan"]);
    await db.asAnon();
    await expect(db.pg.query(`select * from patient_sheet`)).rejects.toThrow();
  });
});

describe("referring doctor and new capture types", () => {
  it("stores referring doctor details and shows them in the sheet", async () => {
    await db.asUser(A_OWNER);
    await db.pg.query(`update patients set referring_doctor_name = 'Dr Test Referrer', referring_doctor_clinic = 'Test Clinic' where id = $1`, [patientA]);
    const r = await one<{ referring_doctor_name: string }>(`select referring_doctor_name from patient_sheet where id = $1`, [patientA]);
    expect(r.referring_doctor_name).toBe("Dr Test Referrer");
  });
  it("accepts scan-image and referral-letter capture types", async () => {
    await db.asUser(A_OWNER);
    for (const t of ["xray_image", "mri_image", "ct_image", "ct_report", "referral_letter"]) {
      await db.pg.query(`insert into captures(tenant_id, doc_type) values ($1, $2)`, [tenantA, t]);
    }
    await expect(db.pg.query(`insert into captures(tenant_id, doc_type) values ($1, 'selfie')`, [tenantA])).rejects.toThrow();
  });
});

describe("practice kind", () => {
  it("owner can mark the workspace as an individual practice; staff cannot", async () => {
    await db.asUser(A_STAFF);
    const r1 = await db.pg.query(`update tenants set kind = 'individual' where id = $1`, [tenantA]);
    expect(r1.affectedRows).toBe(0);
    await db.asUser(A_OWNER);
    await db.pg.query(`update tenants set kind = 'individual' where id = $1`, [tenantA]);
    expect((await one<{ kind: string }>(`select kind from tenants where id = $1`, [tenantA])).kind).toBe("individual");
    await expect(db.pg.query(`update tenants set kind = 'hospital' where id = $1`, [tenantA])).rejects.toThrow();
  });
});

describe("doctor agreement records", () => {
  it("a doctor can record and read only their own acceptance, and can't alter it", async () => {
    await db.asUser(A_OWNER);
    await db.pg.query(`insert into agreements(user_id, version, items) values ($1, '1.0', '{"terms":true}')`, [A_OWNER]);
    await expect(db.pg.query(`insert into agreements(user_id, version, items) values ($1, '1.0', '{}')`, [B_OWNER])).rejects.toThrow();
    await expect(db.pg.query(`update agreements set version = '9.9' where user_id = $1`, [A_OWNER])).rejects.toThrow();
    await expect(db.pg.query(`delete from agreements where user_id = $1`, [A_OWNER])).rejects.toThrow();
    await db.asUser(B_OWNER);
    expect(await rows(`select * from agreements`)).toHaveLength(0);
  });
});


describe("surgical module", () => {
  it("records a surgery with implants, discharge and reviews; reminds about reviews due; isolated per clinic", async () => {
    await db.asUser(A_OWNER);
    const p = (await one<{ id: string }>(`insert into patients(tenant_id, full_name) values ($1, 'Surg Patient') returning id`, [tenantA])).id;
    const s = (await one<{ id: string }>(
      `insert into surgeries(tenant_id, patient_id, status, procedure_name, laterality, pre_op_diagnosis, post_op_diagnosis,
         surgery_date, implants, discharge_date, discharge_summary)
       values ($1, $2, 'done', 'ACL reconstruction', 'right', 'ACL tear', 'Complete ACL tear, medial meniscus tear',
         current_date - 14, '[{"name":"Interference screw","manufacturer":"Acme","size":"8x25mm","lot":"L123","quantity":1}]',
         current_date - 12, 'Uneventful recovery') returning id`, [tenantA, p])).id;
    const r = (await one<{ id: string }>(
      `insert into surgery_reviews(tenant_id, patient_id, surgery_id, due_date, label) values ($1, $2, $3, current_date, 'Suture removal') returning id`,
      [tenantA, p, s])).id;
    await db.pg.query(`insert into surgery_reviews(tenant_id, patient_id, surgery_id, due_date, label) values ($1, $2, $3, current_date + 28, '6-week review')`, [tenantA, p, s]);

    await db.pg.query(`select public.generate_followups($1)`, [tenantA]);
    const due = await rows<{ kind: string; source_kind: string }>(`select kind, source_kind from followup_queue where patient_id = $1 and status = 'open'`, [p]);
    expect(due).toEqual([{ kind: "post_op_review", source_kind: "surgery" }]); // only today's review, not the future one

    const d = await one<{ v: { post_op_reviews_today: number; awaiting_surgery: number } }>(`select public.build_digest($1) as v`, [tenantA]);
    expect(d.v.post_op_reviews_today).toBe(1);

    await db.pg.query(`update surgery_reviews set status = 'done', notes = 'Wound healed' where id = $1`, [r]);
    expect((await one<{ done_at: string }>(`select done_at from surgery_reviews where id = $1`, [r])).done_at).toBeTruthy();
    await db.pg.query(`select public.generate_followups($1)`, [tenantA]);
    expect(await rows(`select 1 from followup_queue where patient_id = $1 and status = 'open'`, [p])).toHaveLength(0);

    const sheet = await one<{ surgery_status: string; next_review: string }>(`select surgery_status, next_review from patient_sheet where id = $1`, [p]);
    expect(sheet.surgery_status).toBe("done");
    expect(sheet.next_review).toBeTruthy();

    await expect(db.pg.query(`insert into surgery_reviews(tenant_id, patient_id, surgery_id, due_date) values ($1, $2, $3, current_date)`, [tenantB, p, s])).rejects.toThrow();
    await db.asUser(B_OWNER);
    expect(await rows(`select * from surgeries`)).toHaveLength(0);
    expect(await rows(`select * from surgery_reviews`)).toHaveLength(0);
  });
});
