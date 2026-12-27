import { requireContext } from "@/lib/tenant";
import { geminiConfigured } from "@/lib/gemini";
import { sheetsConfigured } from "@/lib/sheets";
import { CaptureFlow } from "./capture-flow";

export const metadata = { title: "Capture" };

export default async function CapturePage() {
  const ctx = await requireContext();
  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-2xl font-semibold">Photo capture &amp; triage</h1>
        <p className="text-sm text-slate-500">
          Snap or upload a registration sticker, referral letter, handwritten note, blood / X-ray / MRI / CT report, or the scan image itself (photo or PDF). AI drafts the details; you confirm before anything is saved.
        </p>
      </div>
      <CaptureFlow
        aiEnabled={geminiConfigured()}
        sheetsActive={ctx.settings.sheets_enabled && Boolean(ctx.settings.sheet_id) && sheetsConfigured()}
      />
    </div>
  );
}
