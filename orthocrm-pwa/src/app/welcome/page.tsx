import Link from "next/link";
import {
  BarChart3, BellRing, Camera, CheckCircle2, ClipboardCheck, FileScan, HeartHandshake, Lock, Smartphone, Sparkles, Stethoscope, UserRound,
} from "lucide-react";

export const metadata = {
  title: "Your personal clinical agent",
  description: "OrthoCRM is a personal assistant for orthopaedic surgeons: it reads your reports, chases your follow-ups and shows how your practice is growing.",
};

const BENEFITS = [
  {
    icon: FileScan,
    color: "from-teal-500 to-emerald-400",
    title: "Never lose a report again",
    body: "Snap a sticker, referral letter, blood or MRI report — or upload the PDF. Your agent reads the name, UHID and referring doctor, and files it to the right patient once you confirm.",
  },
  {
    icon: BellRing,
    color: "from-amber-500 to-orange-400",
    title: "Follow-ups that chase themselves",
    body: "Blood reports late after 48 hours, X-rays and MRIs after 4 days, post-PRP check-ins, procedures left unbooked for 30 days — your agent remembers so you don't have to.",
  },
  {
    icon: Stethoscope,
    color: "from-indigo-500 to-violet-400",
    title: "MRI to care plan, your way",
    body: "Structured conservative, PRP/biologics and surgical options with the reasons behind each — decision support that waits for your sign-off, never an order.",
  },
  {
    icon: BarChart3,
    color: "from-fuchsia-500 to-pink-400",
    title: "See your practice grow",
    body: "Footfall, new vs follow-up, which doctors refer to you, report turnaround and how many consultations become procedures.",
  },
];

const STEPS = [
  { n: "1", title: "Snap or upload", body: "Photo, PDF, scan image or handwritten note." },
  { n: "2", title: "Check the draft", body: "The agent fills in the details; you confirm in seconds." },
  { n: "3", title: "Let it remember", body: "Reminders, a morning briefing and ready-to-send messages." },
];

export default function WelcomePage() {
  return (
    <main className="min-h-dvh overflow-hidden bg-white text-slate-900">
      {/* Hero */}
      <section className="relative isolate overflow-hidden">
        <div className="absolute inset-0 -z-10 bg-gradient-to-br from-teal-600 via-indigo-600 to-fuchsia-600" />
        <div className="absolute -left-24 -top-24 -z-10 h-96 w-96 rounded-full bg-teal-300/40 blur-3xl" />
        <div className="absolute -bottom-32 right-0 -z-10 h-[28rem] w-[28rem] rounded-full bg-fuchsia-400/40 blur-3xl" />

        <nav className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 text-white">
          <span className="flex items-center gap-2 text-lg font-semibold">
            <img src="/icons/icon-192.png" alt="" width={32} height={32} className="rounded-lg ring-2 ring-white/40" />
            OrthoCRM
          </span>
          <Link href="/login" className="rounded-full bg-white/15 px-4 py-2 text-sm font-medium backdrop-blur hover:bg-white/25">Sign in</Link>
        </nav>

        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-24 pt-10 md:grid-cols-[1.1fr_0.9fr] md:pt-16">
          <div className="space-y-6 text-white">
            <span className="inline-flex items-center gap-2 rounded-full bg-white/15 px-3 py-1 text-xs font-semibold uppercase tracking-widest backdrop-blur">
              <Sparkles size={14} /> Free beta for orthopaedic surgeons
            </span>
            <h1 className="text-4xl font-extrabold leading-tight sm:text-5xl md:text-6xl">
              Your personal<br />
              <span className="bg-gradient-to-r from-amber-200 via-white to-teal-100 bg-clip-text text-transparent">clinical agent</span>
            </h1>
            <p className="max-w-xl text-lg text-white/85">
              It reads your patients&apos; reports, chases every pending follow-up and briefs you each morning — so you spend your time with patients, not paperwork.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/login?mode=signup" className="rounded-full bg-white px-6 py-3 font-semibold text-indigo-700 shadow-lg shadow-indigo-900/30 transition hover:scale-[1.02]">
                Start my free beta
              </Link>
              <a href="#how" className="rounded-full border border-white/40 px-6 py-3 font-semibold text-white hover:bg-white/10">See how it works</a>
            </div>
            <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-white/80">
              <li className="flex items-center gap-2"><UserRound size={16} /> For individual surgeons</li>
              <li className="flex items-center gap-2"><HeartHandshake size={16} /> …and clinic teams</li>
              <li className="flex items-center gap-2"><Smartphone size={16} /> On your phone&apos;s home screen</li>
            </ul>
          </div>

          {/* Phone mock: the agent's morning briefing */}
          <div className="relative mx-auto w-full max-w-sm">
            <div className="absolute -inset-4 rounded-[3rem] bg-white/20 blur-2xl" />
            <div className="relative rounded-[2.5rem] border-[10px] border-slate-900 bg-slate-50 p-4 shadow-2xl">
              <div className="mb-3 flex items-center justify-between text-xs text-slate-500"><span>8:00</span><span>Good morning, Doctor</span></div>
              <div className="space-y-3">
                <div className="rounded-2xl bg-gradient-to-r from-teal-600 to-indigo-600 p-4 text-white shadow">
                  <p className="text-xs uppercase tracking-wider text-white/70">Today&apos;s briefing</p>
                  <p className="mt-1 text-2xl font-bold">7 follow-ups</p>
                  <p className="text-sm text-white/80">3 procedures booked · 12 patients yesterday</p>
                </div>
                {[
                  ["MRI to discuss", "Knee · received 2 days ago", "bg-indigo-100 text-indigo-700"],
                  ["Blood report overdue", "Ordered 3 days ago", "bg-rose-100 text-rose-700"],
                  ["Post-PRP check-in", "Day 14 · right shoulder", "bg-teal-100 text-teal-700"],
                  ["Unbooked lead", "PRP recommended 31 days ago", "bg-violet-100 text-violet-700"],
                ].map(([t, s, c]) => (
                  <div key={t} className="flex items-center justify-between rounded-xl bg-white p-3 shadow-sm">
                    <div>
                      <p className="text-sm font-semibold">{t}</p>
                      <p className="text-xs text-slate-500">{s}</p>
                    </div>
                    <span className={`rounded-full px-2 py-1 text-[10px] font-semibold ${c}`}>Send</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Benefits */}
      <section className="mx-auto max-w-6xl px-5 py-20">
        <div className="mb-12 max-w-2xl">
          <h2 className="text-3xl font-bold sm:text-4xl">What a personal agent does for you</h2>
          <p className="mt-3 text-lg text-slate-600">The busywork of a surgical practice, handled quietly in the background.</p>
        </div>
        <div className="grid gap-6 sm:grid-cols-2">
          {BENEFITS.map(({ icon: Icon, color, title, body }) => (
            <div key={title} className="group rounded-3xl border border-slate-100 bg-white p-7 shadow-sm transition hover:-translate-y-1 hover:shadow-xl">
              <div className={`mb-5 inline-flex rounded-2xl bg-gradient-to-br ${color} p-3 text-white shadow-lg`}>
                <Icon size={26} />
              </div>
              <h3 className="text-xl font-semibold">{title}</h3>
              <p className="mt-2 leading-relaxed text-slate-600">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="bg-gradient-to-br from-slate-900 via-indigo-950 to-slate-900 py-20 text-white">
        <div className="mx-auto max-w-6xl px-5">
          <h2 className="text-3xl font-bold sm:text-4xl">Three taps. That&apos;s the whole workflow.</h2>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.n} className="rounded-3xl bg-white/5 p-7 ring-1 ring-white/10 backdrop-blur">
                <span className="inline-grid h-10 w-10 place-items-center rounded-full bg-gradient-to-br from-amber-300 to-pink-400 text-lg font-bold text-slate-900">{s.n}</span>
                <h3 className="mt-4 text-xl font-semibold">{s.title}</h3>
                <p className="mt-1 text-white/70">{s.body}</p>
              </div>
            ))}
          </div>
          <div className="mt-10 flex flex-wrap items-center gap-3 text-sm text-white/80">
            <Camera size={16} /> Stickers · <ClipboardCheck size={16} /> Reports · <FileScan size={16} /> X-ray, MRI & CT images · PDFs · Handwritten notes · Referral letters
          </div>
        </div>
      </section>

      {/* Privacy */}
      <section className="mx-auto grid max-w-6xl gap-10 px-5 py-20 md:grid-cols-2 md:items-center">
        <div>
          <span className="inline-flex rounded-2xl bg-gradient-to-br from-teal-500 to-indigo-500 p-3 text-white shadow-lg"><Lock size={26} /></span>
          <h2 className="mt-5 text-3xl font-bold">Your patients stay yours</h2>
          <p className="mt-3 text-lg text-slate-600">Built for medical confidentiality from day one.</p>
        </div>
        <ul className="space-y-4">
          {[
            "Your own private workspace — no other doctor can see your patients",
            "Data stored in India (Mumbai) with every change recorded in an audit log",
            "AI drafts only: nothing is saved until you confirm it",
            "Never sold, never used for advertising or to train AI models",
            "Export everything, any time",
          ].map((t) => (
            <li key={t} className="flex items-start gap-3 rounded-2xl bg-slate-50 p-4">
              <CheckCircle2 className="mt-0.5 shrink-0 text-teal-600" size={20} />
              <span className="text-slate-700">{t}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* CTA */}
      <section className="px-5 pb-20">
        <div className="mx-auto max-w-5xl rounded-[2rem] bg-gradient-to-r from-teal-500 via-indigo-500 to-fuchsia-500 p-10 text-center text-white shadow-2xl sm:p-14">
          <h2 className="text-3xl font-bold sm:text-4xl">Give your practice a personal agent</h2>
          <p className="mx-auto mt-3 max-w-2xl text-lg text-white/85">Free during the beta. Set up in under a minute — just your name, no clinic needed.</p>
          <Link href="/login?mode=signup" className="mt-8 inline-block rounded-full bg-white px-8 py-4 text-lg font-semibold text-indigo-700 shadow-lg transition hover:scale-[1.03]">
            Start my free beta
          </Link>
          <p className="mt-4 text-sm text-white/75">
            By signing up you&apos;ll be asked to accept the <Link href="/agreement" className="underline">Doctor Agreement &amp; Consent</Link>.
          </p>
        </div>
      </section>

      <footer className="border-t border-slate-100 px-5 py-8 text-center text-sm text-slate-500">
        OrthoCRM by DocSphere · Decision support only — clinical decisions remain with the treating doctor.
      </footer>
    </main>
  );
}
