-- Branch access assignments for workspace team members.
-- Existing non-owner members are assigned to every active branch to preserve their current access.
create table if not exists public.business_membership_branches (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references public.businesses(id) on delete cascade,
  membership_id uuid not null references public.business_memberships(id) on delete cascade,
  branch_id uuid not null references public.branches(id) on delete cascade,
  created_at timestamptz not null default now(),
  constraint business_membership_branches_unique unique (membership_id, branch_id)
);
create index if not exists business_membership_branches_business_member_idx
  on public.business_membership_branches (business_id, membership_id);
create index if not exists business_membership_branches_business_branch_idx
  on public.business_membership_branches (business_id, branch_id);

alter table public.business_membership_branches enable row level security;

-- Access is managed by trusted server-side workspace administration APIs using the service key.
-- Authenticated users may read only assignments belonging to one of their active workspaces.
drop policy if exists "Members can read branch assignments in their workspace" on public.business_membership_branches;
create policy "Members can read branch assignments in their workspace"
  on public.business_membership_branches for select to authenticated
  using (exists (
    select 1 from public.business_memberships bm
    where bm.id = membership_id
      and bm.business_id = business_membership_branches.business_id
      and bm.user_id = auth.uid()
      and bm.status = 'active'
  ) or exists (
    select 1 from public.business_memberships actor
    where actor.business_id = business_membership_branches.business_id
      and actor.user_id = auth.uid()
      and actor.status = 'active'
  ));

-- Preserve existing access during rollout: every existing active non-owner member keeps access
-- to all active branches until the owner chooses a narrower assignment.
insert into public.business_membership_branches (business_id, membership_id, branch_id)
select bm.business_id, bm.id, b.id
from public.business_memberships bm
join public.branches b on b.business_id = bm.business_id and b.status = 'active'
left join public.roles r on r.id = bm.role_id
where bm.status = 'active' and coalesce(r.role_key, '') <> 'owner'
on conflict (membership_id, branch_id) do nothing;

comment on table public.business_membership_branches is
  'Branches a workspace team membership is authorized to operate in. Enforce these assignments in operational APIs and RLS policies.';
