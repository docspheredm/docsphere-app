import "server-only";
import { geminiConfigured, geminiJson } from "@/lib/gemini";
import type { CarePlanSuggestion, ClinicalContext, Finding } from "./rules";

/**
 * Optional: ask Gemini for a short, clinician-facing note per pathway.
 * - Sends DE-IDENTIFIED input only (findings + coded context; no name, phone, IDs, dates).
 * - Cannot change the ranking: the deterministic rules engine stays authoritative.
 */
export function carePlannerAiEnabled() {
  return geminiConfigured() && process.env.CARE_PLANNER_AI === "true";
}

const SCHEMA = {
  type: "OBJECT",
  properties: {
    conservative: { type: "STRING" },
    prp_biologics: { type: "STRING" },
    surgical_eval: { type: "STRING" },
  },
  required: ["conservative", "prp_biologics", "surgical_eval"],
};

const SYSTEM = `You support an orthopaedic clinician who will make the decision. For each of three pathways
(conservative, prp_biologics, surgical_eval) write at most 2 sentences on what in the provided findings and context
supports or argues against it, and what the clinician should verify on examination. Do not give orders, doses,
or a final recommendation. Do not invent findings. Plain clinical English.`;

export async function addAiNotes(s: CarePlanSuggestion, findings: Finding[], impression: string | null, ctx: ClinicalContext) {
  const deidentified = {
    findings: findings.map((f) => ({ structure: f.structure, finding: f.finding, grade: f.grade ?? null })),
    impression,
    context: { ...ctx },
    rules_ranking: s.options.map((o) => ({ pathway: o.pathway, fit: o.fit })),
  };
  const { json } = await geminiJson({
    system: SYSTEM,
    parts: [{ text: JSON.stringify(deidentified) }],
    responseSchema: SCHEMA,
    timeoutMs: 30_000,
  });
  const notes = json as Record<string, unknown>;
  for (const o of s.options) {
    const n = notes?.[o.pathway];
    if (typeof n === "string" && n.trim()) o.ai_notes = n.trim().slice(0, 600);
  }
  return s;
}
