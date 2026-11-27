import { describe, expect, it } from "vitest";
import { normalizeExtraction } from "@/lib/vision/schema";

describe("vision extraction normalisation", () => {
  it("survives a malformed model response without throwing", () => {
    const e = normalizeExtraction({ doc_type: "weird", confidence: "high", patient: { age_years: "forty" }, blood_results: "x" });
    expect(e.doc_type).toBe("other");
    expect(e.confidence).toBe(0);
    expect(e.patient.age_years).toBeNull();
    expect(e.blood_results).toEqual([]);
  });

  it("normalises phone and infers modality from doc type", () => {
    const e = normalizeExtraction({
      doc_type: "mri_report",
      confidence: 0.9,
      patient: { full_name: "Ravi K", phone: "+91 98765-43210" },
      report: { body_region: "knee" },
      imaging_findings: [{ structure: "ACL", finding: "complete tear", severity: "severe" }],
    });
    expect(e.patient.phone).toBe("+919876543210");
    expect(e.report.modality).toBe("mri");
    expect(e.imaging_findings).toHaveLength(1);
  });

  it("drops invalid dates rather than storing them", () => {
    const e = normalizeExtraction({ doc_type: "blood_report", report: { report_date: "12/03/2026" } });
    expect(e.report.report_date).toBeNull();
  });
});
