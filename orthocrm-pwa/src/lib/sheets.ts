import "server-only";
import { createSign } from "node:crypto";
import type { Extraction } from "@/lib/vision/schema";
export { SHEET_HEADERS, buildSheetRow, templateCsv } from "@/lib/sheets-format";

/**
 * Google Sheets sync via a service account (no per-doctor OAuth app needed):
 * the doctor shares their sheet with GOOGLE_SA_EMAIL as Editor and pastes the
 * Sheet ID in Settings. Sync is opt-in per tenant and every append is audited.
 */
export function sheetsConfigured() {
  return Boolean(process.env.GOOGLE_SA_EMAIL && process.env.GOOGLE_SA_PRIVATE_KEY);
}

export class SheetsError extends Error {
  constructor(public readonly code: string) {
    super(`sheets_${code}`);
  }
}

let cached: { token: string; exp: number } | null = null;

function b64url(input: Buffer | string) {
  return Buffer.from(input).toString("base64url");
}

async function accessToken(): Promise<string> {
  if (cached && cached.exp > Date.now() + 60_000) return cached.token;
  const email = process.env.GOOGLE_SA_EMAIL;
  const key = process.env.GOOGLE_SA_PRIVATE_KEY?.replace(/\\n/g, "\n");
  if (!email || !key) throw new SheetsError("not_configured");
  const now = Math.floor(Date.now() / 1000);
  const header = b64url(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claims = b64url(
    JSON.stringify({
      iss: email,
      scope: "https://www.googleapis.com/auth/spreadsheets",
      aud: "https://oauth2.googleapis.com/token",
      iat: now,
      exp: now + 3600,
    }),
  );
  const signer = createSign("RSA-SHA256");
  signer.update(`${header}.${claims}`);
  const jwt = `${header}.${claims}.${b64url(signer.sign(key))}`;
  const res = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer", assertion: jwt }),
    cache: "no-store",
  });
  if (!res.ok) throw new SheetsError(`auth_${res.status}`);
  const data = (await res.json()) as { access_token: string; expires_in: number };
  cached = { token: data.access_token, exp: Date.now() + data.expires_in * 1000 };
  return data.access_token;
}

export async function appendRow(sheetId: string, tab: string, row: (string | number)[]) {
  const token = await accessToken();
  const range = encodeURIComponent(`'${tab.replace(/'/g, "''")}'!A1`);
  const url = `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/${range}:append?valueInputOption=RAW&insertDataOption=INSERT_ROWS`;
  const res = await fetch(url, {
    method: "POST",
    headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ values: [row] }),
    cache: "no-store",
  });
  if (!res.ok) throw new SheetsError(`append_${res.status}`);
}

/** Writes the header row if the sheet tab is empty — used by "Test connection". */
export async function ensureHeader(sheetId: string, tab: string, headers: readonly string[]) {
  const token = await accessToken();
  const range = encodeURIComponent(`'${tab.replace(/'/g, "''")}'!A1:A1`);
  const res = await fetch(`https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(sheetId)}/values/${range}`, {
    headers: { authorization: `Bearer ${token}` },
    cache: "no-store",
  });
  if (!res.ok) throw new SheetsError(`read_${res.status}`);
  const data = (await res.json()) as { values?: string[][] };
  if (!data.values?.length) await appendRow(sheetId, tab, [...headers]);
}

export type { Extraction };
