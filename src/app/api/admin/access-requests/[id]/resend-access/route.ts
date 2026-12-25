import { NextRequest, NextResponse } from "next/server";
import { randomInt } from "node:crypto";
import { createClient as createSupabaseClient } from "@supabase/supabase-js";
import { createClient } from "@/lib/supabase/server";
import { sendAccountProvisionedEmail } from "@/lib/email/emailjs";

export const runtime = "nodejs";

// 32-character alphabet avoids ambiguous characters. Generate a fresh 16-character
// credential for every resend; only the Auth password hash is stored by Supabase.
function generateTemporaryPassword() {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789";
  let password = "";
  for (let index = 0; index < 18; index += 1) {
    password += alphabet[randomInt(alphabet.length)];
  }
  return password;
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ id: string }> },
) {
  try {
    const session = await createClient();
    const { data: { user }, error: userError } = await session.auth.getUser();
    if (userError || !user) {
      return NextResponse.json({ error: "Please sign in again." }, { status: 401 });
    }

    const { data: isAdmin, error: roleError } = await session.rpc("is_platform_admin");
    if (roleError || !isAdmin) {
      return NextResponse.json({ error: "Platform administrator access required." }, { status: 403 });
    }

    const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const serviceKey = process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!supabaseUrl || !serviceKey) {
      return NextResponse.json({ error: "Server authentication configuration is missing." }, { status: 500 });
    }

    const { id } = await context.params;
    const admin = createSupabaseClient(supabaseUrl, serviceKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const { data: accessRequest, error: requestError } = await admin
      .from("access_requests")
      .select("id,full_name,email,company_name,status")
      .eq("id", id)
      .maybeSingle();

    if (requestError || !accessRequest) {
      return NextResponse.json({ error: "Access request not found." }, { status: 404 });
    }
    if (accessRequest.status !== "account_issued") {
      return NextResponse.json({ error: "An account must be issued before resending login credentials." }, { status: 409 });
    }

    // The provisioning audit record identifies the Auth user even if the admin
    // changed the login email during provisioning.
    const { data: auditRecord, error: auditError } = await admin
      .from("audit_logs")
      .select("metadata,business_id")
      .eq("entity_type", "access_request")
      .eq("entity_id", id)
      .eq("action", "access_request.provisioned")
      .limit(1)
      .maybeSingle();

    if (auditError) {
      return NextResponse.json({ error: `Could not locate the provisioned account: ${auditError.message}` }, { status: 500 });
    }

    const metadata = auditRecord?.metadata as Record<string, unknown> | null;
    const authUserId = typeof metadata?.customer_user_id === "string" ? metadata.customer_user_id : null;
    if (!authUserId) {
      return NextResponse.json({ error: "The provisioned account could not be identified. Please contact support." }, { status: 404 });
    }

    // Prevent accidental repeated credential rotations from the admin interface.
    const { data: recentResend } = await admin
      .from("audit_logs")
      .select("created_at")
      .eq("entity_type", "access_request")
      .eq("entity_id", id)
      .eq("action", "access_request.credentials_resent")
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();
    if (recentResend?.created_at) {
      const elapsedMs = Date.now() - new Date(recentResend.created_at).getTime();
      if (elapsedMs < 60_000) {
        const retryAfterSeconds = Math.ceil((60_000 - elapsedMs) / 1000);
        return NextResponse.json({ error: `Please wait ${retryAfterSeconds} seconds before resending credentials again.` }, { status: 429 });
      }
    }

    const { data: authResult, error: authError } = await admin.auth.admin.getUserById(authUserId);
    if (authError || !authResult.user?.email) {
      return NextResponse.json({ error: "The customer's authentication account could not be found." }, { status: 404 });
    }

    const customerEmail = authResult.user.email;
    const temporaryPassword = generateTemporaryPassword();

    // Rotate the password and re-assert the first-login gate. The previous
    // password immediately stops working; Supabase stores only its password hash.
    const { error: updateError } = await admin.auth.admin.updateUserById(authUserId, {
      password: temporaryPassword,
      app_metadata: {
        ...(authResult.user.app_metadata ?? {}),
        must_change_password: true,
      },
    });

    if (updateError) {
      return NextResponse.json({ error: `Could not generate new login credentials: ${updateError.message}` }, { status: 502 });
    }

    // Credentials are sent only after the new password is active. If delivery
    // fails, the admin can retry; each retry rotates the password again.
    const delivery = await sendAccountProvisionedEmail({
      email: customerEmail,
      fullName: accessRequest.full_name,
      companyName: accessRequest.company_name,
      temporaryPassword,
      loginUrl: new URL("/login", request.nextUrl.origin).toString(),
    });

    if (!delivery.sent) {
      return NextResponse.json({
        error: `The customer's password was reset, but the email could not be delivered. Retry to generate and send a fresh password. ${delivery.message}`,
        emailSent: false,
        credentialsRotated: true,
      }, { status: 502 });
    }

    if (auditRecord?.business_id) {
      // Audit logging is best-effort; a logging outage must not undo successful delivery.
      await admin.from("audit_logs").insert({
        business_id: auditRecord.business_id,
        actor_user_id: user.id,
        action: "access_request.credentials_resent",
        entity_type: "access_request",
        entity_id: id,
        metadata: { customer_user_id: authUserId, customer_email: customerEmail },
      });
    }

    return NextResponse.json({
      success: true,
      emailSent: true,
      email: customerEmail,
      message: `New login credentials were emailed to ${customerEmail}. The previous password is no longer valid.`,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Unable to resend login credentials.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
