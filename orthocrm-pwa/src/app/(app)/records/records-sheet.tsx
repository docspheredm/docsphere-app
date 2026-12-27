"use client";
import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { ArrowDown, ArrowUp, Columns3, Download, ExternalLink, Search } from "lucide-react";
import type { SheetRow } from "@/lib/records";
import { updatePatientField } from "../actions";

type Key = keyof SheetRow;
type Editor = "text" | "number" | "sex";
type Col = { key: Key; label: string; editor?: Editor; width?: string; hidden?: boolean };

const COLUMNS: Col[] = [
  { key: "full_name", label: "Name", editor: "text", width: "min-w-48" },
  { key: "clinic_patient_id", label: "UHID", editor: "text" },
  { key: "phone", label: "Phone", editor: "text" },
  { key: "age_years", label: "Age", editor: "number", width: "w-16" },
  { key: "sex", label: "Sex", editor: "sex", width: "w-16" },
  { key: "referral_source", label: "Referral", editor: "text" },
  { key: "referring_doctor_name", label: "Referring doctor", editor: "text" },
  { key: "referring_doctor_clinic", label: "Referrer clinic", editor: "text", hidden: true },
  { key: "last_visit", label: "Last visit" },
  { key: "visit_count", label: "Visits", width: "w-16" },
  { key: "last_test", label: "Last test" },
  { key: "last_test_status", label: "Test status" },
  { key: "last_test_region", label: "Region", hidden: true },
  { key: "last_procedure", label: "Procedure" },
  { key: "last_procedure_status", label: "Procedure status" },
  { key: "open_followups", label: "Open follow-ups" },
  { key: "created_at", label: "Added", hidden: true },
];

const STATUS_STYLE: Record<string, string> = {
  ordered: "bg-amber-100 text-amber-800",
  received: "bg-sky-100 text-sky-800",
  discussed: "bg-teal-100 text-teal-800",
  recommended: "bg-violet-100 text-violet-800",
  booked: "bg-sky-100 text-sky-800",
  done: "bg-teal-100 text-teal-800",
  declined: "bg-slate-200 text-slate-600",
  cancelled: "bg-slate-200 text-slate-600",
};

const date = (s: string | null) => (s ? s.slice(0, 10) : "");
const upper = (s: string | null) => (s ? s.toUpperCase() : "");

function display(row: SheetRow, key: Key): string {
  const v = row[key];
  if (v === null || v === undefined) return "";
  if (key === "last_visit" || key === "created_at") return date(v as string);
  if (key === "last_test" || key === "last_procedure") return upper(v as string);
  return String(v);
}

/** Notion-style patient sheet: search, sort, filter, show/hide columns, inline edit, CSV export. */
export function RecordsSheet({ rows: initial }: { rows: SheetRow[] }) {
  const [rows, setRows] = useState(initial);
  const [q, setQ] = useState("");
  const [sort, setSort] = useState<{ key: Key; dir: 1 | -1 }>({ key: "created_at", dir: -1 });
  const [hidden, setHidden] = useState<Set<Key>>(() => new Set(COLUMNS.filter((c) => c.hidden).map((c) => c.key)));
  const [showCols, setShowCols] = useState(false);
  const [onlyFollowups, setOnlyFollowups] = useState(false);
  const [ref, setRef] = useState("");
  const [procStatus, setProcStatus] = useState("");
  const [editing, setEditing] = useState<{ id: string; key: Key; value: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [pending, start] = useTransition();

  const referrals = useMemo(() => [...new Set(rows.map((r) => r.referral_source).filter(Boolean))].sort() as string[], [rows]);
  const cols = COLUMNS.filter((c) => !hidden.has(c.key));

  const view = useMemo(() => {
    const s = q.trim().toLowerCase();
    const out = rows.filter(
      (r) =>
        (!s || [r.full_name, r.clinic_patient_id, r.phone, r.referral_source, r.referring_doctor_name].some((v) => v?.toLowerCase().includes(s))) &&
        (!onlyFollowups || r.open_followups > 0) &&
        (!ref || r.referral_source === ref) &&
        (!procStatus || r.last_procedure_status === procStatus),
    );
    return out.sort((a, b) => {
      const x = a[sort.key], y = b[sort.key];
      if (x === y) return 0;
      if (x === null || x === undefined || x === "") return 1;
      if (y === null || y === undefined || y === "") return -1;
      return (typeof x === "number" && typeof y === "number" ? x - y : String(x).localeCompare(String(y))) * sort.dir;
    });
  }, [rows, q, sort, onlyFollowups, ref, procStatus]);

  function save() {
    if (!editing) return;
    const { id, key, value } = editing;
    const before = rows.find((r) => r.id === id);
    setEditing(null);
    if (!before || String(before[key] ?? "") === value) return;
    setRows((rs) => rs.map((r) => (r.id === id ? { ...r, [key]: key === "age_years" ? (value ? Number(value) : null) : value || null } : r)));
    start(async () => {
      const res = await updatePatientField({ id, field: key as "phone", value });
      if (!res.ok) {
        setError(res.error);
        setRows((rs) => rs.map((r) => (r.id === id ? before : r))); // roll back
      } else setError(null);
    });
  }

  async function exportCsv() {
    setExporting(true);
    setError(null);
    try {
      const res = await fetch("/api/export/patients", { method: "POST" });
      if (!res.ok) throw new Error();
      const url = URL.createObjectURL(await res.blob());
      const a = document.createElement("a");
      a.href = url;
      a.download = `patients-${new Date().toISOString().slice(0, 10)}.csv`;
      a.click();
      URL.revokeObjectURL(url);
    } catch {
      setError("Export failed. Please try again.");
    } finally {
      setExporting(false);
    }
  }

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative min-w-56 flex-1">
          <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input className="input pl-9" placeholder="Search name, UHID, phone, referral, doctor" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
        <select className="input w-auto" value={ref} onChange={(e) => setRef(e.target.value)} aria-label="Referral source">
          <option value="">All referrals</option>
          {referrals.map((r) => <option key={r}>{r}</option>)}
        </select>
        <select className="input w-auto" value={procStatus} onChange={(e) => setProcStatus(e.target.value)} aria-label="Procedure status">
          <option value="">Any procedure status</option>
          {["recommended", "booked", "done", "declined", "cancelled"].map((s) => <option key={s}>{s}</option>)}
        </select>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={onlyFollowups} onChange={(e) => setOnlyFollowups(e.target.checked)} /> Open follow-ups
        </label>
        <div className="relative">
          <button className="btn-ghost" onClick={() => setShowCols((s) => !s)}><Columns3 size={16} /> Columns</button>
          {showCols && (
            <div className="absolute right-0 z-20 mt-1 w-56 rounded-xl border border-slate-200 bg-white p-2 shadow-lg">
              {COLUMNS.filter((c) => c.key !== "full_name").map((c) => (
                <label key={c.key} className="flex items-center gap-2 rounded px-2 py-1 text-sm hover:bg-slate-50">
                  <input
                    type="checkbox"
                    checked={!hidden.has(c.key)}
                    onChange={() => setHidden((h) => { const n = new Set(h); if (n.has(c.key)) n.delete(c.key); else n.add(c.key); return n; })}
                  />
                  {c.label}
                </label>
              ))}
            </div>
          )}
        </div>
        <button className="btn-ghost" onClick={exportCsv} disabled={exporting}><Download size={16} /> {exporting ? "Exporting…" : "Export CSV"}</button>
      </div>

      {error && <p className="text-sm text-red-600">{error}</p>}

      <div className="overflow-auto rounded-xl border border-slate-200 bg-white" style={{ maxHeight: "70dvh" }}>
        <table className="w-full border-collapse text-sm">
          <thead className="sticky top-0 z-10 bg-slate-50 text-left text-xs uppercase tracking-wide text-slate-500">
            <tr>
              {cols.map((c) => (
                <th key={c.key} className={`whitespace-nowrap border-b border-slate-200 px-3 py-2 font-medium ${c.width ?? ""}`}>
                  <button
                    className="flex items-center gap-1 hover:text-slate-900"
                    onClick={() => setSort((s) => ({ key: c.key, dir: s.key === c.key ? (s.dir === 1 ? -1 : 1) : 1 }))}
                  >
                    {c.label}
                    {sort.key === c.key && (sort.dir === 1 ? <ArrowUp size={12} /> : <ArrowDown size={12} />)}
                  </button>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {view.map((r) => (
              <tr key={r.id} className="hover:bg-slate-50/70">
                {cols.map((c) => {
                  const isEditing = editing?.id === r.id && editing.key === c.key;
                  const text = display(r, c.key);
                  return (
                    <td
                      key={c.key}
                      className={`whitespace-nowrap border-b border-slate-100 px-3 py-1.5 align-middle ${c.editor ? "cursor-text" : ""} ${c.width ?? ""}`}
                      onClick={() => c.editor && !isEditing && setEditing({ id: r.id, key: c.key, value: String(r[c.key] ?? "") })}
                    >
                      {isEditing ? (
                        c.editor === "sex" ? (
                          <select
                            autoFocus
                            className="input py-1"
                            value={editing.value}
                            onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                            onBlur={save}
                          >
                            <option value="">—</option><option>M</option><option>F</option><option value="O">Other</option>
                          </select>
                        ) : (
                          <input
                            autoFocus
                            className="input py-1"
                            inputMode={c.editor === "number" ? "numeric" : undefined}
                            value={editing.value}
                            onChange={(e) => setEditing({ ...editing, value: e.target.value })}
                            onBlur={save}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") save();
                              if (e.key === "Escape") setEditing(null);
                            }}
                          />
                        )
                      ) : c.key === "full_name" ? (
                        <span className="flex items-center gap-2 font-medium">
                          {text}
                          <Link href={`/patients/${r.id}`} onClick={(e) => e.stopPropagation()} className="text-slate-400 hover:text-brand" aria-label="Open patient">
                            <ExternalLink size={14} />
                          </Link>
                        </span>
                      ) : c.key.endsWith("status") && text ? (
                        <span className={`chip ${STATUS_STYLE[text] ?? "bg-slate-100 text-slate-700"}`}>{text}</span>
                      ) : c.key === "open_followups" ? (
                        r.open_followups > 0 ? <span className="chip bg-amber-100 text-amber-800">{r.open_followups}</span> : <span className="text-slate-300">0</span>
                      ) : (
                        <span className={text ? "" : "text-slate-300"}>{text || (c.editor ? "—" : "")}</span>
                      )}
                    </td>
                  );
                })}
              </tr>
            ))}
            {view.length === 0 && (
              <tr><td colSpan={cols.length} className="px-3 py-8 text-center text-slate-500">{rows.length ? "No patients match these filters." : "No patients yet — capture a sticker or add one on the Patients page."}</td></tr>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-slate-500">
        {view.length} of {rows.length} patient{rows.length === 1 ? "" : "s"}{pending ? " · saving…" : ""}
      </p>
    </div>
  );
}
