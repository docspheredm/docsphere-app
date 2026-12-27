/**
 * Doctor beta agreement & consent. Bump AGREEMENT_VERSION whenever the text
 * changes materially: every doctor is then asked to read and accept again.
 *
 * NOTE FOR DOCSPHERE: this is a plain-language draft, not legal advice. Have it
 * reviewed (India DPDP Act 2023 & rules; UAE federal health-data and personal-data
 * laws) before doctors enter real patient data.
 */
export const AGREEMENT_VERSION = "1.0";
export const AGREEMENT_DATE = "27 December 2026";

const SUPPORT = process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "the DocSphere support contact given to you";

export type AgreementSection = { heading: string; body: string[] };

export const AGREEMENT_TITLE = "OrthoCRM Beta — Doctor Agreement & Consent";

export const AGREEMENT_SECTIONS: AgreementSection[] = [
  {
    heading: "1. What this is",
    body: [
      "OrthoCRM is a personal clinical assistant for doctors, provided by DocSphere. It helps you capture patient documents, keep track of follow-ups and see how your practice is doing.",
      "You are joining an early (beta) version. It is free during the beta. Features may change, and there may be mistakes or interruptions. We will tell you before the beta ends and before any charges apply.",
      "We'd love your feedback — it decides what we build next.",
    ],
  },
  {
    heading: "2. Your patients' data is yours",
    body: [
      "You decide what patient information to enter and why. For data-protection purposes you are responsible for your patients' data (in India, the \"Data Fiduciary\"); DocSphere processes it only on your behalf and on your instructions.",
      "Before entering a patient's details, photos or reports, make sure you have the patient's consent or another lawful basis under the law that applies to you, and that you follow your professional and confidentiality duties.",
      "We will never sell your patients' data, use it for advertising, or use it to train AI models.",
    ],
  },
  {
    heading: "3. Where the data is kept and who handles it",
    body: [
      "Your workspace is stored in a secure cloud database, as per the Government of India's Digital Personal Data Protection (DPDP) Act and Rules. Each doctor's or clinic's workspace is separated at the database level: other users cannot see your patients.",
      "The app is served by Vercel. When you capture a document, the photo or PDF is sent to Google's Gemini service (paid API) to read the text; under Google's paid-API terms it is not used to train their models.",
      "Optional: if you switch on Google Sheets sync, the rows you choose are copied to your own Google Sheet.",
      "Every change to patient records, every AI extraction and every export is written to an audit log that cannot be edited.",
    ],
  },
  {
    heading: "4. Support access",
    body: [
      "To fix problems and support you during the beta, members of the DocSphere team may need to look at or correct data in your workspace.",
      "We do this only when needed to support you, keep the service working or meet a legal obligation; we look at the minimum needed; and, unless you asked us to fix something, we will tell you when we have accessed your workspace.",
      "Everyone at DocSphere who can access workspaces is bound by confidentiality.",
    ],
  },
  {
    heading: "5. AI drafts and clinical responsibility",
    body: [
      "OrthoCRM is an administrative and decision-support tool. It is not a medical device and does not diagnose or treat.",
      "AI-extracted details are drafts: always check them against the original document before saving. Care-planner options are suggestions to support your own judgement, never orders; nothing is final until you sign it off.",
      "You remain fully responsible for clinical decisions and for any messages you send to patients.",
    ],
  },
  {
    heading: "6. Keeping it safe",
    body: [
      "Keep your login private, use a strong password, and sign out on shared devices. Tell us straight away if you think someone else has used your account.",
      "If we become aware of a breach affecting your workspace, we will tell you promptly so you can meet any duty you have to inform patients or authorities.",
    ],
  },
  {
    heading: "7. Leaving and deleting data",
    body: [
      "You can export your records at any time (Records → Export CSV).",
      "You can ask us to delete your workspace. We will delete it within 30 days, except the audit log and any records we are required by law to keep. When the beta ends we will give you at least 30 days to export before anything is removed.",
    ],
  },
  {
    heading: "8. The beta is provided as-is",
    body: [
      "We work hard to keep OrthoCRM accurate, secure and available, but during the beta we cannot guarantee it will be error-free or always online. Keep your own copies of anything critical.",
      `Questions, feedback or requests: ${SUPPORT}.`,
    ],
  },
];

/** Each must be ticked; stored with the acceptance record. */
export const AGREEMENT_ITEMS = [
  { id: "terms", label: "I have read and agree to the OrthoCRM Beta Doctor Agreement above." },
  {
    id: "patient_consent",
    label: "I will only enter patient information where I have the patient's consent or another lawful basis, and I remain responsible for clinical decisions.",
  },
  { id: "support_access", label: "I allow the DocSphere team to access my workspace to support me and fix problems, as described in section 4." },
] as const;
export type AgreementItemId = (typeof AGREEMENT_ITEMS)[number]["id"];
