import Link from "next/link";
import { notFound } from "next/navigation";
import { z } from "zod";
import { requireContext } from "@/lib/tenant";
import type { Implant } from "@/lib/types";
import { SurgeryEditor } from "./editor";

export const metadata = { title: "Surgery record" };

export default async function SurgeryRecord({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!z.string().uuid().safeParse(id).success) notFound();
  const ctx = await requireContext();
  const db = ctx.supabase;
  const { data: s } = await db.from("surgeries").select("*, patients(id, full_name, clinic_patient_id, age_years, sex)").eq("id", id).maybeSingle();
  if (!s) notFound();
  await db.rpc("log_phi_access", { p_tenant: ctx.tenant.id, p_table: "surgeries", p_record: id, p_action: "READ" });
  const { data: reviews } = await db.from("surgery_reviews").select("id, due_date, label, status, notes, done_at").eq("surgery_id", id).order("due_date");
  const p = s.patients as { id: string; full_name: string; clinic_patient_id: string | null; age_years: number | null; sex: string | null };
  const str = (x: unknown) => (x == null ? "" : String(x));

  return (
    <div className="space-y-4">
      <div>
        <Link href="/surgery" className="text-sm text-slate-500 hover:underline">← Surgery</Link>
        <h1 className="text-2xl font-semibold">{s.procedure_name || "Surgery record"}</h1>
        <p className="text-sm text-slate-500">
          <Link href={`/patients/${p.id}`} className="font-medium text-slate-700 hover:underline">{p.full_name}</Link>
          {[p.clinic_patient_id, p.age_years && `${p.age_years} y`, p.sex].filter(Boolean).map((x) => ` · ${x}`)}
        </p>
      </div>
      <SurgeryEditor
        id={id}
        initial={{
          status: s.status, procedure_name: str(s.procedure_name), body_region: str(s.body_region), laterality: str(s.laterality),
          pre_op_diagnosis: str(s.pre_op_diagnosis), post_op_diagnosis: str(s.post_op_diagnosis), hospital: str(s.hospital),
          scheduled_for: s.scheduled_for ? String(s.scheduled_for).slice(0, 16) : "", surgery_date: str(s.surgery_date),
          surgeon: str(s.surgeon), assistants: str(s.assistants), anaesthesia: str(s.anaesthesia),
          operative_notes: str(s.operative_notes), complications: str(s.complications), implants: (s.implants ?? []) as Implant[],
          admission_date: str(s.admission_date), discharge_date: str(s.discharge_date),
          discharge_summary: str(s.discharge_summary), discharge_advice: str(s.discharge_advice),
        }}
        reviews={(reviews ?? []).map((r) => ({ id: r.id, due_date: r.due_date, label: r.label, status: r.status, notes: r.notes ?? "" }))}
      />
    </div>
  );
}
