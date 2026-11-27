import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";
import { TENANT_COOKIE } from "@/lib/tenant";

export async function POST(request: NextRequest) {
  const supabase = await createClient();
  await supabase.auth.signOut();
  const res = NextResponse.redirect(new URL("/login", request.url), { status: 303 });
  res.cookies.delete(TENANT_COOKIE);
  // Ask the browser to wipe any cached data for this origin.
  res.headers.set("Clear-Site-Data", '"cache", "storage"');
  return res;
}
