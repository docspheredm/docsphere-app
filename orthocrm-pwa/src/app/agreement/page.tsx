import Link from "next/link";
import { createClient } from "@/lib/supabase/server";
import { isConfigured } from "@/lib/tenant";
import { AGREEMENT_DATE, AGREEMENT_ITEMS, AGREEMENT_SECTIONS, AGREEMENT_TITLE, AGREEMENT_VERSION } from "@/lib/agreement";
import { hasAcceptedAgreement } from "@/lib/agreement-status";
import { acceptAgreement } from "./actions";

export const metadata = { title: "Doctor agreement" };

export default async function AgreementPage({ searchParams }: { searchParams: Promise<{ e?: string }> }) {
  const { e } = await searchParams;
  let userId: string | null = null;
  let accepted = false;
  if (isConfigured()) {
    const supabase = await createClient();
    const { data } = await supabase.auth.getUser();
    userId = data.user?.id ?? null;
    if (userId) accepted = await hasAcceptedAgreement(supabase, userId);
  }

  return (
    <main className="min-h-dvh bg-gradient-to-br from-teal-50 via-white to-indigo-50 px-4 py-10">
      <article className="mx-auto max-w-3xl space-y-6">
        <header className="space-y-1">
          <p className="text-xs font-semibold uppercase tracking-widest text-teal-700">Version {AGREEMENT_VERSION} · {AGREEMENT_DATE}</p>
          <h1 className="text-3xl font-bold text-slate-900">{AGREEMENT_TITLE}</h1>
          <p className="text-slate-600">Please read this before you start. It explains whose data it is, where it is kept, and how we support you.</p>
        </header>

        <div className="card space-y-5 p-6">
          {AGREEMENT_SECTIONS.map((s) => (
            <section key={s.heading} className="space-y-2">
              <h2 className="font-semibold text-slate-900">{s.heading}</h2>
              {s.body.map((p, i) => <p key={i} className="text-sm leading-relaxed text-slate-700">{p}</p>)}
            </section>
          ))}
        </div>

        {userId && !accepted && (
          <form action={acceptAgreement} className="card space-y-4 border-teal-200 p-6">
            <h2 className="font-semibold">Your consent</h2>
            {AGREEMENT_ITEMS.map((i) => (
              <label key={i.id} className="flex items-start gap-3 text-sm">
                <input type="checkbox" name={i.id} required className="mt-1 h-4 w-4 accent-teal-700" />
                <span>{i.label}</span>
              </label>
            ))}
            {e && <p className="text-sm text-red-600">Please tick all three boxes to continue.</p>}
            <button className="btn-primary w-full py-3 text-base">I agree — continue</button>
          </form>
        )}
        {userId && accepted && (
          <p className="card text-sm text-teal-800">You accepted version {AGREEMENT_VERSION}. <Link href="/" className="underline">Back to the app</Link></p>
        )}
        {!userId && (
          <p className="text-center text-sm text-slate-600">
            You&apos;ll be asked to accept this after you <Link href="/login" className="font-medium text-teal-700 underline">sign up</Link>.
          </p>
        )}
      </article>
    </main>
  );
}
