import { z } from "zod";
import type { Pathway } from "@/lib/types";

/**
 * MRI-to-Care Planner — deterministic clinical DECISION SUPPORT.
 *
 * It ranks three pathways (Conservative/Rehab, PRP/Biologics, Surgical
 * evaluation) from MRI findings + clinical context and explains why. It never
 * produces an order: every plan stays a draft until a clinician signs off
 * (enforced in the database, see care_plan_guard()).
 *
 * The keyword lexicon is intentionally conservative and transparent so a
 * clinician can see exactly which phrase triggered which signal.
 */

export const ClinicalContextSchema = z.object({
  body_region: z.string().trim().max(100).optional().default(""),
  age_years: z.coerce.number().int().min(0).max(130).optional(),
  symptom_duration_weeks: z.coerce.number().min(0).max(1000).optional(),
  pain_score: z.coerce.number().min(0).max(10).optional(),
  prior_rehab_weeks: z.coerce.number().min(0).max(520).optional().default(0),
  prior_injections: z.coerce.number().int().min(0).max(50).optional().default(0),
  mechanical_symptoms: z.boolean().optional().default(false), // locking, catching, giving way
  neuro_deficit: z.boolean().optional().default(false),       // weakness, numbness in a distribution
  recent_trauma: z.boolean().optional().default(false),
  activity_goal: z.enum(["sedentary", "recreational", "athlete"]).optional().default("recreational"),
  red_flags: z
    .object({
      fever_or_infection: z.boolean().default(false),
      unexplained_weight_loss: z.boolean().default(false),
      cancer_history: z.boolean().default(false),
      night_pain_unrelenting: z.boolean().default(false),
      bladder_bowel_change: z.boolean().default(false),
      progressive_weakness: z.boolean().default(false),
    })
    .partial()
    .optional()
    .default({}),
  on_anticoagulants: z.boolean().optional().default(false),
  diabetes: z.boolean().optional().default(false),
  platelet_count: z.coerce.number().min(0).max(2000).optional(), // x10^3/µL, from blood report
  hemoglobin: z.coerce.number().min(0).max(25).optional(),       // g/dL
});
export type ClinicalContext = z.infer<typeof ClinicalContextSchema>;

export type Finding = { structure: string; finding: string; grade?: string | null; severity?: string | null };

export type Fit = "strong" | "possible" | "less_likely";
export type PathwayOption = {
  pathway: Pathway;
  label: string;
  fit: Fit;
  score: number;
  rationale: string[];
  considerations: string[];
  next_steps: string[];
  ai_notes?: string;
};
export type CarePlanSuggestion = {
  options: PathwayOption[]; // sorted best-first
  red_flags: string[];
  contraindication_checks: string[];
  matched_terms: { term: string; signal: Pathway }[];
  disclaimer: string;
};

export const PATHWAY_LABEL: Record<Pathway, string> = {
  conservative: "Conservative / Rehab",
  prp_biologics: "PRP / Biologics series",
  surgical_eval: "Surgical evaluation",
};

export const DISCLAIMER =
  "Clinical decision support only. Suggestions are not medical orders; the treating clinician must review the images, examine the patient, and sign off.";

type Rule = { re: RegExp; label: string; weight: number };

const SURGICAL: Rule[] = [
  { re: /full[- ]thickness/, label: "full-thickness tear", weight: 3 },
  { re: /complete (tear|rupture)|completely torn|ruptured?/, label: "complete tear / rupture", weight: 3 },
  { re: /retract(ed|ion)/, label: "tendon retraction", weight: 2 },
  { re: /bucket[- ]handle/, label: "bucket-handle meniscal tear", weight: 3 },
  { re: /displaced (tear|fragment|flap)|flipped fragment/, label: "displaced fragment", weight: 3 },
  { re: /loose bod(y|ies)/, label: "loose body", weight: 2 },
  { re: /fracture/, label: "fracture", weight: 2 },
  { re: /\b(acl|anterior cruciate)\b[^.]*\b(complete|full[- ]thickness|rupture|torn)\b/, label: "ACL rupture", weight: 3 },
  { re: /grade (iv|4) (chondral|cartilage)|outerbridge (iv|4)|full[- ]thickness (chondral|cartilage)/, label: "grade IV cartilage loss", weight: 2 },
  { re: /\bkl ?(grade )?4\b|kellgren[- ]lawrence (grade )?(iv|4)|bone[- ]on[- ]bone|end[- ]stage/, label: "end-stage osteoarthritis", weight: 3 },
  { re: /cord compression|myelopathy|cauda equina/, label: "neural compression", weight: 4 },
  { re: /severe (canal |foraminal )?stenosis/, label: "severe stenosis", weight: 2 },
  { re: /(avascular necrosis|\bavn\b|osteonecrosis)[^.]*(collapse|crescent)/, label: "AVN with collapse", weight: 3 },
];

const BIOLOGIC: Rule[] = [
  { re: /partial[- ]thickness|partial tear|partially torn|low[- ]grade tear/, label: "partial-thickness tear", weight: 3 },
  { re: /tendinopathy|tendinosis|tendinitis|tendonitis/, label: "tendinopathy", weight: 3 },
  { re: /(degenerative|horizontal|complex degenerative) (meniscal )?tear|grade (ii|2|iii|3) (signal|meniscal)/, label: "degenerative meniscal tear", weight: 2 },
  { re: /chondromalacia|grade (i|ii|iii|1|2|3) (chondral|cartilage)|outerbridge (i|ii|iii|1|2|3)\b/, label: "early–moderate chondral change", weight: 2 },
  { re: /\bkl ?(grade )?[123]\b|kellgren[- ]lawrence (grade )?(i|ii|iii|[123])\b|(mild|moderate|early) (osteoarthritis|oa|degenerative)/, label: "mild–moderate osteoarthritis", weight: 3 },
  { re: /plantar fasci(itis|osis)|epicondyl(itis|osis)|bursitis|enthesopathy/, label: "enthesopathy / bursitis", weight: 2 },
  { re: /grade (ii|2) (sprain|strain|ligament)/, label: "grade II ligament injury", weight: 2 },
  { re: /(facet|si joint|sacroiliac) (arthropathy|degeneration)|disc (bulge|desiccation)/, label: "degenerative spinal change", weight: 1 },
];

const CONSERVATIVE: Rule[] = [
  { re: /\bmild\b/, label: "mild changes", weight: 1 },
  { re: /(joint )?effusion/, label: "effusion", weight: 1 },
  { re: /contusion|bone bruise|(bone marrow )?o?edema/, label: "contusion / marrow oedema", weight: 1 },
  { re: /grade (i|1) (sprain|strain|ligament)|\bsprain\b|\bstrain\b/, label: "low-grade sprain/strain", weight: 2 },
  { re: /no (evidence of )?(tear|fracture)|intact|unremarkable|within normal limits/, label: "no structural tear", weight: 2 },
];

const NEGATION = /\b(no|without|negative for|absence of|not)\s+(\w+\s+){0,3}$/;

function scan(text: string, rules: Rule[], signal: Pathway, out: { term: string; signal: Pathway }[]) {
  let score = 0;
  const hits: string[] = [];
  for (const rule of rules) {
    const re = new RegExp(rule.re.source, "g");
    let m: RegExpExecArray | null;
    while ((m = re.exec(text))) {
      const before = text.slice(Math.max(0, m.index - 40), m.index);
      // Conservative "no tear" rule is itself a negation phrase — don't negate it.
      if (signal !== "conservative" && NEGATION.test(before)) continue;
      score += rule.weight;
      if (!hits.includes(rule.label)) {
        hits.push(rule.label);
        out.push({ term: rule.label, signal });
      }
      break; // count each rule once
    }
  }
  return { score, hits };
}

export function suggestCarePlan(findings: Finding[], impression: string | null | undefined, rawCtx: unknown): CarePlanSuggestion {
  const ctx = ClinicalContextSchema.parse(rawCtx ?? {});
  const text = [
    ...findings.map((f) => `${f.structure}: ${f.finding} ${f.grade ?? ""}`),
    impression ?? "",
  ]
    .join(". ")
    .toLowerCase();

  const matched: { term: string; signal: Pathway }[] = [];
  const surg = scan(text, SURGICAL, "surgical_eval", matched);
  const bio = scan(text, BIOLOGIC, "prp_biologics", matched);
  const cons = scan(text, CONSERVATIVE, "conservative", matched);

  const r = { conservative: [] as string[], prp_biologics: [] as string[], surgical_eval: [] as string[] };
  let sScore = surg.score;
  let bScore = bio.score;
  let cScore = 1 + cons.score; // first-line default

  if (surg.hits.length) r.surgical_eval.push(`Imaging shows ${surg.hits.join(", ")}.`);
  if (bio.hits.length) r.prp_biologics.push(`Imaging shows ${bio.hits.join(", ")} — a pattern often considered for orthobiologics.`);
  if (cons.hits.length) r.conservative.push(`Imaging shows ${cons.hits.join(", ")}.`);

  const duration = ctx.symptom_duration_weeks;
  if (duration !== undefined && duration < 6 && !ctx.recent_trauma) {
    cScore += 2;
    r.conservative.push(`Symptoms for ${duration} weeks — within a typical first-line rehab window.`);
  }
  if (ctx.prior_rehab_weeks < 6) {
    cScore += 1;
    r.conservative.push(
      ctx.prior_rehab_weeks === 0 ? "No structured rehab trial documented yet." : `Only ${ctx.prior_rehab_weeks} weeks of rehab so far.`,
    );
  } else {
    bScore += 2;
    r.prp_biologics.push(`Persisting symptoms after ${ctx.prior_rehab_weeks} weeks of structured rehab.`);
    if (ctx.prior_rehab_weeks >= 12) {
      sScore += 1;
      r.surgical_eval.push(`Failed ≥12 weeks of conservative care.`);
    }
  }
  if (ctx.prior_injections >= 2) {
    sScore += 1;
    r.surgical_eval.push(`${ctx.prior_injections} prior injections documented.`);
  }
  if (ctx.mechanical_symptoms) {
    sScore += 2;
    r.surgical_eval.push("Mechanical symptoms (locking / catching / giving way).");
  }
  if (ctx.neuro_deficit) {
    sScore += 3;
    r.surgical_eval.push("Neurological deficit reported.");
  }
  if (ctx.pain_score !== undefined && ctx.pain_score >= 7) {
    bScore += 1;
    r.prp_biologics.push(`High pain score (${ctx.pain_score}/10) despite current management.`);
  }
  if (ctx.activity_goal === "athlete") {
    if (surg.hits.length) sScore += 1;
    bScore += 1;
    r.prp_biologics.push("High activity goal (athlete).");
  }
  if (ctx.age_years !== undefined && ctx.age_years >= 70 && surg.hits.some((h) => /osteoarthritis/.test(h))) {
    r.surgical_eval.push(`Age ${ctx.age_years} with end-stage OA — arthroplasty discussion may be relevant.`);
  }

  // Red flags pre-empt routine pathways.
  const rf = ctx.red_flags ?? {};
  const red_flags: string[] = [];
  if (rf.fever_or_infection) red_flags.push("Fever / suspected infection");
  if (rf.unexplained_weight_loss) red_flags.push("Unexplained weight loss");
  if (rf.cancer_history) red_flags.push("History of malignancy");
  if (rf.night_pain_unrelenting) red_flags.push("Unrelenting night pain");
  if (rf.bladder_bowel_change) red_flags.push("Bladder/bowel change (possible cauda equina)");
  if (rf.progressive_weakness) red_flags.push("Progressive weakness");
  if (red_flags.length) {
    sScore += 2;
    r.surgical_eval.push("Red flags present — urgent specialist evaluation before any elective pathway.");
  }

  // PRP / biologics safety checklist for the clinician (verify, not decide).
  const contraindication_checks = [
    "Confirm no active infection at or near the injection site.",
    "Confirm no active malignancy or haematological disorder.",
    "Review NSAID use (typically paused around PRP) and antiplatelet/anticoagulant therapy.",
  ];
  const bioConsiderations: string[] = [];
  if (ctx.platelet_count !== undefined && ctx.platelet_count < 150) {
    bScore -= 2;
    bioConsiderations.push(`Platelet count ${ctx.platelet_count} ×10³/µL is below 150 — review before PRP.`);
  }
  if (ctx.hemoglobin !== undefined && ctx.hemoglobin < 10) {
    bScore -= 1;
    bioConsiderations.push(`Haemoglobin ${ctx.hemoglobin} g/dL is low — review before PRP.`);
  }
  if (ctx.on_anticoagulants) bioConsiderations.push("Patient on anticoagulants — coordinate with prescriber.");
  if (ctx.diabetes) bioConsiderations.push("Diabetes — check glycaemic control; may affect healing and infection risk.");
  if (rf.fever_or_infection || rf.cancer_history) bScore -= 3;

  const options: PathwayOption[] = [
    {
      pathway: "conservative",
      label: PATHWAY_LABEL.conservative,
      score: cScore,
      fit: "possible",
      rationale: r.conservative.length ? r.conservative : ["First-line option for most musculoskeletal presentations."],
      considerations: ["Define a time-boxed trial (e.g. 6–12 weeks) with objective review criteria."],
      next_steps: ["Structured physiotherapy / load management", "Analgesia & activity modification", "Re-assess at review date"],
    },
    {
      pathway: "prp_biologics",
      label: PATHWAY_LABEL.prp_biologics,
      score: bScore,
      fit: "possible",
      rationale: r.prp_biologics.length ? r.prp_biologics : ["No imaging pattern strongly suggesting orthobiologics."],
      considerations: [
        ...bioConsiderations,
        "Evidence varies by indication; discuss expected benefit, number of sessions, cost and alternatives.",
      ],
      next_steps: ["Pre-procedure bloods (CBC)", "Informed consent & cost discussion", "Book PRP/biologics series", "Post-procedure check-ins"],
    },
    {
      pathway: "surgical_eval",
      label: PATHWAY_LABEL.surgical_eval,
      score: sScore,
      fit: "possible",
      rationale: r.surgical_eval.length ? r.surgical_eval : ["No structural finding on imaging that typically needs surgery."],
      considerations: ["Correlate imaging with examination findings before referral."],
      next_steps: ["Surgical consult / second opinion", "Pre-operative work-up if indicated"],
    },
  ];

  options.sort((a, b) => b.score - a.score);
  const top = options[0].score;
  for (const o of options) {
    o.fit = o.score === top && top >= 2 ? "strong" : o.score >= 2 ? "possible" : "less_likely";
  }

  return { options, red_flags, contraindication_checks, matched_terms: matched, disclaimer: DISCLAIMER };
}
