"use client";
import { useState, useTransition } from "react";
import { patientAction } from "../../actions";

export function PatientActions({ patientId }: { patientId: string }) {
  const [pending, start] = useTransition();
  const [msg, setMsg] = useState<string | null>(null);
  const [orderKind, setOrderKind] = useState("mri");
  const [region, setRegion] = useState("");
  const [procKind, setProcKind] = useState("prp");
  const [procStatus, setProcStatus] = useState("recommended");
  const [bookedFor, setBookedFor] = useState("");

  const run = (input: Parameters<typeof patientAction>[0], ok: string) =>
    start(async () => {
      const r = await patientAction(input);
      setMsg(r.ok ? ok : r.error);
    });

  return (
    <div className={`card grid gap-4 md:grid-cols-3 ${pending ? "opacity-60" : ""}`}>
      <div className="space-y-2">
        <span className="label">Log visit today</span>
        <div className="flex flex-wrap gap-2">
          {(["new", "follow_up", "review", "procedure"] as const).map((t) => (
            <button key={t} className="btn-ghost text-xs" onClick={() => run({ op: "visit", patient_id: patientId, visit_type: t }, "Visit logged.")}>
              {t.replace("_", "-")}
            </button>
          ))}
        </div>
      </div>
      <div className="space-y-2">
        <span className="label">Order test (starts overdue tracking)</span>
        <div className="flex gap-2">
          <select className="input" value={orderKind} onChange={(e) => setOrderKind(e.target.value)}>
            <option value="blood">Blood</option><option value="xray">X-ray</option><option value="mri">MRI</option><option value="ct">CT</option><option value="usg">USG</option>
          </select>
          <input className="input" placeholder="Region" value={region} onChange={(e) => setRegion(e.target.value)} />
        </div>
        <button className="btn-ghost w-full text-xs" onClick={() => run({ op: "order", patient_id: patientId, kind: orderKind as "mri", body_region: region }, "Test ordered.")}>Order</button>
      </div>
      <div className="space-y-2">
        <span className="label">Procedure</span>
        <div className="flex gap-2">
          <select className="input" value={procKind} onChange={(e) => setProcKind(e.target.value)}>
            <option value="prp">PRP</option><option value="biologic">Biologic</option><option value="surgery">Surgery</option><option value="injection">Injection</option><option value="physio">Physio</option>
          </select>
          <select className="input" value={procStatus} onChange={(e) => setProcStatus(e.target.value)}>
            <option value="recommended">Recommended</option><option value="booked">Booked</option><option value="done">Done</option>
          </select>
        </div>
        {procStatus === "booked" && <input type="datetime-local" className="input" value={bookedFor} onChange={(e) => setBookedFor(e.target.value)} />}
        <button
          className="btn-ghost w-full text-xs"
          onClick={() => run({ op: "procedure", patient_id: patientId, kind: procKind as "prp", status: procStatus as "booked", body_region: region, booked_for: bookedFor || undefined }, "Procedure added.")}
        >
          Add
        </button>
      </div>
      {msg && <p className="text-sm text-slate-600 md:col-span-3">{msg}</p>}
    </div>
  );
}

export function DiagnosticStatus({ patientId, id, status }: { patientId: string; id: string; status: string }) {
  const [pending, start] = useTransition();
  return (
    <select
      className="input w-auto py-1 text-xs"
      disabled={pending}
      defaultValue={status}
      onChange={(e) => start(async () => { await patientAction({ op: "diagnostic_status", patient_id: patientId, id, status: e.target.value as "received" }); })}
    >
      <option value="ordered">Ordered</option><option value="received">Received</option><option value="discussed">Discussed</option>
    </select>
  );
}

export function ProcedureStatus({ patientId, id, status }: { patientId: string; id: string; status: string }) {
  const [pending, start] = useTransition();
  return (
    <select
      className="input w-auto py-1 text-xs"
      disabled={pending}
      defaultValue={status}
      onChange={(e) => start(async () => { await patientAction({ op: "procedure_status", patient_id: patientId, id, status: e.target.value as "booked" }); })}
    >
      {["recommended", "booked", "done", "declined", "cancelled"].map((s) => <option key={s} value={s}>{s}</option>)}
    </select>
  );
}
