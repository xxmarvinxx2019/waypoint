# Waypoint EmailJS setup (temporary development provider)

Waypoint sends the account activation email after the platform administrator successfully provisions the customer's Supabase Auth account and workspace. Email delivery is best-effort: a provider error does not roll back a successfully provisioned account, and the admin screen continues to show the temporary credentials for secure manual delivery.

## 1. Create an EmailJS service

1. Create an EmailJS account.
2. Add and connect the Gmail or Outlook mailbox you want Waypoint to send from.
3. Copy the Service ID.

Use this only for development and low-volume testing. Personal mailbox providers can impose sending limits or block automated traffic.

## 2. Create the account activation template

Create an EmailJS email template and configure:

- **To Email:** `{{to_email}}`
- **To Name:** `{{to_name}}`
- **Subject:** `Your Waypoint account is ready`

Example template body:

```text
Hello {{to_name}},

Your Waypoint workspace for {{company_name}} is ready.

Sign in: {{login_url}}
Email: {{login_email}}
Temporary password: {{temporary_password}}

For your security, Waypoint will require you to create a new password after your first sign-in.

If you did not expect this account, please contact the person who arranged your Waypoint access.

— Waypoint
```

The template variables must use these exact names: `to_email`, `to_name`, `company_name`, `login_email`, `temporary_password`, and `login_url`.


## 3. Create a separate password setup template

Keep the existing **Waypoint Account Activation** template unchanged. Create a second template named **Waypoint Password Setup** for the admin resend action.

Configure:

- **To Email:** `{{to_email}}`
- **To Name:** `{{to_name}}`
- **From Name:** `Waypoint`
- **Subject:** `Set or reset your Waypoint password`

Use this body:

```text
Hello {{to_name}},

Your Waypoint account for {{company_name}} is ready.

Login email: {{login_email}}

Use the secure button below to create a new password for your account:

{{password_setup_url}}

This link can only be used once and expires. If you did not request this email, you can ignore it.

— Waypoint Team
```

The template variables must use these exact names: `to_email`, `to_name`, `company_name`, `login_email`, `password_setup_url`, and `login_url` (the last variable is optional if you choose to include a separate login link).

## 4. Configure environment variables

Add these values to `.env.local` for local development and to the Vercel project's server environment variables for deployment:

```env
EMAILJS_SERVICE_ID=your_service_id
EMAILJS_ACCOUNT_TEMPLATE_ID=your_account_activation_template_id
EMAILJS_PASSWORD_SETUP_TEMPLATE_ID=your_password_setup_template_id
EMAILJS_PUBLIC_KEY=your_public_key
EMAILJS_PRIVATE_KEY=your_private_key
```

Do not prefix these variables with `NEXT_PUBLIC_`. In particular, keep the EmailJS private key server-side. Restart the local Next.js server after changing `.env.local` and redeploy after changing Vercel environment variables.

## 5. Test

1. Submit a test Waypoint access request and complete/approve its payment through the existing flow.
2. In Admin → Early Access requests, choose **Create account & activate 12 months**.
3. Confirm the provisioning dialog says the activation email was sent.
4. Check the recipient inbox and spam folder.
5. For an already-issued account, use **Resend account access email** and confirm the customer receives a password setup link.
6. Open the link, choose a new password, and confirm the customer reaches the dashboard.

If EmailJS is not configured or rejects the request, the workspace/account provisioning still completes. The admin dialog will explain that email was not sent and retain the existing secure manual credential handoff.

## Provider migration later

EmailJS is isolated in `src/lib/email/emailjs.ts`. When Waypoint has its own domain, replace this adapter's provider call with Resend while keeping the provisioning route's `sendAccountProvisionedEmail` contract and the rest of the account workflow unchanged.

## Resend account access

In Admin → Early Access requests → **Account Issued**, use **Resend account access email**. Waypoint looks up the Auth user recorded in the provisioning audit log, generates a Supabase password-recovery link, and sends it using the separate password setup template. The link returns through `/auth/callback` to `/first-login?mode=reset`. The customer chooses a new password; no temporary password is emailed by this resend action.

For local testing, add `http://localhost:3000/auth/callback` to the Supabase project's allowed redirect URLs. For Vercel, add the deployed callback URL as well. Set the Supabase Auth email link expiry to a suitable short duration (for example, 60 minutes) in the project's Auth settings.
