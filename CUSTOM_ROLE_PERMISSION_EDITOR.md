# Custom role and permission editor

This update adds `/dashboard/roles` for workspace Owners.

- Create named custom roles.
- Edit permission assignments for existing non-Owner roles, including Administrator, Manager, Staff, and custom roles.
- Permissions are attached to the role; every member assigned that role inherits the current permission set.
- Owner is protected and always unrestricted.
- Only the workspace Owner can open the role editor or call its API.
- The editor reads the live `public.permissions` catalogue and saves to `public.role_permissions`; it does not invent permission records.

No additional migration is included because this uses the existing `roles`, `permissions`, and `role_permissions` tables from the Waypoint schema and the preceding RBAC migration.

Important: this is an editable role-permission assignment UI and API. The permission catalogue may contain fewer granular action keys than the proposed UX matrix, and existing server/API/database enforcement must be audited so every displayed permission is actually enforced. The current application helper and endpoint guards remain an initial rollout, not a complete security certification.
