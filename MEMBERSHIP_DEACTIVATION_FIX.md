# Membership deactivation fix

Apply `supabase/migrations/20261228_waypoint_membership_deactivation_status.sql` in Supabase before testing deactivation/reactivation.

The migration preserves the existing `business_memberships_status_check` allowed values and adds `inactive`. It does not delete or rewrite membership rows. The existing API continues to set `status` to `inactive` or `active`, so membership history and branch assignments remain attached to the same membership.

The migration intentionally stops with an error if the live constraint cannot be safely recognized; inspect the live constraint rather than replacing it blindly.
