import { NextResponse, type NextRequest } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { TENANT_COOKIE } from "@/lib/tenant";
import { geminiConfigured, geminiJson, GeminiError } from "@/lib/gemini";
import { safeError, UserFacingError } from "@/lib/errors";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BYTES = 20 * 1024 * 1024;
const TYPES = new Set(["image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "application/pdf"]);

const S = { type: "STRING", nullable: true };
const SCHEMA = {
  type: "OBJECT",
  properties: {
    procedure_name: S, body_region: S, laterality: { type: "STRING", enum: ["left", "right", "bilateral", "na"], nullable: true },
    pre_op_diagnosis: S, post_op_diagnosis: S, hospital: S, surgeon: S, anaesthesia: S,
    surgery_date: S, admission_date: S, discharge_date: S,
    operative_notes: S, complications: S, discharge_summary: S, discharge_advice: S,
    implants: { type: "ARRAY", items: { type: "OBJECT", properties: { name: { type: "STRING" }, manufacturer: S, size: S, lot: S, quantity: { type: "INTEGER", nullable: true } }, required: ["name"] } },
    reviews: { type: "ARRAY", items: { type: "OBJECT", properties: { due_date: { type: "STRING" }, label: { type: "STRING" } }, required: ["due_date", "label"] } },
  },
};

const SYSTEM = `You read orthopaedic discharge summaries and operative notes and return a structured DRAFT for the surgeon to check.
Rules: copy only what is written; body_region is the joint or region in one or two words (e.g. "knee", "shoulder", "lumbar spine"); never invent values; leave a field null if absent. Dates as YYYY-MM-DD.
operative_notes: the procedure/findings narrative, condensed but faithful. discharge_summary: the hospital course in a few lines.
discharge_advice: medications, weight-bearing, physiotherapy and wound-care advice as written.
implants: every implant, screw, plate, nail, graft fixation, prosthesis component or anchor, with size/lot/manufacturer when written.
reviews: every follow-up / review / suture removal / dressing / X-ray date the document asks for. Convert relative timings
("review after 2 weeks", "suture removal on POD 14") to dates using the discharge date if given, else the surgery date, else the reference dates provided by the user. Label each briefly (e.g. "Suture removal", "6-week review").`;

export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) throw new UserFacingError("Please sign in again.", 401);
    const { data: memberships } = await supabase.from("memberships").select("tenant_id").eq("user_id", auth.user.id);
    const preferred = (await cookies()).get(TENANT_COOKIE)?.value;
    const tenantId = memberships?.find((m) => m.tenant_id === preferred)?.tenant_id ?? memberships?.[0]?.tenant_id;
    if (!tenantId) throw new UserFacingError("No workspace found.", 403);
    if (!geminiConfigured()) throw new UserFacingError("AI reading is not configured — please type the details.");

    const form = await request.formData();
    const file = form.get("file");
    const text = String(form.get("text") ?? "").slice(0, 40000);
    const ref = String(form.get("ref") ?? "").slice(0, 200);
    const parts: ({ text: string } | { inlineData: { mimeType: string; data: string } })[] = [];
    if (file instanceof File && file.size > 0) {
      if (file.size > MAX_BYTES) throw new UserFacingError("File must be under 20 MB.");
      if (!TYPES.has(file.type)) throw new UserFacingError("Use a photo (JPEG, PNG, WebP, HEIC) or a PDF.");
      parts.push({ inlineData: { mimeType: file.type, data: Buffer.from(await file.arrayBuffer()).toString("base64") } });
    }
    if (text.trim()) parts.push({ text: `Document text:\n${text}` });
    if (!parts.length) throw new UserFacingError("Add a photo, PDF or pasted text first.");
    parts.push({ text: `Reference dates (use only if the document has none): ${ref || "none"}. Today is ${new Date().toISOString().slice(0, 10)}.` });

    try {
      const res = await geminiJson({ system: SYSTEM, parts, responseSchema: SCHEMA });
      await supabase.rpc("log_phi_access", { p_tenant: tenantId, p_table: "surgeries", p_record: null, p_action: "AI_EXTRACT" });
      return NextResponse.json({ draft: res.json }, { headers: { "Cache-Control": "no-store" } });
    } catch (err) {
      const code = err instanceof GeminiError ? err.code : "unknown";
      console.error(`[orthocrm] surgery extract failed code=${code}`);
      throw new UserFacingError(`AI could not read this document — please type the details. (code: ${code})`);
    }
  } catch (err) {
    const e = safeError(err, "surgery-extract");
    return NextResponse.json({ error: e.message }, { status: e.status ?? 400 });
  }
}
