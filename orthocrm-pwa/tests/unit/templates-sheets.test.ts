import { describe, expect, it } from "vitest";
import { DEFAULT_TEMPLATES, firstName, renderTemplate, whatsappNumber } from "@/lib/templates";
import { buildSheetRow, cell, SHEET_HEADERS } from "@/lib/sheets-format";
import { normalizeExtraction } from "@/lib/vision/schema";

describe("outreach templates (PHI-minimal)", () => {
  it("default templates contain no clinical terms", () => {
    const clinical = /\b(mri|x-ray|xray|blood|prp|surgery|tear|diagnos|result is|platelet|arthritis)\b/i;
    for (const t of Object.values(DEFAULT_TEMPLATES)) expect(t).not.toMatch(clinical);
  });
  it("renders first name only and strips honorifics", () => {
    expect(firstName("Mrs. Lakshmi Narayanan")).toBe("Lakshmi");
    const msg = renderTemplate(DEFAULT_TEMPLATES.mri_discussion, { fullName: "Dr Arjun Mehta", clinicName: "Spine & Joint", clinicPhone: "0441234" });
    expect(msg).toContain("Hello Arjun,");
    expect(msg).not.toContain("Mehta");
  });
  it("normalises WhatsApp numbers", () => {
    expect(whatsappNumber("098765 43210")).toBe("919876543210");
    expect(whatsappNumber("+971 50 123 4567")).toBe("971501234567");
    expect(whatsappNumber("123")).toBeNull();
  });
});

describe("sheets row", () => {
  const e = normalizeExtraction({
    doc_type: "blood_report",
    patient: { full_name: "=HYPERLINK(\"evil\")", phone: "9876543210", clinic_patient_id: "UH123" },
    blood_results: [
      { test: "Hb", value: "9.1", unit: "g/dL", flag: "low" },
      { test: "WBC", value: "7", flag: "normal" },
    ],
  });
  it("omits identifiers unless the clinic opted in", () => {
    const row = buildSheetRow(e, { captureId: "abcdef12-0000", capturedAt: new Date("2026-01-01"), includeIdentifiers: false });
    expect(row).toHaveLength(SHEET_HEADERS.length);
    expect(row[3]).toBe("");
    expect(row[4]).toBe("");
    expect(row[5]).toBe("");
    expect(row[15]).toBe("Hb 9.1 g/dL [low]");
  });
  it("neutralises formula injection", () => {
    const row = buildSheetRow(e, { captureId: "abcdef12", capturedAt: new Date(), includeIdentifiers: true });
    expect(row[4].startsWith("'=")).toBe(true);
    expect(cell("-1")).toBe("'-1");
  });
});
