import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { isConfigured } from "@/lib/tenant";

export const metadata = { title: "Set up your clinic" };

async function createClinic(formData: FormData) {
  "use server";
  const name = String(formData.get("name") ?? "").trim();
  const displayName = String(formData.get("display_name") ?? "").trim() || null;
  if (name.length < 2 || name.length > 120) redirect("/onboarding?e=name");
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_tenant", { p_name: name, p_display_name: displayName });
  if (error) redirect("/onboarding?e=failed");
  redirect("/settings?welcome=1");
}

export default async function OnboardingPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  if (!isConfigured()) redirect("/login");
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  const { e } = await searchParams;

  return (
    <main className="min-h-dvh grid place-items-center bg-slate-50 p-6">
      <form action={createClinic} className="card w-full max-w-md space-y-4">
        <h1 className="text-xl font-semibold">Set up your clinic</h1>
        <p className="text-sm text-slate-500">
          Each clinic is a separate, isolated workspace. You can invite colleagues and set branding after this step.
        </p>
        <div>
          <label className="label" htmlFor="name">Clinic name</label>
          <input id="name" name="name" required minLength={2} maxLength={120} className="input" placeholder="e.g. Joint & Spine Regenerative Clinic" />
        </div>
        <div>
          <label className="label" htmlFor="display_name">Your name (shown to colleagues)</label>
          <input id="display_name" name="display_name" maxLength={120} className="input" placeholder="Dr. …" />
        </div>
        {e && <p className="text-sm text-red-600">Couldn&apos;t create the clinic. Please check the name and try again.</p>}
        <button className="btn-primary w-full">Create clinic</button>
      </form>
    </main>
  );
}
