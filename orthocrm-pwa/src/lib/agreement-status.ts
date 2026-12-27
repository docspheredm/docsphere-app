import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AGREEMENT_VERSION } from "@/lib/agreement";

/** Has this signed-in user accepted the current agreement version? */
export async function hasAcceptedAgreement(supabase: SupabaseClient, userId: string): Promise<boolean> {
  const { data } = await supabase
    .from("agreements")
    .select("id")
    .eq("user_id", userId)
    .eq("version", AGREEMENT_VERSION)
    .limit(1);
  return Boolean(data && data.length);
}
