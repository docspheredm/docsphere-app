import Link from "next/link";
import { requireContext } from "@/lib/tenant";
import { DEFAULT_TEMPLATES, FOLLOWUP_LABEL, renderTemplate } from "@/lib/templates";
import type { FollowupKind, FollowupRow } from "@/lib/types";
import { FollowupCard } from "./followup-card";
import { RefreshButton } from "./refresh-button";

export const metadata = { title: "Follow-ups" };

const KINDS: FollowupKind[] = ["blood_overdue", "imaging_overdue", "mri_discussion", "post_procedure_checkin", "unbooked_lead"];
const TAB_LABEL: Record<string, string> = {
  all: "All",
  blood_overdue: "Blood",
  imaging_overdue: "X-ray / imaging",
  mri_discussion: "MRI discussion",
  post_procedure_checkin: "Post-PRP / procedure",
  unbooked_lead: "Unbooked leads",
};

export default async function FollowupsPage({ searchParams }: { searchParams: Promise<{ kind?: string; status?: string }> }) {
  const ctx = await requireContext();
  const sp = await searchParams;
  const kind = KINDS.includes(sp.kind as FollowupKind) ? (sp.kind as FollowupKind) : "all";
  const status = sp.status === "snoozed" || sp.status === "closed" ? sp.status : "open";

  await ctx.supabase.rpc("generate_followups", { p_tenant: ctx.tenant.id });

  let q = ctx.supabase.from("followup_queue").select("*").eq("tenant_id", ctx.tenant.id).order("due_at", { ascending: true }).limit(300);
  q = status === "closed" ? q.in("status", ["done", "dismissed", "resolved"]) : q.eq("status", status);
  if (kind !== "all") q = q.eq("kind", kind);
  const { data } = await q;
  const rows = (data ?? []) as FollowupRow[];

  const { data: counts } = await ctx.supabase.from("followups").select("kind").eq("tenant_id", ctx.tenant.id).eq("status", "open");
  const countBy = (k: string) => (counts ?? []).filter((c) => k === "all" || c.kind === k).length;

  const templates = { ...DEFAULT_TEMPLATES, ...(ctx.settings.outreach_templates ?? {}) };
  const href = (k: string, s = status) => `/followups?${new URLSearchParams({ ...(k !== "all" ? { kind: k } : {}), ...(s !== "open" ? { status: s } : {}) })}`;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="text-2xl font-semibold">Follow-up queue</h1>
          <p className="text-sm text-slate-500">
            Blood &gt;{ctx.settings.blood_overdue_hours}h · Imaging &gt;{ctx.settings.imaging_overdue_days}d · Leads &gt;{ctx.settings.unbooked_lead_days}d · Check-ins day {ctx.settings.post_procedure_checkin_days.join("/")}
          </p>
        </div>
        <RefreshButton />
      </div>

      <div className="-mx-4 overflow-x-auto px-4">
        <div className="flex gap-2">
          {["all", ...KINDS].map((k) => (
            <Link key={k} href={href(k)} className={`chip whitespace-nowrap border px-3 py-1.5 text-sm ${kind === k ? "border-brand bg-brand text-white" : "border-slate-300 bg-white text-slate-700"}`}>
              {TAB_LABEL[k]} <span className="ml-1 opacity-70">{countBy(k)}</span>
            </Link>
          ))}
        </div>
      </div>
      <div className="flex gap-3 text-sm">
        {(["open", "snoozed", "closed"] as const).map((s) => (
          <Link key={s} href={href(kind, s)} className={status === s ? "font-semibold text-brand underline" : "text-slate-500"}>
            {s[0].toUpperCase() + s.slice(1)}
          </Link>
        ))}
      </div>

      {rows.length === 0 ? (
        <div className="card text-center text-slate-500">Nothing here. 🎉</div>
      ) : (
        <ul className="grid gap-3 lg:grid-cols-2">
          {rows.map((r) => (
            <FollowupCard
              key={r.id}
              row={r}
              label={FOLLOWUP_LABEL[r.kind]}
              message={renderTemplate(templates[r.kind], { fullName: r.full_name, clinicName: ctx.tenant.name, clinicPhone: ctx.tenant.clinic_phone })}
            />
          ))}
        </ul>
      )}
    </div>
  );
}
