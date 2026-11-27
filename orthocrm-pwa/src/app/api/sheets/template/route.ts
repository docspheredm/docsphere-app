import { NextResponse } from "next/server";
import { templateCsv } from "@/lib/sheets-format";

/** Column template for a doctor's Google Sheet (no PHI). */
export function GET() {
  return new NextResponse(templateCsv(), {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": 'attachment; filename="orthocrm-sheet-template.csv"' },
  });
}
