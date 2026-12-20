# Waypoint Platform Admin setup

## 1. Create the administrator identity

Create/invite your own account in Supabase Dashboard → Authentication → Users. Do not create a public admin registration page.

## 2. Assign the platform administrator role

Run this in Supabase SQL Editor and replace the email with the exact email of the account you control:

```sql
insert into public.platform_user_roles (user_id, role_key)
select id, 'platform_admin'
from auth.users
where lower(email) = lower('YOUR_ADMIN_EMAIL')
on conflict (user_id, role_key) do nothing;
```

The profile row is created by the existing `on_auth_user_created` trigger. The role assignment is deliberately manual and cannot be requested from the public website.

## 3. Run the dashboard migration

After the original schema and both existing Early Access migrations, run:

`supabase/migrations/20261210_waypoint_platform_admin_dashboard.sql`

## 4. Sign in

- Admin login: `/admin/login`
- Admin overview: `/admin`
- Customer login: `/login`

An administrator signing in through `/login` is routed to `/admin`. A non-admin who attempts to access any `/admin/*` page is redirected to `/admin/login`. The admin dashboard overview RPC also checks the role in the database.
