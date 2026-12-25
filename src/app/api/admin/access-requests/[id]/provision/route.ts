import { NextRequest, NextResponse } from "next/server";
import { randomBytes } from "node:crypto";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { sendAccountProvisionedEmail } from "@/lib/email/emailjs";

export const runtime = "nodejs";

// Eight characters from an unambiguous 32-character alphabet; no punctuation or dashes.
function generateTemporaryPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  return Array.from(randomBytes(8), (byte) => alphabet[byte & 31]).join("");
}

export async function POST(request: NextRequest, context: { params: Promise<{ id: string }> }) {
  try {
    const sessionClient = await createClient();
    const { data: { user }, error: userError } = await sessionClient.auth.getUser();
    if (userError || !user) return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    const { data: isAdmin, error: roleError } = await sessionClient.rpc("is_platform_admin");
    if (roleError || !isAdmin) return NextResponse.json({ error: "Platform administrator access required." }, { status: 403 });

    const secret = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    if (!url || !secret) return NextResponse.json({ error: "Server configuration is missing SUPABASE_SECRET_KEY. Add it to the server environment; never expose it in a NEXT_PUBLIC variable." }, { status: 500 });

    const { id } = await context.params;
    const body = await request.json().catch(() => ({}));
    const email = String(body.email || "").trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return NextResponse.json({ error: "Enter a valid customer email." }, { status: 400 });

    const admin = createSupabaseClient(url, secret, { auth: { autoRefreshToken: false, persistSession: false } });
    const { data: requestRow, error: requestError } = await sessionClient
      .from("access_requests")
      .select("id,full_name,email,company_name,status")
      .eq("id", id)
      .single();
    if (requestError || !requestRow) return NextResponse.json({ error: "Access request not found." }, { status: 404 });
    if (requestRow.status !== "approved") return NextResponse.json({ error: "Approve the payment before creating the customer's account." }, { status: 409 });

    // Create or reset the account with a temporary password. No email invitation is sent.
    // The user must replace this password on their first successful sign-in.
    const temporaryPassword = generateTemporaryPassword();
    let authUserId: string | null = null;
    let existing: { id: string; email?: string; app_metadata?: Record<string, unknown> } | null = null;
    for (let page = 1; page <= 50 && !existing; page += 1) {
      const { data: existingUsers, error: listError } = await admin.auth.admin.listUsers({ page, perPage: 1000 });
      if (listError) return NextResponse.json({ error: `Could not check existing accounts: ${listError.message}` }, { status: 502 });
      existing = existingUsers.users.find((item) => item.email?.toLowerCase() === email) ?? null;
      if (existingUsers.users.length < 1000) break;
    }
    if (existing) {
      authUserId = existing.id;
      const { error: resetError } = await admin.auth.admin.updateUserById(authUserId, {
        password: temporaryPassword,
        email_confirm: true,
        app_metadata: { ...(existing.app_metadata ?? {}), must_change_password: true },
        user_metadata: { full_name: requestRow.full_name, company_name: requestRow.company_name },
      });
      if (resetError) return NextResponse.json({ error: `Could not prepare the existing account: ${resetError.message}` }, { status: 502 });
    } else {
      const { data: created, error: createError } = await admin.auth.admin.createUser({
        email,
        password: temporaryPassword,
        email_confirm: true,
        app_metadata: { must_change_password: true },
        user_metadata: { full_name: requestRow.full_name, company_name: requestRow.company_name, created_by_platform_admin: true },
      });
      if (createError || !created.user) return NextResponse.json({ error: createError?.message || "Unable to create the customer account." }, { status: 502 });
      authUserId = created.user.id;
    }

    // Provision the workspace and subscription only after Auth account creation succeeds.
    const { data: businessId, error: provisionError } = await sessionClient.rpc("admin_provision_waypoint_access_request", {
      p_access_request_id: id,
      p_customer_email: email,
    });
    if (provisionError) {
      return NextResponse.json({ error: `The Auth account was prepared, but workspace provisioning failed: ${provisionError.message}. You can retry this action after correcting the issue.`, authUserId, accountCreated: !existing, temporaryPassword, email, mustChangePassword: true }, { status: 500 });
    }

    // Email delivery is best-effort: provisioning remains successful even if the provider is unavailable.
    const emailDelivery = await sendAccountProvisionedEmail({
      email,
      fullName: requestRow.full_name,
      companyName: requestRow.company_name,
      temporaryPassword,
      loginUrl: `${request.nextUrl.origin}/login`,
    });

    return NextResponse.json({
      success: true,
      email,
      authUserId,
      businessId,
      accountCreated: !existing,
      temporaryPassword,
      mustChangePassword: true,
      emailSent: emailDelivery.sent,
      emailDeliveryMessage: emailDelivery.sent ? null : emailDelivery.message,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unexpected account provisioning error.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
