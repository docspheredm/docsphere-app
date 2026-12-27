import Link from "next/link";
import { BellRing, FileScan, Lock } from "lucide-react";
import { isConfigured } from "@/lib/tenant";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ mode?: string }> }) {
  const { mode } = await searchParams;
  const name = process.env.NEXT_PUBLIC_APP_NAME || "OrthoCRM";
  return (
    <main className="relative isolate grid min-h-dvh place-items-center overflow-hidden p-6">
      <div className="absolute inset-0 -z-10 bg-gradient-to-br from-teal-600 via-indigo-600 to-fuchsia-600" />
      <div className="absolute -left-20 top-10 -z-10 h-80 w-80 rounded-full bg-teal-300/40 blur-3xl" />
      <div className="absolute -bottom-24 -right-10 -z-10 h-96 w-96 rounded-full bg-fuchsia-400/40 blur-3xl" />
      <div className="grid w-full max-w-4xl items-center gap-10 md:grid-cols-2">
        <div className="hidden space-y-6 text-white md:block">
          <Link href="/welcome" className="flex items-center gap-2 text-lg font-semibold">
            <img src="/icons/icon-192.png" alt="" width={36} height={36} className="rounded-xl ring-2 ring-white/40" />
            {name}
          </Link>
          <h1 className="text-4xl font-extrabold leading-tight">Your personal<br />clinical agent</h1>
          <ul className="space-y-3 text-white/85">
            <li className="flex gap-3"><FileScan className="shrink-0" /> Reads stickers, reports, scans and PDFs for you</li>
            <li className="flex gap-3"><BellRing className="shrink-0" /> Chases every pending report and follow-up</li>
            <li className="flex gap-3"><Lock className="shrink-0" /> Your patients stay in your private workspace</li>
          </ul>
        </div>
        <div className="w-full max-w-sm justify-self-center space-y-5">
          <div className="space-y-1 text-center text-white md:hidden">
            <img src="/icons/icon-192.png" alt="" width={56} height={56} className="mx-auto rounded-2xl ring-2 ring-white/40" />
            <h1 className="text-2xl font-bold">{name}</h1>
            <p className="text-sm text-white/80">Your personal clinical agent — for individual surgeons and clinics</p>
          </div>
          {isConfigured() ? (
            <LoginForm initialMode={mode === "signup" ? "signup" : "password"} />
          ) : (
            <div className="card text-sm text-amber-800 bg-amber-50 border-amber-200">
              Supabase is not configured. Copy <code>.env.example</code> to <code>.env.local</code> and fill in the Supabase URL and anon key.
            </div>
          )}
          <p className="text-center text-xs text-white/80">
            New here? <Link href="/welcome" className="underline">See what it does</Link> · <Link href="/agreement" className="underline">Doctor Agreement</Link>
          </p>
        </div>
      </div>
    </main>
  );
}
