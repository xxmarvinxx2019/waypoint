import { NextRequest, NextResponse } from "next/server";
import { createClient } from "@/lib/supabase/server";
export async function PATCH(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
  const { data: allowed } = await supabase.rpc("is_platform_admin");
  if (!allowed) return NextResponse.json({ error: "Platform administrator access required." }, { status: 403 });
  const { id } = await context.params;
  const body = await request.json();
  const action = body.action === "extend" ? "extend" : "revoke";
  const expiry = action === "extend" ? new Date(Date.now() + Math.min(14, Math.max(1, Number(body.days) || 7)) * 86400000).toISOString() : null;
  const { error } = await supabase.rpc("admin_update_demo_account", { p_demo_account_id: id, p_action: action, p_new_expiry: expiry });
  if (error) return NextResponse.json({ error: error.message }, { status: 400 });
  return NextResponse.json({ success: true });
}
