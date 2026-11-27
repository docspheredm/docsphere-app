import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

/**
 * POST { q?, clinic_patient_id? } → up to 8 candidate patients (RLS-scoped).
 * POST (not GET) so names never appear in URLs, logs or browser history.
 */
export async function POST(request: NextRequest) {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });

  const body = (await request.json().catch(() => ({}))) as { q?: string; clinic_patient_id?: string };
  const q = (body.q ?? "").trim().slice(0, 80);
  const mrn = (body.clinic_patient_id ?? "").trim().slice(0, 60);
  if (!q && !mrn) return NextResponse.json({ patients: [] });

  const esc = (s: string) => s.replace(/[%_,()]/g, " ");
  const ors: string[] = [];
  if (mrn) ors.push(`clinic_patient_id.eq.${esc(mrn)}`);
  if (q) {
    ors.push(`full_name.ilike.%${esc(q)}%`);
    if (/^\+?\d{5,}$/.test(q.replace(/\s/g, ""))) ors.push(`phone.ilike.%${q.replace(/\D/g, "").slice(-8)}%`);
    else ors.push(`clinic_patient_id.ilike.%${esc(q)}%`);
  }
  const { data } = await supabase
    .from("patients")
    .select("id, full_name, clinic_patient_id, phone, age_years, sex")
    .is("deleted_at", null)
    .or(ors.join(","))
    .limit(8);
  return NextResponse.json({ patients: data ?? [] }, { headers: { "Cache-Control": "no-store" } });
}
