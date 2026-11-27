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
          Snap a registration sticker, handwritten note, blood, X-ray or MRI report. AI drafts the data; you review before anything is saved.
        </p>
      </div>
      <CaptureFlow
        aiEnabled={geminiConfigured()}
        sheetsActive={ctx.settings.sheets_enabled && Boolean(ctx.settings.sheet_id) && sheetsConfigured()}
      />
    </div>
  );
}
