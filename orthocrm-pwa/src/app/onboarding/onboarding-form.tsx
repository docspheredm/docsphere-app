"use client";
import { useState } from "react";
import { Building2, UserRound } from "lucide-react";

type Kind = "individual" | "clinic";

const OPTIONS: { kind: Kind; title: string; body: string; icon: typeof UserRound }[] = [
  { kind: "individual", title: "I'm an individual surgeon", body: "Just me — my own patients, follow-ups and reports. No clinic needed.", icon: UserRound },
  { kind: "clinic", title: "I run a clinic or team", body: "Several doctors or staff sharing one patient list.", icon: Building2 },
];

export function OnboardingForm({ action, error, initialKind }: { action: (fd: FormData) => void; error: boolean; initialKind: Kind }) {
  const [kind, setKind] = useState<Kind>(initialKind);
  return (
    <form action={action} className="card w-full max-w-lg space-y-5">
      <div>
        <h1 className="text-xl font-semibold">Welcome — how do you practise?</h1>
        <p className="text-sm text-slate-500">You can add a clinic or colleagues later; nothing has to move.</p>
      </div>
      <input type="hidden" name="kind" value={kind} />
      <div className="grid gap-3 sm:grid-cols-2" role="radiogroup" aria-label="Practice type">
        {OPTIONS.map(({ kind: k, title, body, icon: Icon }) => (
          <button
            type="button"
            key={k}
            role="radio"
            aria-checked={kind === k}
            onClick={() => setKind(k)}
            className={`rounded-xl border-2 p-4 text-left transition ${kind === k ? "border-brand bg-brand/5" : "border-slate-200 hover:border-slate-300"}`}
          >
            <Icon className={kind === k ? "text-brand" : "text-slate-400"} />
            <div className="mt-2 font-medium">{title}</div>
            <div className="text-sm text-slate-500">{body}</div>
          </button>
        ))}
      </div>
      <div>
        <label className="label" htmlFor="display_name">Your name</label>
        <input id="display_name" name="display_name" required={kind === "individual"} minLength={2} maxLength={120} className="input" placeholder="Dr …" />
      </div>
      {kind === "clinic" && (
        <div>
          <label className="label" htmlFor="name">Clinic name</label>
          <input id="name" name="name" required minLength={2} maxLength={120} className="input" placeholder="e.g. Joint & Spine Regenerative Clinic" />
        </div>
      )}
      {error && <p className="text-sm text-red-600">Couldn&apos;t set that up. Please check the name (2–120 characters) and try again.</p>}
      <button className="btn-primary w-full">{kind === "individual" ? "Start my practice" : "Create clinic"}</button>
    </form>
  );
}
