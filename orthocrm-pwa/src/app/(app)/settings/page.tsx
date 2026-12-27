import { noun, requireContext } from "@/lib/tenant";
import { timezoneGroups } from "@/lib/timezones";
import { sheetsConfigured } from "@/lib/sheets";
import { DEFAULT_TEMPLATES, FOLLOWUP_LABEL } from "@/lib/templates";
import { BrandingForm, InviteForm, SheetsForm, TemplatesForm, ThresholdsForm } from "./forms";

export const metadata = { title: "Settings" };



export default async function SettingsPage({ searchParams }: { searchParams: Promise<{ welcome?: string }> }) {
  const ctx = await requireContext();
  const { welcome } = await searchParams;
  const isOwner = ctx.role === "owner";
  const { data: members } = await ctx.supabase.from("memberships").select("user_id, role, display_name").eq("tenant_id", ctx.tenant.id);
  const s = ctx.settings;
  const n = noun(ctx.tenant);
  const N = n[0].toUpperCase() + n.slice(1);

  return (
    <div className="space-y-5">
      <h1 className="text-2xl font-semibold">{N} settings</h1>
      {welcome && <p className="card border-teal-200 bg-teal-50 text-sm text-teal-900">Your {n} is ready. Pick your time zone and reminder thresholds below, then start capturing.</p>}
      {!isOwner && <p className="card text-sm text-slate-600">Only the {n} owner can change settings. You&apos;re viewing them read-only.</p>}

      <Section title="Branding (white-label)" desc={`Shown in the app header${n === "clinic" ? " for everyone in this clinic" : ""}.`}>
        <BrandingForm noun={N} disabled={!isOwner} initial={{ name: ctx.tenant.name, theme_color: ctx.tenant.theme_color, logo_url: ctx.tenant.logo_url ?? "", clinic_phone: ctx.tenant.clinic_phone ?? "" }} />
      </Section>

      <Section title="Reminder thresholds" desc="Drives the follow-up queue and the daily morning digest.">
        <ThresholdsForm
          timezones={timezoneGroups()}
          disabled={!isOwner}
          initial={{
            blood_overdue_hours: s.blood_overdue_hours,
            imaging_overdue_days: s.imaging_overdue_days,
            mri_discussion_days: s.mri_discussion_days,
            post_procedure_checkin_days: s.post_procedure_checkin_days.join(", "),
            unbooked_lead_days: s.unbooked_lead_days,
            surgery_pending_days: s.surgery_pending_days ?? 14,
            digest_hour: s.digest_hour,
            timezone: s.timezone,
            digest_webhook_url: s.digest_webhook_url ?? "",
          }}
        />
      </Section>

      <Section title="Google Sheets sync" desc="Optionally append a row to your own Google Sheet each time a capture is saved.">
        {sheetsConfigured() ? (
          <ol className="mb-3 list-decimal space-y-1 pl-5 text-sm text-slate-600">
            <li>Create a Google Sheet (or <a className="underline" href="/api/sheets/template">download the column template</a> and import it).</li>
            <li>Share the sheet with <code className="rounded bg-slate-100 px-1">{process.env.GOOGLE_SA_EMAIL}</code> as <strong>Editor</strong>.</li>
            <li>Paste the sheet link below and save — we&apos;ll test the connection and write the header row.</li>
          </ol>
        ) : (
          <p className="mb-3 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">The server has no Google service account configured yet (GOOGLE_SA_EMAIL / GOOGLE_SA_PRIVATE_KEY).</p>
        )}
        <SheetsForm
          disabled={!isOwner}
          initial={{ sheets_enabled: s.sheets_enabled, sheet_id: s.sheet_id ?? "", sheet_tab: s.sheet_tab, sheets_include_identifiers: s.sheets_include_identifiers }}
        />
      </Section>

      <Section title="Outreach templates" desc="Placeholders: {first_name} {clinic_name} {clinic_phone}. Keep clinical details out of messages.">
        <TemplatesForm
          disabled={!isOwner}
          labels={FOLLOWUP_LABEL}
          defaults={DEFAULT_TEMPLATES}
          initial={s.outreach_templates ?? {}}
        />
      </Section>

      <Section title={n === "clinic" ? "Team" : "Colleagues (optional)"} desc={n === "clinic" ? "Owners manage settings; clinicians can sign off care plans; staff capture and follow up." : "Working solo? Skip this. You can invite an assistant or colleague any time; they see only this practice's patients."}>
        <ul className="mb-3 divide-y divide-slate-100 text-sm">
          {(members ?? []).map((m) => (
            <li key={m.user_id} className="flex justify-between py-2">
              <span>{m.display_name || (m.user_id === ctx.user.id ? ctx.user.email : "Team member")}</span>
              <span className="capitalize text-slate-500">{m.role}</span>
            </li>
          ))}
        </ul>
        {isOwner && <InviteForm />}
      </Section>
    </div>
  );
}

function Section({ title, desc, children }: { title: string; desc: string; children: React.ReactNode }) {
  return (
    <section className="card">
      <h2 className="font-semibold">{title}</h2>
      <p className="mb-4 text-sm text-slate-500">{desc}</p>
      {children}
    </section>
  );
}
