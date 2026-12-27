"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { CalendarCheck, Check, Copy, MessageCircle, Phone } from "lucide-react";
import { whatsappLink } from "@/lib/templates";
import { updateReview, updateSurgery } from "../actions";

const daysSince = (iso: string) => Math.max(0, Math.floor((Date.now() - new Date(iso).getTime()) / 86400_000));

function Contact({ phone, message }: { phone: string | null; message: string }) {
  const [copied, setCopied] = useState(false);
  const wa = whatsappLink(phone, message);
  return (
    <div className="flex flex-wrap gap-2">
      <button className="btn-ghost text-xs" onClick={async () => { await navigator.clipboard.writeText(message); setCopied(true); setTimeout(() => setCopied(false), 1500); }}>
        <Copy size={14} /> {copied ? "Copied" : "Copy message"}
      </button>
      {wa && <a className="btn-ghost text-xs" href={wa} target="_blank" rel="noopener noreferrer"><MessageCircle size={14} /> WhatsApp</a>}
      {phone && <a className="btn-ghost text-xs" href={`tel:${phone}`}><Phone size={14} /> Call</a>}
    </div>
  );
}

export function ReviewRow({ r, message }: {
  r: { id: string; due_date: string; label: string; surgery_id: string; patient_id: string; name: string; phone: string | null; uhid: string | null; procedure: string; surgery_date: string | null; overdue: boolean };
  message: string;
}) {
  const [notes, setNotes] = useState("");
  const [open, setOpen] = useState(false);
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const done = (status: "done" | "missed") =>
    start(async () => {
      const res = await updateReview({ id: r.id, status, notes: notes || undefined });
      if (!res.ok) setErr(res.error);
    });
  return (
    <li className={`card space-y-2 ${pending ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link href={`/patients/${r.patient_id}`} className="font-semibold hover:underline">{r.name}</Link>
          <div className="text-xs text-slate-500">{[r.uhid, r.procedure, r.surgery_date && `operated ${r.surgery_date}`].filter(Boolean).join(" · ")}</div>
        </div>
        <div className="text-right text-sm">
          <div className="font-medium">{r.label}</div>
          <div className={r.overdue ? "text-red-600" : "text-slate-500"}>{r.due_date}</div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <button className="btn-primary text-xs" onClick={() => setOpen((o) => !o)}><CalendarCheck size={14} /> Record review</button>
        <Link href={`/surgery/${r.surgery_id}`} className="btn-ghost text-xs">Surgery record</Link>
        <Contact phone={r.phone} message={message} />
      </div>
      {open && (
        <div className="space-y-2 rounded-lg bg-slate-50 p-3">
          <label className="label">Follow-up notes</label>
          <textarea className="input min-h-20" value={notes} onChange={(e) => setNotes(e.target.value)} placeholder="Wound, ROM, pain, X-ray, plan…" />
          <div className="flex gap-2">
            <button className="btn-primary text-xs" onClick={() => done("done")}><Check size={14} /> Review done</button>
            <button className="btn-ghost text-xs" onClick={() => done("missed")}>Patient didn&apos;t come</button>
          </div>
        </div>
      )}
      {err && <p className="text-xs text-red-600">{err}</p>}
    </li>
  );
}

export function WaitingRow({ s, message }: {
  s: { id: string; status: string; advised_at: string; scheduled_for: string | null; patient_id: string; name: string; phone: string | null; uhid: string | null; what: string; diagnosis: string | null };
  message: string;
}) {
  const [when, setWhen] = useState("");
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);
  const waited = daysSince(s.advised_at);
  const act = (patch: Parameters<typeof updateSurgery>[1]) =>
    start(async () => { const r = await updateSurgery(s.id, patch); if (!r.ok) setErr(r.error); });
  return (
    <li className={`card space-y-2 ${pending ? "opacity-60" : ""}`}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link href={`/patients/${s.patient_id}`} className="font-semibold hover:underline">{s.name}</Link>
          <div className="text-xs text-slate-500">{[s.uhid, s.what].filter(Boolean).join(" · ")}</div>
          {s.diagnosis && <div className="text-xs text-slate-600">Dx: {s.diagnosis}</div>}
        </div>
        <div className="text-right text-sm">
          {s.status === "scheduled" ? (
            <span className="chip bg-slate-100 text-slate-700">Scheduled {s.scheduled_for?.slice(0, 10)}</span>
          ) : (
            <span className={`chip ${waited >= 14 ? "bg-amber-100 text-amber-800" : "bg-slate-100 text-slate-700"}`}>Advised {waited} day{waited === 1 ? "" : "s"} ago</span>
          )}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {s.status === "advised" && (
          <>
            <input type="datetime-local" className="input w-auto py-1 text-xs" value={when} onChange={(e) => setWhen(e.target.value)} aria-label="Surgery date" />
            <button className="btn-primary text-xs" disabled={!when} onClick={() => act({ status: "scheduled", scheduled_for: when })}>Schedule</button>
          </>
        )}
        <Link href={`/surgery/${s.id}`} className="btn-ghost text-xs">{s.status === "scheduled" ? "Record surgery" : "Open plan"}</Link>
        <button className="btn-ghost text-xs" onClick={() => act({ status: "declined" })}>Patient declined</button>
        <Contact phone={s.phone} message={message} />
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
    </li>
  );
}
