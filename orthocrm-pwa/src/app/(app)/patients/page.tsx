import { requireContext } from "@/lib/tenant";
import { createPatient } from "../actions";
import { PatientTable } from "./patient-table";

export const metadata = { title: "Patients" };

const ERR: Record<string, string> = {
  invalid: "Please check the details.",
  duplicate: "A patient with that registration number already exists.",
  failed: "Couldn't save the patient.",
};

// Name search is done client-side (PatientTable) so names never land in URLs.
export default async function PatientsPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const ctx = await requireContext();
  const { e } = await searchParams;
  const { data } = await ctx.supabase
    .from("patients")
    .select("id, full_name, clinic_patient_id, age_years, sex, referral_source, created_at")
    .eq("tenant_id", ctx.tenant.id)
    .is("deleted_at", null)
    .order("created_at", { ascending: false })
    .limit(200);

  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-semibold">Patients</h1>
      <details className="card">
        <summary className="cursor-pointer font-medium">+ Add patient manually</summary>
        <NewPatientForm />
      </details>
      {e && ERR[e] && <p className="text-sm text-red-600">{ERR[e]}</p>}
      <PatientTable rows={data ?? []} />
    </div>
  );
}

function NewPatientForm() {
  return (
    <form action={createPatient} className="mt-4 grid gap-3 sm:grid-cols-3">
      <div className="sm:col-span-2"><label className="label">Full name</label><input name="full_name" required className="input" /></div>
      <div><label className="label">Registration / UHID</label><input name="clinic_patient_id" className="input" /></div>
      <div><label className="label">Phone</label><input name="phone" type="tel" className="input" /></div>
      <div className="grid grid-cols-2 gap-2">
        <div><label className="label">Age</label><input name="age_years" type="number" min={0} max={130} className="input" /></div>
        <div><label className="label">Sex</label><select name="sex" className="input"><option value="">—</option><option>M</option><option>F</option><option value="O">Other</option></select></div>
      </div>
      <div><label className="label">Referral source</label><input name="referral_source" className="input" placeholder="GP, Google, Instagram…" list="ref-sources" /></div>
      <datalist id="ref-sources">{["Doctor referral", "Google", "Instagram", "Facebook", "Patient referral", "Walk-in", "Corporate camp", "Insurance"].map((s) => <option key={s} value={s} />)}</datalist>
      <details className="sm:col-span-3 rounded-lg border border-slate-200 p-3">
        <summary className="cursor-pointer text-sm font-medium">Referred by another doctor?</summary>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div><label className="label">Referring doctor</label><input name="referring_doctor_name" className="input" placeholder="Dr …" /></div>
          <div><label className="label">Their hospital / clinic</label><input name="referring_doctor_clinic" className="input" /></div>
          <div><label className="label">Their phone</label><input name="referring_doctor_phone" type="tel" className="input" /></div>
          <div><label className="label">Specialty</label><input name="referring_doctor_specialty" className="input" /></div>
          <div className="sm:col-span-2"><label className="label">Reason for referral / notes</label><textarea name="referring_doctor_notes" className="input min-h-16" /></div>
        </div>
      </details>
      <div><label className="label">Log visit</label><select name="log_visit" className="input"><option value="new">New consultation today</option><option value="follow_up">Follow-up today</option><option value="none">Don&apos;t log</option></select></div>
      <div className="flex items-end"><button className="btn-primary w-full">Save patient</button></div>
    </form>
  );
}

