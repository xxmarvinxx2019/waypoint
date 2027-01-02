# Waypoint Automation Center

## Apply the database migration
Run `supabase/migrations/20270102_waypoint_automation_center.sql` in the Supabase SQL editor after the existing Waypoint schema/migrations.

## Supported event-driven workflows
- Low-stock alert: after an inventory record is inserted or its on-hand quantity, reorder level, or branch changes, the database checks active low-stock rules and creates an in-app notification for the rule creator.
- Expense threshold alert: after an expense is inserted or its amount/branch changes, the database checks active threshold rules and creates an in-app notification for the rule creator.

## Workspace UI
- `/dashboard/automations` lists rules and recent executions.
- Owners and members with `automations.manage` can create, pause, activate, and delete rules.
- Members with `automations.view` can view rules and execution history.
- Branch-specific rules are restricted to branches accessible to the signed-in member.

## Not included in this phase
Scheduled report delivery, email/SMS delivery, approval routing, arbitrary multi-step visual workflows, and background cron scheduling are not represented as implemented. Those require separate execution infrastructure and policy decisions.
