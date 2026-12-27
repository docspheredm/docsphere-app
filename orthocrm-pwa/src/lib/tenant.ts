import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import type { Role, Tenant, TenantSettings } from "@/lib/types";
import { hasAcceptedAgreement } from "@/lib/agreement-status";

export const TENANT_COOKIE = "ocrm_tenant"; // opaque tenant UUID only — never PHI

export function isConfigured() {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

/**
 * Data Access Layer entry point. Resolves the signed-in user and their active
 * tenant membership. RLS still enforces isolation in the DB; this only picks
 * which of the user's tenants is active.
 */
export const requireContext = cache(async () => {
  if (!isConfigured()) redirect("/login");
  const supabase = await createClient();
  const { data: auth } = await supabase.auth.getUser();
  if (!auth.user) redirect("/login");
  if (!(await hasAcceptedAgreement(supabase, auth.user.id))) redirect("/agreement");

  const { data: memberships } = await supabase
    .from("memberships")
    .select("tenant_id, role, display_name, tenants(id, name, theme_color, logo_url, clinic_phone, kind)")
    .eq("user_id", auth.user.id);

  if (!memberships || memberships.length === 0) redirect("/onboarding");

  const preferred = (await cookies()).get(TENANT_COOKIE)?.value;
  const m = memberships.find((x) => x.tenant_id === preferred) ?? memberships[0];
  const tenant = (Array.isArray(m.tenants) ? m.tenants[0] : m.tenants) as unknown as Tenant;

  const { data: settings } = await supabase
    .from("tenant_settings")
    .select("*")
    .eq("tenant_id", m.tenant_id)
    .single();

  return {
    supabase,
    user: { id: auth.user.id, email: auth.user.email ?? "" },
    role: m.role as Role,
    displayName: (m.display_name as string | null) ?? null,
    tenant,
    settings: settings as TenantSettings,
    tenants: memberships.map((x) => {
      const t = (Array.isArray(x.tenants) ? x.tenants[0] : x.tenants) as unknown as Tenant;
      return { id: x.tenant_id as string, name: t?.name ?? "Clinic" };
    }),
  };
});

export type AppContext = Awaited<ReturnType<typeof requireContext>>;

/** Wording: a solo surgeon has a "practice", a team has a "clinic". */
export function noun(t: { kind?: string }) {
  return t.kind === "individual" ? "practice" : "clinic";
}

export function canSignOff(role: Role) {
  return role === "owner" || role === "clinician";
}
