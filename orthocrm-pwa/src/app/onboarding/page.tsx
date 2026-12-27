import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isConfigured } from "@/lib/tenant";
import { hasAcceptedAgreement } from "@/lib/agreement-status";
import { OnboardingForm } from "./onboarding-form";

export const metadata = { title: "Set up your practice" };

async function createWorkspace(formData: FormData) {
  "use server";
  const kind = formData.get("kind") === "clinic" ? "clinic" : "individual";
  const doctor = String(formData.get("display_name") ?? "").trim();
  const clinic = String(formData.get("name") ?? "").trim();
  // A solo surgeon's workspace is simply named after them.
  const name = kind === "clinic" ? clinic : doctor;
  if (name.length < 2 || name.length > 120) redirect(`/onboarding?e=name&kind=${kind}`);
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("create_tenant", { p_name: name, p_display_name: doctor || null });
  if (error || !id) redirect(`/onboarding?e=failed&kind=${kind}`);
  await supabase.from("tenants").update({ kind }).eq("id", id);
  redirect("/settings?welcome=1");
}

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ e?: string; kind?: string }> }) {
  if (!isConfigured()) redirect("/login");
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  if (!(await hasAcceptedAgreement(supabase, data.user.id))) redirect("/agreement");
  const { e, kind } = await searchParams;
  return (
    <main className="min-h-dvh grid place-items-center bg-slate-50 p-6">
      <OnboardingForm action={createWorkspace} error={Boolean(e)} initialKind={kind === "clinic" ? "clinic" : "individual"} />
    </main>
  );
}
