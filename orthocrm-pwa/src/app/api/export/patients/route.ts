import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { TENANT_COOKIE } from "@/lib/tenant";
import { cell } from "@/lib/sheets-format";
import { SHEET_COLUMNS, SHEET_SELECT } from "@/lib/records";

/**
 * POST → CSV of the clinic's Records sheet (RLS-scoped). POST, not GET, so the
 * export can't be triggered by a link/prefetch; every export is audit-logged.
 */
export async function POST() {
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  const { data: m } = await supabase.from("memberships").select("tenant_id").eq("user_id", auth.user.id);
  const preferred = (await cookies()).get(TENANT_COOKIE)?.value;
  const tenantId = m?.find((x) => x.tenant_id === preferred)?.tenant_id ?? m?.[0]?.tenant_id;
  if (!tenantId) return NextResponse.json({ error: "forbidden" }, { status: 403 });

  const { data, error } = await supabase
    .from("patient_sheet").select(SHEET_SELECT).eq("tenant_id", tenantId).order("created_at", { ascending: false }).limit(10000);
  if (error) return NextResponse.json({ error: "Export failed. Please try again." }, { status: 500 });
  await supabase.rpc("log_phi_access", { p_tenant: tenantId, p_table: "patients", p_record: null, p_action: "EXPORT" });

  const header = SHEET_COLUMNS.map((c) => c.replace(/_/g, " ")).join(",");
  const lines = (data as unknown as Record<string, unknown>[]).map((r) =>
    SHEET_COLUMNS.map((c) => `"${cell(r[c]).replace(/"/g, '""')}"`).join(","),
  );
  const csv = "\uFEFF" + [header, ...lines].join("\r\n"); // BOM so Excel reads UTF-8 names
  return new NextResponse(csv, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": `attachment; filename="patients-${new Date().toISOString().slice(0, 10)}.csv"`,
      "cache-control": "no-store",
    },
  });
}
