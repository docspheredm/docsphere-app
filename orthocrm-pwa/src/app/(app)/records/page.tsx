import { requireContext } from "@/lib/tenant";
import { SHEET_SELECT, type SheetRow } from "@/lib/records";
import { RecordsSheet } from "./records-sheet";

export const metadata = { title: "Records" };

export default async function RecordsPage() {
  const ctx = await requireContext();
  const { data } = await ctx.supabase
    .from("patient_sheet")
    .select(SHEET_SELECT)
    .eq("tenant_id", ctx.tenant.id)
    .order("created_at", { ascending: false })
    .limit(2000);
  const rows = (data ?? []) as unknown as SheetRow[];
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Records</h1>
        <p className="text-sm text-slate-500">Every patient in one sheet. Click a cell to edit; changes save instantly and are audit-logged.</p>
      </div>
      <RecordsSheet rows={rows} />
    </div>
  );
}
