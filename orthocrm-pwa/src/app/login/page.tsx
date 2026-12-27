import { isConfigured } from "@/lib/tenant";
import { LoginForm } from "./login-form";

export const metadata = { title: "Sign in" };

export default function LoginPage() {
  const name = process.env.NEXT_PUBLIC_APP_NAME || "OrthoCRM";
  return (
    <main className="min-h-dvh grid place-items-center bg-slate-50 p-6">
      <div className="w-full max-w-sm space-y-6">
        <div className="text-center space-y-2">
          <img src="/icons/icon-192.png" alt="" width={64} height={64} className="mx-auto rounded-2xl" />
          <h1 className="text-2xl font-semibold">{name}</h1>
          <p className="text-sm text-slate-500">Your follow-up assistant — for individual surgeons and clinics</p>
        </div>
        {isConfigured() ? (
          <LoginForm />
        ) : (
          <div className="card text-sm text-amber-800 bg-amber-50 border-amber-200">
            Supabase is not configured. Copy <code>.env.example</code> to <code>.env.local</code> and fill in the
            Supabase URL and anon key.
          </div>
        )}
      </div>
    </main>
  );
}
