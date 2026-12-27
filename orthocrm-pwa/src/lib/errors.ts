import { ZodError } from "zod";

/**
 * PHI-safe error handling. Clients only ever get a generic message plus an
 * opaque reference; server logs get the reference + an error *code*, never the
 * message body (which may echo PHI from the DB or an AI response).
 */
export class UserFacingError extends Error {
  constructor(public readonly publicMessage: string, public readonly status = 400) {
    super(publicMessage);
  }
}

export function errorRef(): string {
  return Math.random().toString(36).slice(2, 10);
}

/** Input validation failures name the fields (never their values) so the user can fix them. */
function validationMessage(err: unknown): string | null {
  if (!(err instanceof ZodError)) return null;
  const fields = [...new Set(err.issues.map((i) => String(i.path[0] ?? "")).filter(Boolean))]
    .map((f) => f.replace(/_/g, " "));
  return fields.length ? `Please check: ${fields.join(", ")}.` : "Please check the form and try again.";
}

export function safeError(err: unknown, context: string): { message: string; ref: string; status: number } {
  const ref = errorRef();
  if (err instanceof UserFacingError) {
    return { message: err.publicMessage, ref, status: err.status };
  }
  const invalid = validationMessage(err);
  if (invalid) return { message: invalid, ref, status: 400 };
  const code =
    typeof err === "object" && err !== null && "code" in err ? String((err as { code: unknown }).code) : "unknown";
  // Deliberately log only context + code + ref.
  console.error(`[orthocrm] ${context} failed code=${code} ref=${ref}`);
  return { message: "Something went wrong. Please try again.", ref, status: 500 };
}
