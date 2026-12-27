import { describe, expect, it } from "vitest";
import { allTimezones, timezoneGroups } from "@/lib/timezones";

describe("time zone list", () => {
  const groups = timezoneGroups(new Date("2026-01-15T00:00:00Z"));
  const all = groups.flatMap((g) => g.zones);
  it("covers every IANA zone exactly once (international product)", () => {
    const expected = new Set(allTimezones());
    expect(expected.has("Asia/Calcutta")).toBe(false); // shown under its current name
    expect(expected.has("Asia/Kolkata")).toBe(true);
    expect(new Set(all.map((z) => z.zone))).toEqual(expected);
    expect(all.length).toBe(expected.size);
  });
  it("pins India and the Gulf first, with UTC offsets", () => {
    expect(groups[0].region).toBe("India & Gulf");
    expect(groups[0].zones[0].label).toBe("India — Asia/Kolkata (UTC+5:30)");
    expect(groups[0].zones[1].label).toBe("UAE — Asia/Dubai (UTC+4)");
  });
  it("groups the rest by region", () => {
    const regions = groups.map((g) => g.region);
    for (const r of ["Africa", "Americas", "Asia", "Europe", "Pacific"]) expect(regions).toContain(r);
    expect(groups.find((g) => g.region === "Americas")!.zones.some((z) => z.label.startsWith("New York (UTC-5)"))).toBe(true);
  });
});
