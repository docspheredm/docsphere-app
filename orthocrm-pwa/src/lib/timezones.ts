/** Every IANA time zone, grouped by region, labelled with its current UTC offset. Server-only (stable SSR). */
export type TzOption = { zone: string; label: string };
export type TzGroup = { region: string; zones: TzOption[] };

export const PINNED_TIMEZONES = ["Asia/Kolkata", "Asia/Dubai", "Asia/Muscat", "Asia/Qatar", "Asia/Bahrain", "Asia/Kuwait", "Asia/Riyadh"];
const PINNED_NAMES: Record<string, string> = {
  "Asia/Kolkata": "India", "Asia/Dubai": "UAE", "Asia/Muscat": "Oman", "Asia/Qatar": "Qatar",
  "Asia/Bahrain": "Bahrain", "Asia/Kuwait": "Kuwait", "Asia/Riyadh": "Saudi Arabia",
};
const REGION_LABEL: Record<string, string> = {
  Africa: "Africa", America: "Americas", Antarctica: "Antarctica", Arctic: "Arctic", Asia: "Asia",
  Atlantic: "Atlantic", Australia: "Australia", Europe: "Europe", Indian: "Indian Ocean", Pacific: "Pacific", Other: "UTC & other",
};

/** Renamed zones some runtimes still list under the old name (CLDR keeps legacy ids). */
export const MODERN_NAMES: Record<string, string> = {
  "Asia/Calcutta": "Asia/Kolkata",
  "Asia/Katmandu": "Asia/Kathmandu",
  "Asia/Saigon": "Asia/Ho_Chi_Minh",
  "Asia/Rangoon": "Asia/Yangon",
  "Europe/Kiev": "Europe/Kyiv",
  "America/Godthab": "America/Nuuk",
  "Atlantic/Faeroe": "Atlantic/Faroe",
  "Pacific/Truk": "Pacific/Chuuk",
  "Pacific/Ponape": "Pacific/Pohnpei",
  "Pacific/Enderbury": "Pacific/Kanton",
  "America/Buenos_Aires": "America/Argentina/Buenos_Aires",
  "America/Indianapolis": "America/Indiana/Indianapolis",
  "America/Louisville": "America/Kentucky/Louisville",
};

/** The zone list this runtime knows, with legacy names replaced and duplicates removed. */
export function allTimezones(): string[] {
  const zones = Intl.supportedValuesOf("timeZone").map((z) => MODERN_NAMES[z] ?? z);
  return [...new Set([...zones, "UTC"])];
}

function offset(zone: string, at: Date): { text: string; minutes: number } {
  const part = new Intl.DateTimeFormat("en-US", { timeZone: zone, timeZoneName: "shortOffset" })
    .formatToParts(at).find((p) => p.type === "timeZoneName")?.value ?? "GMT";
  const m = part.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  const minutes = m ? (m[1] === "-" ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] ?? 0)) : 0;
  return { text: part === "GMT" ? "UTC" : part.replace("GMT", "UTC"), minutes };
}

export function timezoneGroups(at = new Date()): TzGroup[] {
  const zones = allTimezones();
  const pinned: TzOption[] = PINNED_TIMEZONES.map((z) => ({ zone: z, label: `${PINNED_NAMES[z]} — ${z} (${offset(z, at).text})` }));
  const byRegion = new Map<string, (TzOption & { minutes: number })[]>();
  for (const z of zones) {
    if (PINNED_TIMEZONES.includes(z)) continue;
    const region = z.includes("/") ? z.split("/")[0] : "Other";
    const o = offset(z, at);
    const city = z.split("/").slice(1).join(" / ").replace(/_/g, " ") || z;
    const list = byRegion.get(region) ?? [];
    list.push({ zone: z, label: `${city} (${o.text})`, minutes: o.minutes });
    byRegion.set(region, list);
  }
  const groups: TzGroup[] = [{ region: "India & Gulf", zones: pinned }];
  for (const region of Object.keys(REGION_LABEL)) {
    const list = byRegion.get(region);
    if (!list) continue;
    list.sort((a, b) => a.minutes - b.minutes || a.label.localeCompare(b.label));
    groups.push({ region: REGION_LABEL[region], zones: list.map(({ zone, label }) => ({ zone, label })) });
  }
  return groups;
}
