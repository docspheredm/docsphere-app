import "server-only";

/**
 * Thin Gemini REST client (generateContent + structured JSON output).
 * - No request/response bodies are ever logged (they contain PHI).
 * - Retries once on transient errors only (429 / 5xx / timeout).
 */
export type GeminiPart = { text: string } | { inlineData: { mimeType: string; data: string } };

export class GeminiError extends Error {
  constructor(public readonly code: string) {
    super(`gemini_${code}`);
  }
}

export function geminiConfigured() {
  return Boolean(process.env.GEMINI_API_KEY);
}

/**
 * Calls Gemini; if the configured model is gone (404 — models get retired), retries once
 * with GEMINI_FALLBACK_MODEL (default: Google's moving "gemini-flash-latest" alias).
 */
export async function geminiJson(opts: Parameters<typeof geminiJsonOnce>[0]): Promise<{ json: unknown; model: string }> {
  try {
    return await geminiJsonOnce(opts);
  } catch (err) {
    const fallback = process.env.GEMINI_FALLBACK_MODEL || "gemini-flash-latest";
    const primary = opts.model ?? process.env.GEMINI_MODEL ?? "gemini-2.5-flash";
    if (err instanceof GeminiError && err.code === "http_404" && fallback !== primary) {
      console.error(`[orthocrm] gemini model unavailable, falling back code=http_404`);
      return geminiJsonOnce({ ...opts, model: fallback });
    }
    throw err;
  }
}

async function geminiJsonOnce(opts: {
  system: string;
  parts: GeminiPart[];
  responseSchema: Record<string, unknown>;
  model?: string;
  timeoutMs?: number;
}): Promise<{ json: unknown; model: string }> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) throw new GeminiError("not_configured");
  const model = opts.model ?? process.env.GEMINI_MODEL ?? "gemini-2.5-flash";
  const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`;
  const body = JSON.stringify({
    systemInstruction: { parts: [{ text: opts.system }] },
    contents: [{ role: "user", parts: opts.parts }],
    generationConfig: {
      temperature: 0,
      responseMimeType: "application/json",
      responseSchema: opts.responseSchema,
    },
  });

  for (let attempt = 0; attempt < 2; attempt++) {
    let res: Response;
    try {
      res = await fetch(url, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body,
        signal: AbortSignal.timeout(opts.timeoutMs ?? 60_000),
        cache: "no-store",
      });
    } catch {
      if (attempt === 0) continue;
      throw new GeminiError("network");
    }
    if (res.status === 429 || res.status >= 500) {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 1500));
        continue;
      }
      throw new GeminiError(`http_${res.status}`);
    }
    if (!res.ok) throw new GeminiError(`http_${res.status}`);

    const data = (await res.json()) as {
      candidates?: { content?: { parts?: { text?: string }[] }; finishReason?: string }[];
      promptFeedback?: { blockReason?: string };
    };
    if (data.promptFeedback?.blockReason) throw new GeminiError("blocked");
    const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";
    if (!text) throw new GeminiError("empty");
    try {
      return { json: JSON.parse(text), model };
    } catch {
      throw new GeminiError("bad_json");
    }
  }
  throw new GeminiError("exhausted");
}
