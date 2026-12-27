"use client";
import { useState, useTransition } from "react";
import type { FollowupKind } from "@/lib/types";
import { inviteMember, updateBranding, updateSheets, updateTemplates, updateThresholds, type ActionResult } from "../actions";

function useSubmit() {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const run = (fn: () => Promise<ActionResult<unknown>>, okText = "Saved.") =>
    start(async () => {
      const r = await fn();
      setMsg(r.ok ? { ok: true, text: okText } : { ok: false, text: r.error });
    });
  const Status = () => (msg ? <span className={`text-sm ${msg.ok ? "text-teal-700" : "text-red-600"}`}>{msg.text}</span> : null);
  return { pending, run, Status };
}

export function BrandingForm({ initial, disabled }: { initial: { name: string; theme_color: string; logo_url: string; clinic_phone: string }; disabled: boolean }) {
  const [v, setV] = useState(initial);
  const { pending, run, Status } = useSubmit();
  return (
    <fieldset disabled={disabled} className="grid gap-3 sm:grid-cols-2">
      <div><label className="label">Clinic name</label><input className="input" value={v.name} onChange={(e) => setV({ ...v, name: e.target.value })} /></div>
      <div><label className="label">Clinic phone (used in messages)</label><input className="input" value={v.clinic_phone} onChange={(e) => setV({ ...v, clinic_phone: e.target.value })} /></div>
      <div>
        <label className="label">Theme colour</label>
        <div className="flex gap-2">
          <input type="color" className="h-10 w-14 rounded border border-slate-300" value={v.theme_color} onChange={(e) => setV({ ...v, theme_color: e.target.value })} />
          <input className="input" value={v.theme_color} onChange={(e) => setV({ ...v, theme_color: e.target.value })} />
        </div>
      </div>
      <div><label className="label">Logo URL (https)</label><input className="input" placeholder="https://…/logo.png" value={v.logo_url} onChange={(e) => setV({ ...v, logo_url: e.target.value })} /></div>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button className="btn-primary" disabled={pending} onClick={() => run(() => updateBranding(v))}>Save branding</button>
        <Status />
      </div>
    </fieldset>
  );
}

const TIMEZONES = [
  ["Asia/Kolkata", "India (Asia/Kolkata)"],
  ["Asia/Dubai", "UAE (Asia/Dubai)"],
  ["Asia/Muscat", "Oman (Asia/Muscat)"],
  ["Asia/Qatar", "Qatar (Asia/Qatar)"],
  ["Asia/Bahrain", "Bahrain (Asia/Bahrain)"],
  ["Asia/Kuwait", "Kuwait (Asia/Kuwait)"],
  ["Asia/Riyadh", "Saudi Arabia (Asia/Riyadh)"],
  ["Asia/Karachi", "Pakistan (Asia/Karachi)"],
  ["Asia/Dhaka", "Bangladesh (Asia/Dhaka)"],
  ["Asia/Colombo", "Sri Lanka (Asia/Colombo)"],
  ["Asia/Kathmandu", "Nepal (Asia/Kathmandu)"],
  ["Asia/Singapore", "Singapore (Asia/Singapore)"],
  ["Europe/London", "UK (Europe/London)"],
  ["UTC", "UTC"],
] as const;

type Thr = { blood_overdue_hours: number; imaging_overdue_days: number; mri_discussion_days: number; post_procedure_checkin_days: string; unbooked_lead_days: number; digest_hour: number; timezone: string; digest_webhook_url: string };

export function ThresholdsForm({ initial, disabled }: { initial: Thr; disabled: boolean }) {
  const [v, setV] = useState(initial);
  const { pending, run, Status } = useSubmit();
  const num = (k: keyof Thr, label: string, suffix: string) => (
    <div>
      <label className="label">{label}</label>
      <div className="flex items-center gap-2"><input type="number" className="input" value={v[k] as number} onChange={(e) => setV({ ...v, [k]: Number(e.target.value) })} /><span className="text-sm text-slate-500">{suffix}</span></div>
    </div>
  );
  return (
    <fieldset disabled={disabled} className="grid gap-3 sm:grid-cols-3">
      {num("blood_overdue_hours", "Blood report overdue after", "hours")}
      {num("imaging_overdue_days", "X-ray / MRI report overdue after", "days")}
      {num("mri_discussion_days", "MRI discussion due after receipt", "days")}
      <div><label className="label">Post-procedure check-ins (days)</label><input className="input" value={v.post_procedure_checkin_days} onChange={(e) => setV({ ...v, post_procedure_checkin_days: e.target.value })} placeholder="3, 14, 42" /></div>
      {num("unbooked_lead_days", "Unbooked procedure lead after", "days")}
      {num("digest_hour", "Morning digest hour (0–23)", "h")}
      <div>
        <label className="label">Time zone</label>
        <select className="input" value={v.timezone} onChange={(e) => setV({ ...v, timezone: e.target.value })}>
          {(TIMEZONES.some(([z]) => z === v.timezone) ? TIMEZONES : [[v.timezone, v.timezone] as const, ...TIMEZONES]).map(([z, l]) => (
            <option key={z} value={z}>{l}</option>
          ))}
        </select>
      </div>
      <div className="sm:col-span-2"><label className="label">Digest webhook (optional, counts only)</label><input className="input" value={v.digest_webhook_url} onChange={(e) => setV({ ...v, digest_webhook_url: e.target.value })} placeholder="https://hooks…" /></div>
      <div className="flex items-center gap-3 sm:col-span-3">
        <button
          className="btn-primary"
          disabled={pending}
          onClick={() =>
            run(() =>
              updateThresholds({
                ...v,
                post_procedure_checkin_days: v.post_procedure_checkin_days.split(/[,\s]+/).filter(Boolean).map(Number),
              }),
            )
          }
        >
          Save thresholds
        </button>
        <Status />
      </div>
    </fieldset>
  );
}

export function SheetsForm({ initial, disabled }: { initial: { sheets_enabled: boolean; sheet_id: string; sheet_tab: string; sheets_include_identifiers: boolean }; disabled: boolean }) {
  const [v, setV] = useState(initial);
  const { pending, run, Status } = useSubmit();
  return (
    <fieldset disabled={disabled} className="grid gap-3 sm:grid-cols-2">
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><input type="checkbox" checked={v.sheets_enabled} onChange={(e) => setV({ ...v, sheets_enabled: e.target.checked })} /> Enable Google Sheets sync</label>
      <div><label className="label">Sheet link or ID</label><input className="input" value={v.sheet_id} onChange={(e) => setV({ ...v, sheet_id: e.target.value })} placeholder="https://docs.google.com/spreadsheets/d/…" /></div>
      <div><label className="label">Tab name</label><input className="input" value={v.sheet_tab} onChange={(e) => setV({ ...v, sheet_tab: e.target.value })} /></div>
      <label className="flex items-start gap-2 text-sm sm:col-span-2">
        <input type="checkbox" className="mt-1" checked={v.sheets_include_identifiers} onChange={(e) => setV({ ...v, sheets_include_identifiers: e.target.checked })} />
        <span>Include patient name, phone and UHID in the sheet. <span className="text-slate-500">Off by default: rows then carry only an opaque capture reference. Turn on only if your sheet&apos;s sharing is restricted to clinic staff.</span></span>
      </label>
      <div className="flex items-center gap-3 sm:col-span-2">
        <button className="btn-primary" disabled={pending} onClick={() => run(() => updateSheets(v), v.sheets_enabled ? "Connected and saved." : "Saved.")}>Save &amp; test</button>
        <Status />
      </div>
    </fieldset>
  );
}

export function TemplatesForm({
  initial,
  defaults,
  labels,
  disabled,
}: {
  initial: Partial<Record<FollowupKind, string>>;
  defaults: Record<FollowupKind, string>;
  labels: Record<FollowupKind, string>;
  disabled: boolean;
}) {
  const [v, setV] = useState<Partial<Record<FollowupKind, string>>>(initial);
  const { pending, run, Status } = useSubmit();
  return (
    <fieldset disabled={disabled} className="space-y-3">
      {(Object.keys(defaults) as FollowupKind[]).filter((k) => k !== "manual").map((k) => (
        <div key={k}>
          <label className="label">{labels[k]}</label>
          <textarea className="input min-h-16 text-sm" placeholder={defaults[k]} value={v[k] ?? ""} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
        </div>
      ))}
      <p className="text-xs text-slate-500">Leave blank to use the default (shown as placeholder).</p>
      <div className="flex items-center gap-3">
        <button className="btn-primary" disabled={pending} onClick={() => run(() => updateTemplates(v as Record<FollowupKind, string>))}>Save templates</button>
        <Status />
      </div>
    </fieldset>
  );
}

export function InviteForm() {
  const [v, setV] = useState({ email: "", role: "clinician" as "clinician" | "staff" | "owner", display_name: "" });
  const { pending, run, Status } = useSubmit();
  return (
    <div className="grid gap-2 sm:grid-cols-[1fr_1fr_140px_auto]">
      <input className="input" type="email" placeholder="colleague@clinic.com" value={v.email} onChange={(e) => setV({ ...v, email: e.target.value })} />
      <input className="input" placeholder="Name" value={v.display_name} onChange={(e) => setV({ ...v, display_name: e.target.value })} />
      <select className="input" value={v.role} onChange={(e) => setV({ ...v, role: e.target.value as typeof v.role })}>
        <option value="clinician">Clinician</option><option value="staff">Staff</option><option value="owner">Owner</option>
      </select>
      <button className="btn-primary" disabled={pending || !v.email} onClick={() => run(() => inviteMember(v), "Invitation sent.")}>Invite</button>
      <div className="sm:col-span-4"><Status /></div>
    </div>
  );
}
