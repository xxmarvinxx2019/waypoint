# Waypoint temporary login credential resend

This update changes the issued-account resend action from Supabase recovery links to a fresh temporary password delivered through the existing `EMAILJS_ACCOUNT_TEMPLATE_ID` template.

## Customer flow

1. A platform administrator opens an `account_issued` request and selects **Resend login credentials**.
2. The server verifies the administrator, locates the Auth user recorded during provisioning, rotates the user's password, and sets `app_metadata.must_change_password = true`.
3. The existing Waypoint Account Activation EmailJS template sends the login email, temporary password, and login URL.
4. On sign-in, the login page routes the customer to `/first-login`.
5. The customer chooses a new password. The dashboard layout also enforces the first-login gate, so a customer cannot bypass it by directly opening a dashboard URL.

## Security behavior

- Each resend creates a new 18-character random temporary password.
- Supabase Auth stores the password hash; the application does not store the temporary password.
- The previous password is invalidated when credentials are rotated.
- A 60-second per-request resend cooldown is enforced using the audit log.
- Successful resends are recorded as `access_request.credentials_resent`.
- The API does not return the temporary password to the browser; it is delivered through the configured EmailJS template.

## EmailJS configuration

No new template or npm package is required. The existing account activation template must include:

- `{{to_email}}`
- `{{to_name}}`
- `{{company_name}}`
- `{{login_email}}`
- `{{temporary_password}}`
- `{{login_url}}`

`EMAILJS_PASSWORD_SETUP_TEMPLATE_ID` is no longer required for this workflow.

## Testing checklist

1. Confirm all existing EmailJS account activation variables are configured in `.env.local`.
2. Restart the Next.js dev server after environment changes.
3. Use a test `account_issued` request and select **Resend login credentials**.
4. Confirm the email arrives with the customer's login email and new temporary password.
5. Confirm the previous password no longer works.
6. Sign in with the new temporary password and confirm Waypoint forces `/first-login`.
7. Set a new password and confirm the customer reaches the dashboard.
8. Try opening `/dashboard` directly before changing the temporary password; it should redirect to `/first-login`.
9. Confirm repeated resend attempts inside 60 seconds are rejected with a retry message.

No database migration is required. This update has not been build-verified because dependency installation timed out in the working environment.
