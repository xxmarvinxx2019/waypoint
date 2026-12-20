# Admin customer account provisioning

After an Early Access payment is approved, the Platform Admin can now create the customer's Supabase Auth account/invitation directly from `/admin/payments`.

## Required server environment variable

Set `SUPABASE_SECRET_KEY` (the Supabase `sb_secret_...` key) in the deployment/server environment and local `.env.local`. The legacy `SUPABASE_SERVICE_ROLE_KEY` is accepted as a fallback. This key is server-only: never use a `NEXT_PUBLIC_` prefix or expose it to browser code.

## Flow

1. Admin approves the access request.
2. Admin clicks **Create account, workspace & activate 12 months**.
3. A server route verifies the signed-in platform-admin role.
4. The route finds an existing Auth user or sends a Supabase invitation to the submitted email.
5. The existing database provisioning RPC creates the business, owner membership, and 365-day subscription and marks the request `account_issued`.
6. The customer follows the Supabase invitation link to establish their password.

If account creation succeeds but workspace provisioning fails, the admin UI displays the server error. The Auth account may already exist; retrying will locate that account and continue provisioning.

## Callback URL

The invitation redirect uses `/auth/callback?next=/login`. Add the deployed site URL and this callback URL to Supabase Authentication URL Configuration / Redirect URLs.
