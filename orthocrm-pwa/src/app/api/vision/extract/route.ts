import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { cookies } from "next/headers";
import { TENANT_COOKIE } from "@/lib/tenant";
import { geminiConfigured, geminiJson, GeminiError } from "@/lib/gemini";
import { EXTRACTION_SYSTEM_PROMPT, GEMINI_EXTRACTION_SCHEMA, normalizeExtraction } from "@/lib/vision/schema";
import { safeError, UserFacingError } from "@/lib/errors";

export const runtime = "nodejs";
export const maxDuration = 60;

const MAX_BYTES = 20 * 1024 * 1024; // Gemini inline limit is ~20 MB per request
const MIME_EXT: Record<string, string> = {
  "image/jpeg": "jpg",
  "image/png": "png",
  "image/webp": "webp",
  "image/heic": "heic",
  "image/heif": "heif",
  "application/pdf": "pdf",
};

/**
 * POST multipart/form-data { file }
 * 1. Stores the photo in the tenant's private bucket folder.
 * 2. Gemini classifies + extracts structured JSON (single call).
 * 3. Returns the draft for clinician review. NOTHING clinical is saved until
 *    the clinician confirms (saveCapture server action).
 */
export async function POST(request: NextRequest) {
  try {
    const supabase = await createClient();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) throw new UserFacingError("Please sign in again.", 401);

    const { data: memberships } = await supabase.from("memberships").select("tenant_id").eq("user_id", auth.user.id);
    const preferred = (await cookies()).get(TENANT_COOKIE)?.value;
    const tenantId = memberships?.find((m) => m.tenant_id === preferred)?.tenant_id ?? memberships?.[0]?.tenant_id;
    if (!tenantId) throw new UserFacingError("No clinic workspace found.", 403);

    const form = await request.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new UserFacingError("No file received.");
    if (file.size === 0 || file.size > MAX_BYTES) throw new UserFacingError("File must be under 20 MB.");
    const ext = MIME_EXT[file.type];
    if (!ext) throw new UserFacingError("Use a photo (JPEG, PNG, WebP, HEIC) or a PDF.");

    const captureId = crypto.randomUUID();
    const path = `${tenantId}/${captureId}.${ext}`;
    const bytes = Buffer.from(await file.arrayBuffer());

    const up = await supabase.storage.from("captures").upload(path, bytes, { contentType: file.type, upsert: false });
    if (up.error) throw Object.assign(new Error("upload"), { code: "storage_upload" });

    const ins = await supabase.from("captures").insert({ id: captureId, tenant_id: tenantId, storage_path: path });
    if (ins.error) throw ins.error;

    if (!geminiConfigured()) {
      const empty = normalizeExtraction({ warnings: ["AI extraction is not configured — please fill in the details manually."] });
      return NextResponse.json({ captureId, extraction: empty, ai: false }, { headers: { "Cache-Control": "no-store" } });
    }

    let extraction;
    let model = "";
    try {
      const res = await geminiJson({
        system: EXTRACTION_SYSTEM_PROMPT,
        parts: [{ inlineData: { mimeType: file.type, data: bytes.toString("base64") } }, { text: ext === "pdf" ? "Extract this PDF document (all pages)." : "Extract this document." }],
        responseSchema: GEMINI_EXTRACTION_SCHEMA,
      });
      extraction = normalizeExtraction(res.json);
      model = res.model;
    } catch (err) {
      const code = err instanceof GeminiError ? err.code : "unknown";
      console.error(`[orthocrm] vision extract failed code=${code}`);
      // The code (e.g. http_403, http_404, blocked) carries no patient data and helps support.
      extraction = normalizeExtraction({ warnings: [`AI could not read this photo — please fill in the details manually or retake it. (code: ${code})`] });
    }

    await supabase.from("captures").update({ extracted: extraction, doc_type: extraction.doc_type, model }).eq("id", captureId);
    await supabase.rpc("log_phi_access", { p_tenant: tenantId, p_table: "captures", p_record: captureId, p_action: "AI_EXTRACT" });

    return NextResponse.json({ captureId, extraction, ai: Boolean(model) }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const e = safeError(err, "vision.extract");
    return NextResponse.json({ error: e.message, ref: e.ref }, { status: e.status });
  }
}
