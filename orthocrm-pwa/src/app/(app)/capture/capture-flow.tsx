"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Camera, ImagePlus, Loader2, Plus, Trash2, AlertTriangle, CheckCircle2, FileText } from "lucide-react";
import { DOC_TYPES, DOC_TYPE_LABEL, REPORT_TYPES, SCAN_IMAGE_TYPES, type Extraction } from "@/lib/vision/schema";
import { discardCapture, saveCapture } from "../actions";

type Candidate = { id: string; full_name: string; clinic_patient_id: string | null; phone: string | null; age_years: number | null; sex: string | null };
type Stage = "pick" | "extracting" | "review" | "saving" | "done";

/** Downscale on-device: smaller upload, lower AI cost, EXIF/GPS stripped by canvas re-encode. */
async function downscale(file: File, max = 2000): Promise<Blob> {
  if (!/^image\/(jpeg|png|webp)$/.test(file.type)) return file; // HEIC etc: send as-is
  try {
    const bmp = await createImageBitmap(file);
    const scale = Math.min(1, max / Math.max(bmp.width, bmp.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(bmp.width * scale);
    canvas.height = Math.round(bmp.height * scale);
    canvas.getContext("2d")!.drawImage(bmp, 0, 0, canvas.width, canvas.height);
    return await new Promise((res) => canvas.toBlob((b) => res(b ?? file), "image/jpeg", 0.85));
  } catch {
    return file;
  }
}

export function CaptureFlow({ aiEnabled, sheetsActive }: { aiEnabled: boolean; sheetsActive: boolean }) {
  const camRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [stage, setStage] = useState<Stage>("pick");
  const [preview, setPreview] = useState<string | null>(null);
  const [isPdf, setIsPdf] = useState(false);
  const [showReferrer, setShowReferrer] = useState(false);
  const [captureId, setCaptureId] = useState<string | null>(null);
  const [x, setX] = useState<Extraction | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [candidates, setCandidates] = useState<Candidate[]>([]);
  const [patientMode, setPatientMode] = useState<"new" | "existing">("new");
  const [existingId, setExistingId] = useState<string | null>(null);
  const [visitType, setVisitType] = useState<"none" | "new" | "follow_up" | "procedure" | "review">("none");
  const [orderedTests, setOrderedTests] = useState<string[]>([]);
  const [syncSheets, setSyncSheets] = useState(true);
  const [result, setResult] = useState<{ patientId: string; sheets: string } | null>(null);

  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview); }, [preview]);

  async function onFile(f: File | undefined) {
    if (!f) return;
    setError(null);
    setPreview(URL.createObjectURL(f));
    setIsPdf(f.type === "application/pdf");
    setStage("extracting");
    try {
      const blob = await downscale(f);
      const fd = new FormData();
      fd.append("file", blob, blob.type === "application/pdf" ? "document.pdf" : "photo" + (blob.type === "image/jpeg" ? ".jpg" : ""));
      const res = await fetch("/api/vision/extract", { method: "POST", body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || "Upload failed");
      setCaptureId(data.captureId);
      setX(data.extraction);
      setShowReferrer(Boolean(data.extraction.referring_doctor?.name));
      setVisitType(data.extraction.doc_type === "registration_sticker" ? "new" : "none");
      setStage("review");
      void findPatients(data.extraction);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Upload failed");
      setStage("pick");
    }
  }

  async function findPatients(e: Extraction, q?: string) {
    const res = await fetch("/api/patients/search", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ q: q ?? e.patient.full_name ?? "", clinic_patient_id: q ? "" : e.patient.clinic_patient_id ?? "" }),
    });
    if (!res.ok) return;
    const { patients } = (await res.json()) as { patients: Candidate[] };
    setCandidates(patients);
    const exact = patients.find((p) => e.patient.clinic_patient_id && p.clinic_patient_id === e.patient.clinic_patient_id);
    if (exact && !q) {
      setPatientMode("existing");
      setExistingId(exact.id);
    }
  }

  function upd(path: (d: Extraction) => void) {
    setX((prev) => {
      if (!prev) return prev;
      const next = structuredClone(prev);
      path(next);
      return next;
    });
  }

  async function save() {
    if (!x || !captureId) return;
    setStage("saving");
    setError(null);
    const r = await saveCapture({
      capture_id: captureId,
      extraction: x,
      patient_mode: patientMode,
      existing_patient_id: existingId,
      visit_type: visitType,
      ordered_tests: orderedTests as ("blood" | "xray" | "mri" | "ct" | "usg")[],
      sync_to_sheets: syncSheets,
    });
    if (r.ok) {
      setResult(r.data!);
      setStage("done");
    } else {
      setError(r.error + (r.ref ? ` (ref ${r.ref})` : ""));
      setStage("review");
    }
  }

  function reset() {
    setStage("pick");
    setPreview(null);
    setCaptureId(null);
    setX(null);
    setCandidates([]);
    setPatientMode("new");
    setExistingId(null);
    setOrderedTests([]);
    setResult(null);
    setError(null);
  }

  if (stage === "pick" || stage === "extracting") {
    return (
      <div className="card space-y-4">
        {!aiEnabled && (
          <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            AI extraction is not configured (GEMINI_API_KEY). Photos will be stored and you can enter details manually.
          </p>
        )}
        {stage === "extracting" ? (
          <div className="flex flex-col items-center gap-3 py-10 text-slate-600">
            {preview && (isPdf ? <FileText size={48} className="text-slate-400" /> : <img src={preview} alt="" className="max-h-60 rounded-lg object-contain" />)}
            <Loader2 className="animate-spin" /> Reading document…
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2">
            <button onClick={() => camRef.current?.click()} className="btn-primary py-8 text-base">
              <Camera /> Take photo
            </button>
            <button onClick={() => fileRef.current?.click()} className="btn-ghost py-8 text-base">
              <ImagePlus /> Upload image or PDF
            </button>
          </div>
        )}
        <input ref={camRef} type="file" accept="image/*" capture="environment" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf" hidden onChange={(e) => onFile(e.target.files?.[0])} />
        {error && <p className="text-sm text-red-600">{error}</p>}
      </div>
    );
  }

  if (stage === "done" && result) {
    return (
      <div className="card space-y-4 text-center">
        <CheckCircle2 className="mx-auto text-teal-600" size={40} />
        <p className="font-medium">Saved to the patient record.</p>
        {result.sheets === "ok" && <p className="text-sm text-slate-500">Row added to your Google Sheet.</p>}
        {result.sheets === "failed" && <p className="text-sm text-amber-700">Saved, but the Google Sheet sync failed — check Settings.</p>}
        <div className="flex justify-center gap-2">
          <Link href={`/patients/${result.patientId}`} className="btn-ghost">Open patient</Link>
          {x?.report.modality === "mri" && (
            <Link href={`/care-planner?patient=${result.patientId}`} className="btn-ghost">Plan care</Link>
          )}
          <button onClick={reset} className="btn-primary">Capture another</button>
        </div>
      </div>
    );
  }

  if (!x) return null;
  const isScan = SCAN_IMAGE_TYPES.includes(x.doc_type);
  const isReport = REPORT_TYPES.includes(x.doc_type) || isScan;

  return (
    <div className="grid gap-4 lg:grid-cols-[320px_1fr]">
      <div className="space-y-3">
        {preview && (isPdf ? (
          <object data={preview} type="application/pdf" className="h-[70dvh] w-full rounded-xl border border-slate-200 bg-white lg:sticky lg:top-4">
            <a href={preview} target="_blank" rel="noreferrer" className="btn-ghost w-full"><FileText size={16} /> Open the PDF</a>
          </object>
        ) : (
          <img src={preview} alt="Captured document" className="w-full rounded-xl border border-slate-200 bg-white object-contain lg:sticky lg:top-4" />
        ))}
      </div>

      <div className="space-y-4">
        {x.warnings.length > 0 && (
          <div className="flex gap-2 rounded-lg bg-amber-50 p-3 text-sm text-amber-800">
            <AlertTriangle size={18} className="shrink-0" />
            <ul className="list-disc pl-4">{x.warnings.map((w, i) => <li key={i}>{w}</li>)}</ul>
          </div>
        )}

        <section className="card grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">Document type</label>
            <select className="input" value={x.doc_type} onChange={(e) => upd((d) => { d.doc_type = e.target.value as Extraction["doc_type"]; })}>
              {DOC_TYPES.map((t) => <option key={t} value={t}>{DOC_TYPE_LABEL[t]}</option>)}
            </select>
          </div>
          <div className="flex items-end text-sm text-slate-500">AI confidence: {Math.round(x.confidence * 100)}%</div>
        </section>

        <section className="card space-y-3">
          <h2 className="font-semibold">Patient</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Full name" value={x.patient.full_name} onChange={(v) => upd((d) => { d.patient.full_name = v; })} />
            <Field label="Registration / UHID" value={x.patient.clinic_patient_id} onChange={(v) => upd((d) => { d.patient.clinic_patient_id = v; })} />
            <Field label="Phone" value={x.patient.phone} onChange={(v) => upd((d) => { d.patient.phone = v; })} />
            <div className="grid grid-cols-2 gap-2">
              <Field label="Age" value={x.patient.age_years?.toString() ?? null} onChange={(v) => upd((d) => { d.patient.age_years = v && /^\d+$/.test(v) ? Number(v) : null; })} />
              <div>
                <label className="label">Sex</label>
                <select className="input" value={x.patient.sex ?? ""} onChange={(e) => upd((d) => { d.patient.sex = (e.target.value || null) as Extraction["patient"]["sex"]; })}>
                  <option value="">—</option><option value="M">M</option><option value="F">F</option><option value="O">Other</option>
                </select>
              </div>
            </div>
            <Field label="Referral source" value={x.patient.referral_source} onChange={(v) => upd((d) => { d.patient.referral_source = v; })} />
          </div>

          <div className="rounded-lg bg-slate-50 p-3 space-y-2">
            <div className="flex gap-4 text-sm">
              <label className="flex items-center gap-2"><input type="radio" checked={patientMode === "new"} onChange={() => setPatientMode("new")} /> New patient</label>
              <label className="flex items-center gap-2"><input type="radio" checked={patientMode === "existing"} onChange={() => setPatientMode("existing")} /> Existing patient</label>
            </div>
            {patientMode === "existing" && (
              <div className="space-y-2">
                <input className="input" placeholder="Search name, UHID or phone" onChange={(e) => e.target.value.length >= 2 && findPatients(x, e.target.value)} />
                {candidates.length === 0 && <p className="text-xs text-slate-500">No matches yet.</p>}
                <ul className="divide-y divide-slate-200 rounded-lg border border-slate-200 bg-white">
                  {candidates.map((c) => (
                    <li key={c.id}>
                      <label className="flex cursor-pointer items-center gap-3 px-3 py-2 text-sm">
                        <input type="radio" name="existing" checked={existingId === c.id} onChange={() => setExistingId(c.id)} />
                        <span className="font-medium">{c.full_name}</span>
                        <span className="text-slate-500">{[c.clinic_patient_id, c.age_years && `${c.age_years}y`, c.sex].filter(Boolean).join(" · ")}</span>
                      </label>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        </section>

        {(isReport || x.doc_type === "other") && (
          <section className="card space-y-3">
            <h2 className="font-semibold">Report</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="label">Modality</label>
                <select className="input" value={x.report.modality ?? ""} onChange={(e) => upd((d) => { d.report.modality = (e.target.value || null) as Extraction["report"]["modality"]; })}>
                  <option value="">—</option>
                  {["blood", "xray", "mri", "ct", "usg", "other"].map((m) => <option key={m} value={m}>{m.toUpperCase()}</option>)}
                </select>
              </div>
              <Field label="Body region" value={x.report.body_region} onChange={(v) => upd((d) => { d.report.body_region = v; })} />
              <div>
                <label className="label">Side</label>
                <select className="input" value={x.report.laterality ?? ""} onChange={(e) => upd((d) => { d.report.laterality = (e.target.value || null) as Extraction["report"]["laterality"]; })}>
                  <option value="">—</option><option value="left">Left</option><option value="right">Right</option><option value="bilateral">Bilateral</option><option value="na">N/A</option>
                </select>
              </div>
              <Field label="Report date (YYYY-MM-DD)" value={x.report.report_date} onChange={(v) => upd((d) => { d.report.report_date = v && /^\d{4}-\d{2}-\d{2}$/.test(v) ? v : d.report.report_date; })} />
              <Field label="Lab / centre" value={x.report.facility} onChange={(v) => upd((d) => { d.report.facility = v; })} />
            </div>

            {(x.doc_type === "blood_report" || x.blood_results.length > 0) && (
              <div className="space-y-2">
                <h3 className="text-sm font-medium">Blood results</h3>
                <div className="overflow-x-auto">
                  <table className="w-full text-sm">
                    <thead className="text-left text-xs text-slate-500"><tr><th>Test</th><th>Value</th><th>Unit</th><th>Ref. range</th><th>Flag</th><th /></tr></thead>
                    <tbody>
                      {x.blood_results.map((b, i) => (
                        <tr key={i} className={b.flag === "high" || b.flag === "low" || b.flag === "critical" ? "bg-red-50" : ""}>
                          <td><input className="input py-1" value={b.test} onChange={(e) => upd((d) => { d.blood_results[i].test = e.target.value; })} /></td>
                          <td><input className="input py-1 w-20" value={b.value} onChange={(e) => upd((d) => { d.blood_results[i].value = e.target.value; })} /></td>
                          <td><input className="input py-1 w-20" value={b.unit ?? ""} onChange={(e) => upd((d) => { d.blood_results[i].unit = e.target.value || null; })} /></td>
                          <td><input className="input py-1 w-28" value={b.reference_range ?? ""} onChange={(e) => upd((d) => { d.blood_results[i].reference_range = e.target.value || null; })} /></td>
                          <td>
                            <select className="input py-1" value={b.flag} onChange={(e) => upd((d) => { d.blood_results[i].flag = e.target.value as typeof b.flag; })}>
                              {["normal", "high", "low", "critical", "unknown"].map((f) => <option key={f}>{f}</option>)}
                            </select>
                          </td>
                          <td><button aria-label="Remove row" className="p-1 text-slate-400" onClick={() => upd((d) => { d.blood_results.splice(i, 1); })}><Trash2 size={16} /></button></td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
                <button className="btn-ghost text-xs" onClick={() => upd((d) => { d.blood_results.push({ test: "", value: "", unit: null, reference_range: null, flag: "unknown" }); })}><Plus size={14} /> Add row</button>
              </div>
            )}

            {isScan && (
              <p className="rounded-lg bg-slate-50 p-3 text-sm text-slate-600">
                Scan image: patient and study details are read from the text on the image. The AI does not interpret the scan itself; capture the written report separately when it arrives.
              </p>
            )}

            {!isScan && (x.doc_type === "mri_report" || x.doc_type === "xray_report" || x.doc_type === "ct_report" || x.imaging_findings.length > 0) && (
              <div className="space-y-2">
                <h3 className="text-sm font-medium">Imaging findings</h3>
                {x.imaging_findings.map((f, i) => (
                  <div key={i} className="grid gap-2 rounded-lg border border-slate-200 p-2 sm:grid-cols-[1fr_2fr_120px_120px_auto]">
                    <input className="input py-1" placeholder="Structure" value={f.structure} onChange={(e) => upd((d) => { d.imaging_findings[i].structure = e.target.value; })} />
                    <input className="input py-1" placeholder="Finding" value={f.finding} onChange={(e) => upd((d) => { d.imaging_findings[i].finding = e.target.value; })} />
                    <input className="input py-1" placeholder="Grade" value={f.grade ?? ""} onChange={(e) => upd((d) => { d.imaging_findings[i].grade = e.target.value || null; })} />
                    <select className="input py-1" value={f.severity} onChange={(e) => upd((d) => { d.imaging_findings[i].severity = e.target.value as typeof f.severity; })}>
                      {["mild", "moderate", "severe", "unknown"].map((s) => <option key={s}>{s}</option>)}
                    </select>
                    <button aria-label="Remove finding" className="p-1 text-slate-400" onClick={() => upd((d) => { d.imaging_findings.splice(i, 1); })}><Trash2 size={16} /></button>
                  </div>
                ))}
                <button className="btn-ghost text-xs" onClick={() => upd((d) => { d.imaging_findings.push({ structure: "", finding: "", grade: null, severity: "unknown" }); })}><Plus size={14} /> Add finding</button>
              </div>
            )}

            {!isScan && (
              <div>
                <label className="label">Impression</label>
                <textarea className="input min-h-20" value={x.impression ?? ""} onChange={(e) => upd((d) => { d.impression = e.target.value || null; })} />
              </div>
            )}
          </section>
        )}

        <section className="card space-y-3">
          <label className="flex items-center gap-2 font-semibold">
            <input type="checkbox" checked={showReferrer} onChange={(e) => setShowReferrer(e.target.checked)} />
            Referred by another doctor
          </label>
          {showReferrer && (
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Referring doctor" value={x.referring_doctor.name} onChange={(v) => upd((d) => { d.referring_doctor.name = v; })} />
              <Field label="Their hospital / clinic" value={x.referring_doctor.clinic} onChange={(v) => upd((d) => { d.referring_doctor.clinic = v; })} />
              <Field label="Their phone" value={x.referring_doctor.phone} onChange={(v) => upd((d) => { d.referring_doctor.phone = v; })} />
              <Field label="Specialty" value={x.referring_doctor.specialty} onChange={(v) => upd((d) => { d.referring_doctor.specialty = v; })} />
              <div className="sm:col-span-2">
                <label className="label">Reason for referral / notes</label>
                <textarea className="input min-h-16" value={x.referring_doctor.reason ?? ""} onChange={(e) => upd((d) => { d.referring_doctor.reason = e.target.value || null; })} />
              </div>
            </div>
          )}
        </section>

        {(x.doc_type === "handwritten_note" || x.doc_type === "referral_letter") && (
          <section className="card space-y-3">
            <h2 className="font-semibold">{x.doc_type === "referral_letter" ? "Letter text" : "Note"}</h2>
            <textarea className="input min-h-28" value={x.handwritten_text ?? ""} onChange={(e) => upd((d) => { d.handwritten_text = e.target.value || null; })} />
            <div>
              <span className="label">Tests ordered (starts overdue tracking)</span>
              <div className="flex flex-wrap gap-3 text-sm">
                {(["blood", "xray", "mri", "ct", "usg"] as const).map((t) => (
                  <label key={t} className="flex items-center gap-1.5">
                    <input type="checkbox" checked={orderedTests.includes(t)} onChange={(e) => setOrderedTests((o) => (e.target.checked ? [...o, t] : o.filter((z) => z !== t)))} />
                    {t === "xray" ? "X-ray" : t.toUpperCase()}
                  </label>
                ))}
              </div>
            </div>
          </section>
        )}

        <section className="card grid gap-3 sm:grid-cols-2">
          <div>
            <label className="label">Log today&apos;s visit (footfall)</label>
            <select className="input" value={visitType} onChange={(e) => setVisitType(e.target.value as typeof visitType)}>
              <option value="none">Don&apos;t log a visit</option>
              <option value="new">New consultation</option>
              <option value="follow_up">Follow-up</option>
              <option value="review">Report review</option>
              <option value="procedure">Procedure</option>
            </select>
          </div>
          {sheetsActive && (
            <label className="flex items-end gap-2 text-sm">
              <input type="checkbox" checked={syncSheets} onChange={(e) => setSyncSheets(e.target.checked)} /> Also add a row to Google Sheet
            </label>
          )}
        </section>

        {error && <p className="text-sm text-red-600">{error}</p>}
        <div className="flex flex-wrap justify-end gap-2">
          <button
            className="btn-ghost"
            onClick={async () => {
              if (captureId) await discardCapture(captureId);
              reset();
            }}
          >
            Discard
          </button>
          <button className="btn-primary" disabled={stage === "saving" || (patientMode === "existing" && !existingId)} onClick={save}>
            {stage === "saving" ? <Loader2 className="animate-spin" size={16} /> : null} Confirm &amp; save
          </button>
        </div>
      </div>
    </div>
  );
}

function Field({ label, value, onChange }: { label: string; value: string | null; onChange: (v: string | null) => void }) {
  return (
    <div>
      <label className="label">{label}</label>
      <input className="input" value={value ?? ""} onChange={(e) => onChange(e.target.value || null)} />
    </div>
  );
}
