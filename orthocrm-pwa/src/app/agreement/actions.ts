"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { AGREEMENT_ITEMS, AGREEMENT_VERSION } from "@/lib/agreement";

export async function acceptAgreement(formData: FormData) {
  const supabase = await createClient();
  const { data } = await supabase.auth.getUser();
  if (!data.user) redirect("/login");
  const items = Object.fromEntries(AGREEMENT_ITEMS.map((i) => [i.id, formData.get(i.id) === "on"]));
  if (!Object.values(items).every(Boolean)) redirect("/agreement?e=all");
  const ua = ((await headers()).get("user-agent") ?? "").slice(0, 400);
  const { error } = await supabase
    .from("agreements")
    .insert({ user_id: data.user.id, version: AGREEMENT_VERSION, items, user_agent: ua });
  if (error && error.code !== "23505") redirect("/agreement?e=failed"); // 23505 = already accepted
  redirect("/");
}
