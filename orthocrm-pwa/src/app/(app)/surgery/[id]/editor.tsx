"use client";
import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, Check, FileUp, Plus, Save, Sparkles, Trash2 } from "lucide-react";
import type { Implant } from "@/lib/types";
import { addReviews, updateReview, updateSurgery } from "../../actions";

type F = {
  status: string; procedure_name: string; body_region: string; laterality: string; pre_op_diagnosis: string; post_op_diagnosis: string;
  hospital: string; scheduled_for: string; surgery_date: string; surgeon: string; assistants: string; anaesthesia: string;
  operative_notes: string; complications: string; implants: Implant[]; admission_date: string; discharge_date: string;
  discharge_summary: string; discharge_advice: string;
};
type Review = { id: string; due_date: string; label: string; status: string; notes: string };
type NewReview = { due_date: string; label: string };

const STATUSES = [["advised", "Advised (waiting)"], ["scheduled", "Scheduled"], ["done", "Operated"], ["declined", "Patient declined"], ["cancelled", "Cancelled"]];
const PRESETS: [string, number][] = [["Suture removal", 14], ["6-week review", 42], ["3-month review", 90], ["6-month review", 182], ["1-year review", 365]];
const addDays = (iso: string, d: number) => { const t = new Date(iso + "T00:00:00Z"); t.setUTCDate(t.getUTCDate() + d); return t.toISOString().slice(0, 10); };

export function SurgeryEditor({ id, initial, reviews }: { id: string; initial: F; reviews: Review[] }) {
  const [v, setV] = useState<F>(initial);
  const [dirty, setDirty] = useState(false);
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [pending, start] = useTransition();
  const [drafted, setDrafted] = useState<NewReview[]>([]);
  const [reading, setReading] = useState(false);
  const [paste, setPaste] = useState("");
  const fileRef = useRef<HTMLInputElement>(null);
  const router = useRouter();
  const set = <K extends keyof F>(k: K, x: F[K]) => { setV((o) => ({ ...o, [k]: x })); setDirty(true); };

  const field = (k: keyof F, label: string, type = "text") => (
    <div><label className="label">{label}</label><input type={type} className="input" value={v[k] as string} onChange={(e) => set(k, e.target.value as never)} /></div>
  );
  const area = (k: keyof F, label: string, rows = 4, ph = "") => (
    <div className="sm:col-span-2"><label className="label">{label}</label><textarea rows={rows} className="input" placeholder={ph} value={v[k] as string} onChange={(e) => set(k, e.target.value as never)} /></div>
  );

  const save = () => start(async () => {
    const r = await updateSurgery(id, {
      ...v, laterality: (v.laterality || null) as never,
      implants: v.implants.filter((i) => i.name.trim()).map((i) => ({ ...i, quantity: i.quantity || null })),
    } as never);
    setMsg(r.ok ? { ok: true, text: "Saved." } : { ok: false, text: r.error });
    if (r.ok) { setDirty(false); router.refresh(); }
  });

  const readDoc = async (file?: File) => {
    setReading(true); setMsg(null);
    const fd = new FormData();
    if (file) fd.append("file", file);
    if (paste.trim()) fd.append("text", paste);
    fd.append("ref", [v.surgery_date && `surgery ${v.surgery_date}`, v.discharge_date && `discharge ${v.discharge_date}`].filter(Boolean).join(", "));
    try {
      const res = await fetch("/api/vision/surgery", { method: "POST", body: fd });
      const j = await res.json();
      if (!res.ok) throw new Error(j.error || "Could not read it.");
      const d = j.draft as Partial<F> & { reviews?: NewReview[] };
      // Fill only empty fields; never overwrite what the surgeon already typed.
      setV((o) => {
        const n = { ...o };
        for (const k of Object.keys(o) as (keyof F)[]) {
          const val = (d as Record<string, unknown>)[k];
          if (k === "implants") { if (!o.implants.length && Array.isArray(val)) n.implants = val as Implant[]; continue; }
          if (typeof val === "string" && val && !o[k]) (n as Record<string, unknown>)[k] = val;
        }
        return n;
      });
      setDrafted((d.reviews ?? []).filter((r) => /^\d{4}-\d{2}-\d{2}$/.test(r.due_date)));
      setDirty(true);
      setMsg({ ok: true, text: "Draft filled in from the document — check every field, then Save. Review dates are below for you to confirm." });
    } catch (e) {
      setMsg({ ok: false, text: (e as Error).message });
    } finally { setReading(false); }
  };

  const base = v.discharge_date || v.surgery_date;
  const confirmReviews = (list: NewReview[]) => start(async () => {
    const r = await addReviews({ surgery_id: id, reviews: list });
    if (!r.ok) return setMsg({ ok: false, text: r.error });
    setDrafted([]); router.refresh();
  });

  return (
    <div className="space-y-4">
      <section className="card space-y-3 border-l-4 border-l-brand">
        <div className="flex items-center gap-2 font-semibold"><Sparkles size={16} /> Fill from a discharge summary or operative note</div>
        <p className="text-sm text-slate-500">Upload a photo or PDF, or paste the text. The agent drafts the fields and picks up review dates; nothing is saved until you press Save.</p>
        <textarea rows={3} className="input" placeholder="…or paste the discharge summary text here" value={paste} onChange={(e) => setPaste(e.target.value)} />
        <div className="flex flex-wrap gap-2">
          <input ref={fileRef} type="file" accept="image/*,application/pdf" className="hidden" onChange={(e) => { const f = e.target.files?.[0]; if (f) readDoc(f); e.target.value = ""; }} />
          <button className="btn-primary text-xs" disabled={reading} onClick={() => fileRef.current?.click()}><FileUp size={14} /> {reading ? "Reading…" : "Upload photo / PDF"}</button>
          <button className="btn-ghost text-xs" disabled={reading || !paste.trim()} onClick={() => readDoc()}>Read pasted text</button>
        </div>
      </section>

      <section className="card grid gap-3 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Surgical plan</h2>
        <div><label className="label">Status</label>
          <select className="input" value={v.status} onChange={(e) => set("status", e.target.value)}>{STATUSES.map(([k, l]) => <option key={k} value={k}>{l}</option>)}</select></div>
        {field("procedure_name", "Procedure")}
        {field("body_region", "Region")}
        <div><label className="label">Side</label>
          <select className="input" value={v.laterality} onChange={(e) => set("laterality", e.target.value)}>
            <option value="">—</option><option value="left">Left</option><option value="right">Right</option><option value="bilateral">Bilateral</option><option value="na">Not applicable</option>
          </select></div>
        {area("pre_op_diagnosis", "Pre-operative diagnosis", 2)}
        {field("hospital", "Hospital")}
        {field("scheduled_for", "Scheduled for", "datetime-local")}
      </section>

      <section className="card grid gap-3 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Operation</h2>
        {field("surgery_date", "Date of surgery", "date")}
        {field("surgeon", "Surgeon")}
        {field("assistants", "Assistants")}
        {field("anaesthesia", "Anaesthesia")}
        {area("post_op_diagnosis", "Post-operative diagnosis", 2)}
        {area("operative_notes", "Operative notes", 8, "Approach, findings, procedure, closure…")}
        {area("complications", "Complications", 2, "None / details")}
        <div className="space-y-2 sm:col-span-2">
          <label className="label">Implants</label>
          {v.implants.map((im, i) => (
            <div key={i} className="grid grid-cols-2 gap-2 rounded-lg border border-slate-200 p-2 sm:grid-cols-[2fr_1.4fr_1fr_1fr_4rem_auto]">
              {(["name", "manufacturer", "size", "lot"] as const).map((k) => (
                <input key={k} className="input" placeholder={{ name: "Implant name", manufacturer: "Manufacturer", size: "Size", lot: "Lot / batch" }[k]} value={im[k] ?? ""}
                  onChange={(e) => set("implants", v.implants.map((x, j) => (j === i ? { ...x, [k]: e.target.value } : x)))} />
              ))}
              <input type="number" min={1} className="input" placeholder="Qty" value={im.quantity ?? ""} onChange={(e) => set("implants", v.implants.map((x, j) => (j === i ? { ...x, quantity: e.target.value ? Number(e.target.value) : null } : x)))} />
              <button className="btn-ghost text-xs" aria-label="Remove implant" onClick={() => set("implants", v.implants.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
            </div>
          ))}
          <button className="btn-ghost text-xs" onClick={() => set("implants", [...v.implants, { name: "", quantity: 1 }])}><Plus size={14} /> Add implant</button>
        </div>
      </section>

      <section className="card grid gap-3 sm:grid-cols-2">
        <h2 className="font-semibold sm:col-span-2">Discharge</h2>
        {field("admission_date", "Admission date", "date")}
        {field("discharge_date", "Discharge date", "date")}
        {area("discharge_summary", "Discharge summary", 6)}
        {area("discharge_advice", "Advice on discharge", 3, "Medicines, weight-bearing, physio, wound care…")}
      </section>

      <div className="sticky bottom-20 z-10 flex items-center gap-3 md:bottom-4">
        <button className="btn-primary" disabled={pending || !dirty} onClick={save}><Save size={16} /> Save surgery record</button>
        {msg && <span className={`text-sm ${msg.ok ? "text-emerald-700" : "text-red-600"}`}>{msg.text}</span>}
      </div>

      <section className="card space-y-3">
        <h2 className="font-semibold">Post-op reviews &amp; follow-up notes</h2>
        <p className="text-sm text-slate-500">Each review date appears on your Surgery page and morning briefing on the day, with a ready message for the patient.</p>
        {drafted.length > 0 && (
          <div className="space-y-2 rounded-lg bg-amber-50 p-3">
            <div className="text-sm font-medium">Review dates found in the document — confirm:</div>
            {drafted.map((r, i) => (
              <div key={i} className="flex gap-2">
                <input type="date" className="input w-auto" value={r.due_date} onChange={(e) => setDrafted(drafted.map((x, j) => (j === i ? { ...x, due_date: e.target.value } : x)))} />
                <input className="input" value={r.label} onChange={(e) => setDrafted(drafted.map((x, j) => (j === i ? { ...x, label: e.target.value } : x)))} />
                <button className="btn-ghost text-xs" onClick={() => setDrafted(drafted.filter((_, j) => j !== i))}><Trash2 size={14} /></button>
              </div>
            ))}
            <button className="btn-primary text-xs" disabled={pending} onClick={() => confirmReviews(drafted)}><Check size={14} /> Add these reviews</button>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          {PRESETS.map(([label, d]) => (
            <button key={label} className="btn-ghost text-xs" disabled={!base || pending} title={base ? "" : "Set the surgery or discharge date first"}
              onClick={() => confirmReviews([{ label, due_date: addDays(base, d) }])}><CalendarPlus size={14} /> {label}</button>
          ))}
          <CustomReview onAdd={(r) => confirmReviews([r])} />
        </div>
        <ul className="space-y-2">
          {reviews.length === 0 && <li className="text-sm text-slate-500">No reviews scheduled.</li>}
          {reviews.map((r) => <ReviewItem key={r.id} r={r} />)}
        </ul>
      </section>
    </div>
  );
}

function CustomReview({ onAdd }: { onAdd: (r: NewReview) => void }) {
  const [d, setD] = useState(""); const [l, setL] = useState("Review");
  return (
    <span className="flex gap-1">
      <input type="date" className="input w-auto py-1 text-xs" value={d} onChange={(e) => setD(e.target.value)} aria-label="Review date" />
      <input className="input w-28 py-1 text-xs" value={l} onChange={(e) => setL(e.target.value)} aria-label="Review label" />
      <button className="btn-ghost text-xs" disabled={!d || !l.trim()} onClick={() => { onAdd({ due_date: d, label: l }); setD(""); }}>Add</button>
    </span>
  );
}

function ReviewItem({ r }: { r: Review }) {
  const [notes, setNotes] = useState(r.notes);
  const [pending, start] = useTransition();
  const router = useRouter();
  const upd = (status?: "done" | "missed" | "cancelled" | "due") => start(async () => { await updateReview({ id: r.id, status, notes }); router.refresh(); });
  const tone = r.status === "done" ? "bg-emerald-50 text-emerald-800" : r.status === "due" ? "bg-slate-100 text-slate-700" : "bg-red-50 text-red-700";
  return (
    <li className={`space-y-2 rounded-lg border border-slate-200 p-3 ${pending ? "opacity-60" : ""}`}>
      <div className="flex items-center justify-between gap-2 text-sm">
        <span className="font-medium">{r.due_date} · {r.label}</span><span className={`chip capitalize ${tone}`}>{r.status}</span>
      </div>
      <textarea rows={2} className="input" placeholder="Follow-up notes: wound, ROM, pain, X-ray, plan…" value={notes} onChange={(e) => setNotes(e.target.value)} />
      <div className="flex flex-wrap gap-2">
        {r.status === "due" ? (
          <>
            <button className="btn-primary text-xs" onClick={() => upd("done")}><Check size={14} /> Review done</button>
            <button className="btn-ghost text-xs" onClick={() => upd("missed")}>Missed</button>
            <button className="btn-ghost text-xs" onClick={() => upd("cancelled")}>Cancel</button>
          </>
        ) : (
          <button className="btn-ghost text-xs" onClick={() => upd()}>Save notes</button>
        )}
      </div>
    </li>
  );
}
