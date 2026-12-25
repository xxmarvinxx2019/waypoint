import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { createClient as createAdminClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { sendAccountProvisionedEmail } from "@/lib/email/emailjs";

export const runtime = "nodejs";
function temporaryPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$";
  const bytes = randomBytes(20);
  return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
}

export async function POST(request: NextRequest) {
  try {
    const session = await createClient();
    const { data: { user } } = await session.auth.getUser();
    if (!user) return NextResponse.json({ error: "Sign in again." }, { status: 401 });
    const { data: allowed } = await session.rpc("is_platform_admin");
    if (!allowed) return NextResponse.json({ error: "Platform administrator access required." }, { status: 403 });

    const body = await request.json();
    const fullName = String(body.fullName || "").trim();
    const email = String(body.email || "").trim().toLowerCase();
    const companyName = String(body.companyName || "").trim();
    const days = Math.min(14, Math.max(1, Number(body.days) || 7));
    const requestId = body.demoRequestId ? String(body.demoRequestId) : null;
    if (fullName.length < 2 || companyName.length < 2 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
      return NextResponse.json({ error: "Enter a valid contact name, email, and business name." }, { status: 400 });
    }
    const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!secret || !url) return NextResponse.json({ error: "Missing server-side Supabase service key." }, { status: 500 });
    const admin = createAdminClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });

    let authUser: { id: string; app_metadata?: Record<string, unknown> } | null = null;
    for (let page = 1; page <= 50 && !authUser; page++) {
      const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (error) return NextResponse.json({ error: error.message }, { status: 502 });
      authUser = data.users.find((item) => item.email?.toLowerCase() === email) ?? null;
      if (data.users.length < 1000) break;
    }
    if (authUser) return NextResponse.json({ error: "An account already exists with this email. Use a different email for the demo, or manage the existing account." }, { status: 409 });

    const password = temporaryPassword();
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email, password, email_confirm: true,
      app_metadata: { is_demo_account: true, must_change_password: true },
      user_metadata: { full_name: fullName, company_name: companyName, account_type: "demo" },
    });
    if (createError || !created.user) return NextResponse.json({ error: createError?.message || "Could not create demo login." }, { status: 502 });

    const { error: profileError } = await admin.from("profiles").upsert({ id: created.user.id, full_name: fullName, email, account_type: "demo" }, { onConflict: "id" });
    if (profileError) { await admin.auth.admin.deleteUser(created.user.id); return NextResponse.json({ error: `Could not create demo profile: ${profileError.message}` }, { status: 500 }); }

    const expiresAt = new Date(Date.now() + days * 86400000).toISOString();
    const { data: businessId, error: provisionError } = await session.rpc("admin_create_demo_workspace", {
      p_user_id: created.user.id,
      p_contact_name: fullName,
      p_contact_email: email,
      p_company_name: companyName,
      p_expires_at: expiresAt,
      p_demo_request_id: requestId,
    });
    if (provisionError || !businessId) {
      await admin.auth.admin.deleteUser(created.user.id);
      return NextResponse.json({ error: provisionError?.message || "Could not provision the demo workspace." }, { status: 500 });
    }

    const delivery = await sendAccountProvisionedEmail({ email, fullName, companyName: `${companyName} (Demo)`, temporaryPassword: password, loginUrl: `${request.nextUrl.origin}/login` });
    return NextResponse.json({ success: true, businessId, email, expiresAt, emailSent: delivery.sent, emailMessage: delivery.sent ? null : delivery.message });
  } catch (error) {
    return NextResponse.json({ error: error instanceof Error ? error.message : "Unexpected demo provisioning error." }, { status: 500 });
  }
}
