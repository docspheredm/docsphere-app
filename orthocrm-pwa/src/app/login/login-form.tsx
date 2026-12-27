"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/browser";

export function LoginForm({ initialMode = "password" }: { initialMode?: "password" | "magic" | "signup" }) {
  const router = useRouter();
  const [mode, setMode] = useState<"password" | "magic" | "signup">(initialMode);
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [msg, setMsg] = useState<{ kind: "ok" | "err"; text: string } | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setMsg(null);
    const supabase = createClient();
    const redirect = `${window.location.origin}/auth/callback`;
    try {
      if (mode === "password") {
        const { error } = await supabase.auth.signInWithPassword({ email, password });
        if (error) throw error;
        router.replace("/");
        router.refresh();
      } else if (mode === "signup") {
        const { error } = await supabase.auth.signUp({ email, password, options: { emailRedirectTo: redirect } });
        if (error) throw error;
        setMsg({ kind: "ok", text: "Check your email to confirm your account." });
      } else {
        const { error } = await supabase.auth.signInWithOtp({ email, options: { emailRedirectTo: redirect } });
        if (error) throw error;
        setMsg({ kind: "ok", text: "We've emailed you a sign-in link." });
      }
    } catch {
      setMsg({ kind: "err", text: "Sign-in failed. Check your details and try again." });
    } finally {
      setBusy(false);
    }
  }

  return (
    <form onSubmit={submit} className="card space-y-4 p-6 shadow-2xl">
      <div className="flex gap-1 rounded-lg bg-slate-100 p-1 text-sm">
        {(["password", "magic", "signup"] as const).map((m) => (
          <button
            type="button"
            key={m}
            onClick={() => setMode(m)}
            className={`flex-1 rounded-md py-1.5 ${mode === m ? "bg-white shadow-sm font-medium" : "text-slate-500"}`}
          >
            {m === "password" ? "Password" : m === "magic" ? "Email link" : "Sign up"}
          </button>
        ))}
      </div>
      <div>
        <label className="label" htmlFor="email">Email</label>
        <input id="email" type="email" required autoComplete="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
      </div>
      {mode !== "magic" && (
        <div>
          <label className="label" htmlFor="password">Password</label>
          <input
            id="password"
            type="password"
            required
            minLength={8}
            autoComplete={mode === "signup" ? "new-password" : "current-password"}
            className="input"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
        </div>
      )}
      {mode === "signup" && (
        <p className="text-xs text-slate-500">
          After confirming your email you&apos;ll be asked to read and accept the{" "}
          <a href="/agreement" target="_blank" className="font-medium text-saffron-700 underline">Doctor Agreement &amp; Consent</a>.
        </p>
      )}
      <button className="btn-primary w-full" disabled={busy}>
        {busy ? "Please wait…" : mode === "signup" ? "Create account" : mode === "magic" ? "Send link" : "Sign in"}
      </button>
      {msg && <p className={`text-sm ${msg.kind === "ok" ? "text-teal-700" : "text-red-600"}`}>{msg.text}</p>}
    </form>
  );
}
