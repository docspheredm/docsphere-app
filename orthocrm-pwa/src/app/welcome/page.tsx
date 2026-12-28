import Link from "next/link";
import {
  Activity, BarChart3, BellRing, Camera, CheckCircle2, ClipboardCheck, FileScan, HeartHandshake, Lock, Smartphone, Sparkles, Stethoscope, UserRound,
} from "lucide-react";

export const metadata = {
  title: "Your personal clinical agent",
  description: "OrthoCRM is a personal assistant for orthopaedic surgeons: it reads your reports, chases your follow-ups and shows how your practice is growing.",
};

const BENEFITS = [
  {
    icon: FileScan,
    color: "bg-saffron-400 text-ink-900",
    title: "Never lose a report again",
    body: "Snap a sticker, referral letter, blood or MRI report — or upload the PDF. Your agent reads the name, UHID and referring doctor, and files it to the right patient once you confirm.",
  },
  {
    icon: BellRing,
    color: "bg-ink-900 text-saffron-300",
    title: "Follow-ups that chase themselves",
    body: "Blood reports late after 48 hours, X-rays and MRIs after 4 days, post-op reviews, post-PRP check-ins, procedures left unbooked — your agent remembers so you don't have to.",
  },
  {
    icon: Activity,
    color: "bg-red-600 text-paper",
    title: "Every surgery, start to finish",
    body: "Surgical plan, pre- and post-op diagnosis, operative notes, implants and discharge summary in one record. Review dates are picked up from the discharge summary, and patients waiting for surgery get a gentle reminder.",
  },
  {
    icon: Stethoscope,
    color: "bg-ink-100 text-ink-900",
    title: "MRI to care plan, your way",
    body: "Structured conservative, PRP/biologics and surgical options with the reasons behind each — decision support that waits for your sign-off, never an order.",
  },
  {
    icon: BarChart3,
    color: "bg-emerald-500 text-paper",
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
    <main className="min-h-dvh overflow-hidden bg-ivory text-ink-900">
      {/* Hero */}
      <section className="relative isolate overflow-hidden">
        <div className="absolute inset-0 -z-10 bg-ink-900" />
        <div className="absolute -right-40 -top-40 -z-10 h-[36rem] w-[36rem] rounded-full border-[90px] border-saffron-400/10" />

        <nav className="mx-auto flex max-w-6xl items-center justify-between px-5 py-5 text-ivory">
          <span className="flex items-center gap-2 text-lg font-semibold">
            <img src="/icons/icon-192.png" alt="" width={32} height={32} className="rounded-lg ring-2 ring-saffron-400/60" />
            OrthoCRM
          </span>
          <Link href="/login" className="rounded-full border border-ivory/30 px-4 py-2 text-sm font-medium hover:bg-ivory/10">Sign in</Link>
        </nav>

        <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 pb-24 pt-10 md:grid-cols-[1.1fr_0.9fr] md:pt-16">
          <div className="space-y-6 text-ivory">
            <span className="inline-flex items-center gap-2 rounded-full bg-saffron-400/15 px-3 py-1 text-xs font-semibold uppercase tracking-widest text-saffron-300">
              <Sparkles size={14} /> Free beta for orthopaedic surgeons
            </span>
            <h1 className="text-4xl font-extrabold leading-tight sm:text-5xl md:text-6xl">
              Your personal<br />
              <span className="text-saffron-400">clinical agent</span>
            </h1>
            <p className="max-w-xl text-lg text-ivory/80">
              It reads your patients&apos; reports, chases every pending follow-up and briefs you each morning — so you spend your time with patients, not paperwork.
            </p>
            <div className="flex flex-wrap gap-3">
              <Link href="/login?mode=signup" className="btn-accent shadow-lg shadow-black/30 hover:scale-[1.02]">
                Start my free beta
              </Link>
              <a href="#how" className="rounded-full border border-ivory/40 px-6 py-3 font-semibold text-ivory hover:bg-ivory/10">See how it works</a>
            </div>
            <ul className="flex flex-wrap gap-x-6 gap-y-2 text-sm text-ivory/70">
              <li className="flex items-center gap-2"><UserRound size={16} /> For individual surgeons</li>
              <li className="flex items-center gap-2"><HeartHandshake size={16} /> …and clinic teams</li>
              <li className="flex items-center gap-2"><Smartphone size={16} /> On your phone&apos;s home screen</li>
            </ul>
          </div>

          {/* Phone mock: the agent's morning briefing */}
          <div className="relative mx-auto w-full max-w-sm">
            <div className="absolute -inset-4 rounded-[3rem] bg-saffron-400/10 blur-2xl" />
            <div className="relative rounded-[2.5rem] border-[10px] border-black bg-ivory p-4 shadow-2xl">
              <div className="mb-3 flex items-center justify-between text-xs text-slate-500"><span>8:00</span><span>Good morning, Doctor</span></div>
              <div className="space-y-3">
                <div className="rounded-2xl bg-ink-900 p-4 text-ivory shadow">
                  <p className="text-xs uppercase tracking-wider text-ivory/60">Today&apos;s briefing</p>
                  <p className="mt-1 text-2xl font-bold text-saffron-400">4 post-op reviews</p>
                  <p className="text-sm text-ivory/80">2 waiting for surgery · 7 follow-ups</p>
                </div>
                {[
                  ["Post-op review · Day 14", "ACL reconstruction · right knee", "bg-saffron-100 text-saffron-800"],
                  ["Waiting for surgery", "TKR advised 21 days ago", "bg-ink-100 text-ink-800"],
                  ["Blood report overdue", "Ordered 3 days ago", "bg-red-100 text-red-700"],
                  ["MRI to discuss", "Knee · received 2 days ago", "bg-emerald-100 text-emerald-700"],
                ].map(([t, s, c]) => (
                  <div key={t} className="flex items-center justify-between rounded-xl bg-paper p-3 shadow-sm">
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
            <div key={title} className="group rounded-3xl border border-slate-200 bg-paper p-7 last:sm:col-span-2 shadow-sm transition hover:-translate-y-1 hover:shadow-xl">
              <div className={`mb-5 inline-flex rounded-2xl ${color} p-3`}>
                <Icon size={26} />
              </div>
              <h3 className="text-xl font-semibold">{title}</h3>
              <p className="mt-2 leading-relaxed text-slate-600">{body}</p>
            </div>
          ))}
        </div>
      </section>

      {/* How it works */}
      <section id="how" className="bg-ink-900 py-20 text-ivory">
        <div className="mx-auto max-w-6xl px-5">
          <h2 className="text-3xl font-bold sm:text-4xl">Three taps. That&apos;s the whole workflow.</h2>
          <div className="mt-10 grid gap-6 md:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.n} className="rounded-3xl bg-ivory/5 p-7 ring-1 ring-ivory/10">
                <span className="inline-grid h-10 w-10 place-items-center rounded-full bg-saffron-400 text-lg font-bold text-ink-900">{s.n}</span>
                <h3 className="mt-4 text-xl font-semibold">{s.title}</h3>
                <p className="mt-1 text-ivory/70">{s.body}</p>
              </div>
            ))}
          </div>
          <div className="mt-10 flex flex-wrap items-center gap-3 text-sm text-saffron-200">
            <Camera size={16} /> Stickers · <ClipboardCheck size={16} /> Reports · <FileScan size={16} /> X-ray, MRI & CT images · PDFs · Handwritten notes · Referral letters
          </div>
        </div>
      </section>

      {/* Privacy */}
      <section className="mx-auto grid max-w-6xl gap-10 px-5 py-20 md:grid-cols-2 md:items-center">
        <div>
          <span className="inline-flex rounded-2xl bg-ink-900 p-3 text-saffron-400"><Lock size={26} /></span>
          <h2 className="mt-5 text-3xl font-bold">Your patients stay yours</h2>
          <p className="mt-3 text-lg text-slate-600">Built for medical confidentiality from day one.</p>
        </div>
        <ul className="space-y-4">
          {[
            "Your own private workspace — no other doctor can see your patients",
            "Data stored in a secure cloud as per the Government of India\u2019s DPDP rules, with every change recorded in an audit log",
            "AI drafts only: nothing is saved until you confirm it",
            "Never sold, never used for advertising or to train AI models",
            "Export everything, any time",
          ].map((t) => (
            <li key={t} className="flex items-start gap-3 rounded-2xl bg-paper p-4 ring-1 ring-slate-200">
              <CheckCircle2 className="mt-0.5 shrink-0 text-emerald-600" size={20} />
              <span className="text-slate-700">{t}</span>
            </li>
          ))}
        </ul>
      </section>

      {/* CTA */}
      <section className="px-5 pb-20">
        <div className="mx-auto max-w-5xl rounded-[2rem] bg-ink-900 p-10 text-center text-ivory shadow-2xl ring-4 ring-saffron-400 sm:p-14">
          <h2 className="text-3xl font-bold sm:text-4xl">Give your practice a personal agent</h2>
          <p className="mx-auto mt-3 max-w-2xl text-lg text-ivory/80">Free during the beta. Set up in under a minute — just your name, no clinic needed.</p>
          <Link href="/login?mode=signup" className="btn-accent mt-8 px-8 py-4 text-lg hover:scale-[1.03]">
            Start my free beta
          </Link>
          <p className="mt-4 text-sm text-ivory/70">
            By signing up you&apos;ll be asked to accept the <Link href="/agreement" className="underline">Doctor Agreement &amp; Consent</Link>.
          </p>
        </div>
      </section>

      <footer className="border-t border-slate-200 px-5 py-8 text-center text-sm text-slate-500">
        OrthoCRM by DocSphere · Decision support only — clinical decisions remain with the treating doctor.
      </footer>
    </main>
  );
}
