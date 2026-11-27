"use client";
import { useState, useTransition } from "react";
import Link from "next/link";
import { Check, Copy, MessageCircle, Phone, Clock, X, RotateCcw } from "lucide-react";
import type { FollowupRow } from "@/lib/types";
import { whatsappLink } from "@/lib/templates";
import { updateFollowup } from "../actions";

const KIND_COLOR: Record<string, string> = {
  blood_overdue: "bg-rose-100 text-rose-800",
  imaging_overdue: "bg-amber-100 text-amber-800",
  mri_discussion: "bg-indigo-100 text-indigo-800",
  post_procedure_checkin: "bg-teal-100 text-teal-800",
  unbooked_lead: "bg-violet-100 text-violet-800",
  manual: "bg-slate-100 text-slate-700",
};

export function FollowupCard({ row, label, message }: { row: FollowupRow; label: string; message: string }) {
  const [msg, setMsg] = useState(message);
  const [notes, setNotes] = useState("");
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();
  const [err, setErr] = useState<string | null>(null);

  const act = (action: "contacted" | "done" | "snooze" | "dismiss" | "reopen", snooze_days?: number) =>
    start(async () => {
      const r = await updateFollowup({ id: row.id, action, snooze_days, notes });
      if (!r.ok) setErr(r.error);
      else setNotes("");
    });

  const wa = whatsappLink(row.phone, msg);
  const closed = ["done", "dismissed", "resolved"].includes(row.status);
  const detail = [row.source_kind?.toUpperCase(), row.body_region, row.kind === "post_procedure_checkin" && row.due_key ? `day ${row.due_key}` : null]
    .filter(Boolean)
    .join(" · ");

  return (
    <li className={`card space-y-3 ${pending ? "opacity-60" : ""}`}>
      <div className="flex items-start justify-between gap-2">
        <div>
          <Link href={`/patients/${row.patient_id}`} className="font-semibold hover:underline">{row.full_name}</Link>
          <div className="text-xs text-slate-500">{[row.clinic_patient_id, detail].filter(Boolean).join(" · ")}</div>
        </div>
        <div className="text-right">
          <span className={`chip ${KIND_COLOR[row.kind]}`}>{label}</span>
          <div className={`mt-1 text-xs ${row.days_overdue > 3 ? "text-red-600 font-medium" : "text-slate-500"}`}>
            {row.days_overdue > 0 ? `${row.days_overdue}d overdue` : "due today"}
            {row.contact_attempts > 0 && ` · ${row.contact_attempts} contact${row.contact_attempts > 1 ? "s" : ""}`}
          </div>
        </div>
      </div>

      {!closed && (
        <>
          <textarea className="input min-h-20 text-sm" value={msg} onChange={(e) => setMsg(e.target.value)} />
          <div className="flex flex-wrap gap-2">
            <button
              className="btn-ghost"
              onClick={async () => {
                await navigator.clipboard.writeText(msg);
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
            >
              <Copy size={15} /> {copied ? "Copied" : "Copy"}
            </button>
            {wa && (
              <a className="btn-ghost" href={wa} target="_blank" rel="noopener noreferrer" onClick={() => act("contacted")}>
                <MessageCircle size={15} /> WhatsApp
              </a>
            )}
            {row.phone && (
              <a className="btn-ghost" href={`tel:${row.phone}`} onClick={() => act("contacted")}>
                <Phone size={15} /> Call
              </a>
            )}
          </div>
          <input className="input text-sm" placeholder="Add a note (optional)" value={notes} onChange={(e) => setNotes(e.target.value)} />
        </>
      )}
      {row.notes && <pre className="whitespace-pre-wrap rounded bg-slate-50 p-2 text-xs text-slate-600">{row.notes}</pre>}

      <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
        {closed || row.status === "snoozed" ? (
          <button className="btn-ghost" onClick={() => act("reopen")}><RotateCcw size={15} /> Reopen</button>
        ) : (
          <>
            <button className="btn-primary" onClick={() => act("done")}><Check size={15} /> Done</button>
            <button className="btn-ghost" onClick={() => act("contacted")}>Contacted</button>
            <button className="btn-ghost" onClick={() => act("snooze", 2)}><Clock size={15} /> 2d</button>
            <button className="btn-ghost" onClick={() => act("snooze", 7)}><Clock size={15} /> 7d</button>
            <button className="btn-ghost" onClick={() => act("dismiss")}><X size={15} /> Dismiss</button>
          </>
        )}
      </div>
      {err && <p className="text-xs text-red-600">{err}</p>}
    </li>
  );
}
