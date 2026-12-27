import { describe, expect, it } from "vitest";
import { z } from "zod";
import { safeError, UserFacingError } from "@/lib/errors";

describe("safeError", () => {
  it("names invalid fields without echoing their values", () => {
    const r = z.object({ timezone: z.string().refine(() => false), digest_hour: z.number().max(23) }).safeParse({ timezone: "UAE", digest_hour: 99 });
    const e = safeError(r.error, "test");
    expect(e.status).toBe(400);
    expect(e.message).toBe("Please check: timezone, digest hour.");
    expect(e.message).not.toContain("UAE");
  });
  it("passes user-facing messages through", () => {
    expect(safeError(new UserFacingError("Choose a patient."), "t").message).toBe("Choose a patient.");
  });
  it("keeps unexpected errors generic", () => {
    expect(safeError(new Error("duplicate key Ramesh"), "t").message).toBe("Something went wrong. Please try again.");
  });
});

describe("blank age", () => {
  it("is stored as blank, not 0", () => {
    const age = z.preprocess((v) => (v === "" || v === null ? undefined : v), z.coerce.number().int().min(0).max(130).optional());
    expect(age.parse("")).toBeUndefined();
    expect(age.parse("45")).toBe(45);
    expect(() => age.parse("999")).toThrow();
  });
});
