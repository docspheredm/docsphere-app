import { describe, expect, it } from "vitest";
import { suggestCarePlan, DISCLAIMER } from "@/lib/care-planner/rules";

const top = (s: ReturnType<typeof suggestCarePlan>) => s.options[0].pathway;

describe("care planner rules", () => {
  it("always returns all three pathways plus the disclaimer", () => {
    const s = suggestCarePlan([], null, {});
    expect(s.options.map((o) => o.pathway).sort()).toEqual(["conservative", "prp_biologics", "surgical_eval"]);
    expect(s.disclaimer).toBe(DISCLAIMER);
  });

  it("full-thickness retracted cuff tear + failed rehab → surgical evaluation first", () => {
    const s = suggestCarePlan(
      [{ structure: "Supraspinatus", finding: "Full-thickness tear with 2 cm retraction", severity: "severe" }],
      null,
      { prior_rehab_weeks: 12 },
    );
    expect(top(s)).toBe("surgical_eval");
    expect(s.options[0].fit).toBe("strong");
  });

  it("partial-thickness tendinopathy after 8 weeks rehab → PRP/biologics first", () => {
    const s = suggestCarePlan(
      [{ structure: "Supraspinatus", finding: "Partial-thickness articular-side tear with tendinopathy" }],
      null,
      { prior_rehab_weeks: 8, symptom_duration_weeks: 16 },
    );
    expect(top(s)).toBe("prp_biologics");
  });

  it("mild sprain, 2 weeks, no rehab yet → conservative first", () => {
    const s = suggestCarePlan(
      [{ structure: "MCL", finding: "Grade I sprain with mild oedema. No tear." }],
      "Low-grade MCL sprain.",
      { symptom_duration_weeks: 2 },
    );
    expect(top(s)).toBe("conservative");
  });

  it("negated findings do not trigger signals", () => {
    const s = suggestCarePlan([{ structure: "Bone", finding: "No fracture. No evidence of full-thickness tear." }], null, {});
    expect(s.matched_terms.find((m) => m.signal === "surgical_eval")).toBeUndefined();
  });

  it("KL grade 2 knee OA is a biologics pattern; KL 4 is surgical", () => {
    expect(suggestCarePlan([], "Kellgren-Lawrence grade 2 osteoarthritis", { prior_rehab_weeks: 6 }).options[0].pathway).toBe("prp_biologics");
    expect(suggestCarePlan([], "KL 4 osteoarthritis, bone-on-bone medial compartment", {}).options[0].pathway).toBe("surgical_eval");
  });

  it("red flags are surfaced and push toward urgent evaluation", () => {
    const s = suggestCarePlan([], "Disc bulge L4-5", { red_flags: { bladder_bowel_change: true } });
    expect(s.red_flags).toContain("Bladder/bowel change (possible cauda equina)");
    expect(s.options.find((o) => o.pathway === "surgical_eval")!.rationale.join(" ")).toMatch(/Red flags/);
  });

  it("low platelets lowers PRP fit and adds a consideration", () => {
    const s = suggestCarePlan([{ structure: "Patellar tendon", finding: "tendinopathy" }], null, { platelet_count: 90, prior_rehab_weeks: 8 });
    const prp = s.options.find((o) => o.pathway === "prp_biologics")!;
    expect(prp.considerations.join(" ")).toMatch(/Platelet count 90/);
  });

  it("rejects nonsense context values instead of silently using them", () => {
    expect(() => suggestCarePlan([], null, { pain_score: 50 })).toThrow();
  });
});
