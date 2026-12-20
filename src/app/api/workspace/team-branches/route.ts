
import { NextRequest, NextResponse } from 'next/server';
import { randomBytes } from 'node:crypto';
import { createClient as createAdminClient } from '@supabase/supabase-js';
import { createClient } from '@/lib/supabase/server';

export const runtime = 'nodejs';

function normalizeBranchIds(value: unknown): string[] {
  return Array.isArray(value)
    ? [...new Set(value.map((v) => String(v).trim()).filter(Boolean))]
    : [];
}

async function saveMemberBranches(
  admin: any,
  businessId: string,
  membershipId: string,
  branchIds: string[]
) {
  if (!branchIds.length) {
    return { error: 'Assign this team member to at least one active branch.' };
  }

  const { data: validBranches, error: branchError } = await admin
    .from('branches')
    .select('id')
    .eq('business_id', businessId)
    .eq('status', 'active')
    .in('id', branchIds);

  if (branchError) {
    return { error: branchError.message };
  }

  if ((validBranches || []).length !== branchIds.length) {
    return {
      error: 'One or more selected branches are unavailable or inactive.',
    };
  }

  const { error: deleteError } = await admin
    .from('business_membership_branches')
    .delete()
    .eq('business_id', businessId)
    .eq('membership_id', membershipId);

  if (deleteError) {
    return { error: deleteError.message };
  }

  const { error: insertError } = await admin
    .from('business_membership_branches')
    .insert(
      branchIds.map((branch_id) => ({
        business_id: businessId,
        membership_id: membershipId,
        branch_id,
      }))
    );

  if (insertError) {
    return { error: insertError.message };
  }

  return { error: null };
}

// Eight characters from an unambiguous 32-character alphabet.
function generateTemporaryPassword() {
  const alphabet = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

  return Array.from(
    randomBytes(8),
    (byte) => alphabet[byte & 31]
  ).join('');
}

async function context() {
  const supabase = await createClient();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return {
      response: NextResponse.json(
        { error: 'Please sign in again.' },
        { status: 401 }
      ),
    };
  }

  const { data: membership } = await supabase
    .from('business_memberships')
    .select('business_id,role_id,roles(role_key)')
    .eq('user_id', user.id)
    .eq('status', 'active')
    .limit(1)
    .maybeSingle();

  if (!membership) {
    return {
      response: NextResponse.json(
        { error: 'Active workspace membership required.' },
        { status: 403 }
      ),
    };
  }

  const role = Array.isArray((membership as any).roles)
    ? (membership as any).roles[0]
    : (membership as any).roles;

  const roleKey = role?.role_key;

  if (!['owner', 'administrator'].includes(roleKey)) {
    return {
      response: NextResponse.json(
        {
          error:
            'Only the workspace Owner or an authorized Administrator can manage team members and branches.',
        },
        { status: 403 }
      ),
    };
  }

  return {
    supabase,
    user,
    businessId: membership.business_id,
    roleKey,
  };
}

// ------------------------------------------------------
// GET: Load branches, team members, roles and entitlements
// ------------------------------------------------------

export async function GET() {
  const c = await context();

  if ('response' in c) {
    return c.response;
  }

  const [
    { data: branches, error: branchError },
    { data: members, error: memberError },
    { data: roles },
  ] = await Promise.all([
    c.supabase
      .from('branches')
      .select('id,name,code,address,status,created_at')
      .eq('business_id', c.businessId)
      .order('created_at', { ascending: true }),

    c.supabase
      .from('business_memberships')
      .select(
        'id,user_id,status,joined_at,profiles(id,full_name,email),roles(id,name,role_key)'
      )
      .eq('business_id', c.businessId)
      .order('joined_at', { ascending: true }),

    c.supabase
      .from('roles')
      .select('id,name,role_key')
      .eq('business_id', c.businessId)
      .order('name'),
  ]);

  if (branchError || memberError) {
    return NextResponse.json(
      { error: branchError?.message || memberError?.message },
      { status: 500 }
    );
  }

  // Hydrate missing profile information from Supabase Auth.
  const secret =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;

  const admin =
    secret && url
      ? createAdminClient(url, secret, {
          auth: {
            autoRefreshToken: false,
            persistSession: false,
          },
        })
      : null;

  const { data: assignmentRows, error: assignmentError } = admin
    ? await admin
        .from('business_membership_branches')
        .select('membership_id,branch_id')
        .eq('business_id', c.businessId)
    : await c.supabase
        .from('business_membership_branches')
        .select('membership_id,branch_id')
        .eq('business_id', c.businessId);

  if (assignmentError) {
    return NextResponse.json(
      {
        error: `Unable to load branch assignments: ${assignmentError.message}. Apply the branch-assignment migration first.`,
      },
      { status: 500 }
    );
  }

  const assignmentsByMember = new Map<string, string[]>();

  for (const row of assignmentRows || []) {
    assignmentsByMember.set(row.membership_id, [
      ...(assignmentsByMember.get(row.membership_id) || []),
      row.branch_id,
    ]);
  }

  const hydratedMembers = await Promise.all(
    (members || []).map(async (member: any) => {
      const profile = Array.isArray(member.profiles)
        ? member.profiles[0]
        : member.profiles;

      if (profile?.full_name && profile?.email) {
        return {
          ...member,
          profiles: profile,
          branchIds: assignmentsByMember.get(member.id) || [],
        };
      }

      let authUser: any = null;

      if (admin) {
        const { data } = await admin.auth.admin.getUserById(member.user_id);
        authUser = data?.user || null;
      }

      const fullName =
        profile?.full_name ||
        authUser?.user_metadata?.full_name ||
        authUser?.user_metadata?.name ||
        null;

      const email = profile?.email || authUser?.email || null;

      // Repair missing profile records when possible.
      if (admin && (fullName || email)) {
        await admin.from('profiles').upsert(
          {
            id: member.user_id,
            full_name: fullName,
            email,
          },
          { onConflict: 'id' }
        );
      }

      return {
        ...member,
        profiles: {
          ...(profile || {}),
          id: member.user_id,
          full_name: fullName,
          email,
        },
        branchIds: assignmentsByMember.get(member.id) || [],
      };
    })
  );

  const { data: entitlements, error: entitlementError } =
    await c.supabase.rpc('waypoint_expansion_entitlements', {
      p_business_id: c.businessId,
    });

  return NextResponse.json({
    branches: branches || [],
    members: hydratedMembers,
    roles: roles || [],
    currentUserId: c.user.id,
    entitlements: entitlementError ? null : entitlements,
    entitlementWarning: entitlementError?.message || null,
  });
}

// ------------------------------------------------------
// PATCH: Update member role, branches or status
// ------------------------------------------------------

export async function PATCH(request: NextRequest) {
  const c = await context();

  if ('response' in c) {
    return c.response;
  }

  const body = await request.json().catch(() => ({}));

  const memberId = String(body.memberId || '');

  if (!memberId) {
    return NextResponse.json(
      { error: 'Choose a team member.' },
      { status: 400 }
    );
  }

  const secret =
    process.env.SUPABASE_SECRET_KEY ||
    process.env.SUPABASE_SERVICE_ROLE_KEY;

  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;

  if (!secret || !url) {
    return NextResponse.json(
      {
        error: 'Server configuration needs SUPABASE_SECRET_KEY.',
      },
      { status: 500 }
    );
  }

  const admin = createAdminClient(url, secret, {
    auth: {
      autoRefreshToken: false,
      persistSession: false,
    },
  });

  const { data: target, error: targetError } = await c.supabase
    .from('business_memberships')
    .select('id,user_id,status,roles(role_key)')
    .eq('id', memberId)
    .eq('business_id', c.businessId)
    .single();

  if (targetError || !target) {
    return NextResponse.json(
      { error: 'Team member not found in this workspace.' },
      { status: 404 }
    );
  }

  const targetRole = Array.isArray((target as any).roles)
    ? (target as any).roles[0]
    : (target as any).roles;

  if (targetRole?.role_key === 'owner') {
    return NextResponse.json(
      { error: 'The Owner account cannot be changed here.' },
      { status: 403 }
    );
  }

  // Update member role.
  if (body.action === 'update_role') {
    const roleId = String(body.roleId || '');

    const { data: role } = await c.supabase
      .from('roles')
      .select('id,role_key')
      .eq('id', roleId)
      .eq('business_id', c.businessId)
      .single();

    if (!role || role.role_key === 'owner') {
      return NextResponse.json(
        { error: 'Select a valid non-owner role.' },
        { status: 400 }
      );
    }

    const { error } = await admin
      .from('business_memberships')
      .update({ role_id: roleId })
      .eq('id', memberId)
      .eq('business_id', c.businessId);

    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true });
  }

  // Update member branch assignments.
  if (body.action === 'update_branches') {
    const branchIds = normalizeBranchIds(body.branchIds);

    const result = await saveMemberBranches(
      admin,
      c.businessId,
      memberId,
      branchIds
    );

    if (result.error) {
      return NextResponse.json(
        { error: result.error },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      branchIds,
    });
  }

  // Activate or deactivate a team member.
  if (body.action === 'set_member_status') {
    const status =
      body.status === 'inactive' ? 'inactive' : 'active';

    if (target.user_id === c.user.id && status === 'inactive') {
      return NextResponse.json(
        { error: 'You cannot deactivate your own workspace access.' },
        { status: 409 }
      );
    }

    if (status === 'active' && (target as any).status !== 'active') {
      const {
        data: limits,
        error: limitError,
      } = await c.supabase.rpc('waypoint_expansion_entitlements', {
        p_business_id: c.businessId,
      });

      if (limitError || !limits) {
        return NextResponse.json(
          {
            error: `Unable to verify member seats: ${
              limitError?.message || 'No entitlement data returned.'
            }`,
          },
          { status: 503 }
        );
      }

      if (Number(limits.active_users) >= Number(limits.user_limit)) {
        return NextResponse.json(
          {
            error: `All ${limits.user_limit} member seats are in use. Purchase additional staffing capacity before reactivating this member.`,
            code: 'USER_ENTITLEMENT_LIMIT',
          },
          { status: 409 }
        );
      }
    }

    const { error } = await admin
      .from('business_memberships')
      .update({ status })
      .eq('id', memberId)
      .eq('business_id', c.businessId);

    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true });
  }

  return NextResponse.json(
    { error: 'Unknown team action.' },
    { status: 400 }
  );
}

// ------------------------------------------------------
// POST: Create branches and team members
// ------------------------------------------------------

export async function POST(request: NextRequest) {
  const c = await context();

  if ('response' in c) {
    return c.response;
  }

  const body = await request.json().catch(() => ({}));

  // ----------------------------------------------------
  // Create branch
  // ----------------------------------------------------

  if (body.action === 'create_branch') {
    const {
      data: currentEntitlements,
      error: entitlementError,
    } = await c.supabase.rpc('waypoint_expansion_entitlements', {
      p_business_id: c.businessId,
    });

    if (entitlementError || !currentEntitlements) {
      return NextResponse.json(
        {
          error: `Unable to verify branch entitlements: ${
            entitlementError?.message || 'No entitlement data returned.'
          }`,
        },
        { status: 503 }
      );
    }

    if (
      Number(currentEntitlements.active_branches) >=
      Number(currentEntitlements.branch_limit)
    ) {
      return NextResponse.json(
        {
          error: `Your workspace has used all ${currentEntitlements.branch_limit} available branch slots. Purchase a branch expansion to activate another location.`,
          code: 'BRANCH_ENTITLEMENT_LIMIT',
          entitlements: currentEntitlements,
        },
        { status: 409 }
      );
    }

    const name = String(body.name || '').trim();
    const code = String(body.code || '').trim().toUpperCase();

    if (name.length < 2 || code.length < 2 || code.length > 12) {
      return NextResponse.json(
        { error: 'Enter a branch name and a 2–12 character code.' },
        { status: 400 }
      );
    }

    const { data, error } = await c.supabase
      .from('branches')
      .insert({
        business_id: c.businessId,
        name,
        code,
        address: String(body.address || '').trim() || null,
        status: 'active',
      })
      .select('id,name,code,address,status,created_at')
      .single();

    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      branch: data,
    });
  }

  // ----------------------------------------------------
  // Update branch
  // ----------------------------------------------------

  if (body.action === 'update_branch') {
    const id = String(body.id || '');
    const name = String(body.name || '').trim();
    const code = String(body.code || '').trim().toUpperCase();

    if (!id || name.length < 2 || code.length < 2) {
      return NextResponse.json(
        { error: 'Branch details are incomplete.' },
        { status: 400 }
      );
    }

    const { data, error } = await c.supabase
      .from('branches')
      .update({
        name,
        code,
        address: String(body.address || '').trim() || null,
      })
      .eq('id', id)
      .eq('business_id', c.businessId)
      .select('id,name,code,address,status,created_at')
      .single();

    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      branch: data,
    });
  }

  // ----------------------------------------------------
  // Activate or deactivate branch
  // ----------------------------------------------------

  if (body.action === 'set_branch_status') {
    const id = String(body.id || '');

    const status =
      body.status === 'inactive' ? 'inactive' : 'active';

    const { data: branch } = await c.supabase
      .from('branches')
      .select('id,status')
      .eq('id', id)
      .eq('business_id', c.businessId)
      .single();

    if (!branch) {
      return NextResponse.json(
        { error: 'Branch not found.' },
        { status: 404 }
      );
    }

    if (status === 'active' && branch.status !== 'active') {
      const {
        data: limits,
        error: limitError,
      } = await c.supabase.rpc('waypoint_expansion_entitlements', {
        p_business_id: c.businessId,
      });

      if (limitError || !limits) {
        return NextResponse.json(
          {
            error: `Unable to verify branch slots: ${
              limitError?.message || 'No entitlement data returned.'
            }`,
          },
          { status: 503 }
        );
      }

      if (
        Number(limits.active_branches) >=
        Number(limits.branch_limit)
      ) {
        return NextResponse.json(
          {
            error: `All ${limits.branch_limit} branch slots are in use. Purchase a branch expansion before reactivating this location.`,
            code: 'BRANCH_ENTITLEMENT_LIMIT',
          },
          { status: 409 }
        );
      }
    }

    if (status === 'inactive' && branch.status === 'active') {
      const { count } = await c.supabase
        .from('branches')
        .select('id', { count: 'exact', head: true })
        .eq('business_id', c.businessId)
        .eq('status', 'active');

      if ((count || 0) <= 1) {
        return NextResponse.json(
          {
            error: 'A workspace must always have at least one active branch.',
          },
          { status: 409 }
        );
      }
    }

    const { error } = await c.supabase
      .from('branches')
      .update({ status })
      .eq('id', id)
      .eq('business_id', c.businessId);

    if (error) {
      return NextResponse.json(
        { error: error.message },
        { status: 400 }
      );
    }

    return NextResponse.json({ success: true });
  }

  // ----------------------------------------------------
  // Create team member
  // ----------------------------------------------------

  if (body.action === 'create_member') {
    const fullName = String(body.fullName || '').trim();
    const email = String(body.email || '').trim().toLowerCase();
    const roleId = String(body.roleId || '');
    const branchIds = normalizeBranchIds(body.branchIds);

    if (!branchIds.length) {
      return NextResponse.json(
        {
          error: 'Assign this team member to at least one active branch.',
        },
        { status: 400 }
      );
    }

    if (
      fullName.length < 2 ||
      !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) ||
      !roleId
    ) {
      return NextResponse.json(
        { error: 'Enter a name, valid email, and role.' },
        { status: 400 }
      );
    }

    const secret =
      process.env.SUPABASE_SECRET_KEY ||
      process.env.SUPABASE_SERVICE_ROLE_KEY;

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;

    if (!secret || !url) {
      return NextResponse.json(
        {
          error:
            'Server configuration needs SUPABASE_SECRET_KEY. Do not expose it in the browser.',
        },
        { status: 500 }
      );
    }

    const admin = createAdminClient(url, secret, {
      auth: {
        autoRefreshToken: false,
        persistSession: false,
      },
    });

    // Verify workspace seat entitlements.
    const {
      data: currentEntitlements,
      error: entitlementError,
    } = await c.supabase.rpc('waypoint_expansion_entitlements', {
      p_business_id: c.businessId,
    });

    if (entitlementError || !currentEntitlements) {
      return NextResponse.json(
        {
          error: `Unable to verify workspace seat entitlements: ${
            entitlementError?.message || 'No entitlement data returned.'
          }`,
        },
        { status: 503 }
      );
    }

    // Validate branch assignments.
    const {
      data: validBranches,
      error: branchValidationError,
    } = await admin
      .from('branches')
      .select('id')
      .eq('business_id', c.businessId)
      .eq('status', 'active')
      .in('id', branchIds);

    if (branchValidationError) {
      return NextResponse.json(
        {
          error: `Unable to validate branches: ${branchValidationError.message}`,
        },
        { status: 400 }
      );
    }

    if ((validBranches || []).length !== branchIds.length) {
      return NextResponse.json(
        {
          error: 'One or more selected branches are unavailable or inactive.',
        },
        { status: 400 }
      );
    }

    // Validate the selected role.
    const { data: role, error: roleError } = await c.supabase
      .from('roles')
      .select('id,role_key')
      .eq('id', roleId)
      .eq('business_id', c.businessId)
      .single();

    if (roleError || !role) {
      return NextResponse.json(
        { error: 'Selected role is not available in this workspace.' },
        { status: 400 }
      );
    }

    if (role.role_key === 'owner') {
      return NextResponse.json(
        {
          error:
            'The owner role cannot be assigned to an additional team member here.',
        },
        { status: 400 }
      );
    }

    // Look for an existing Supabase Auth account.
    const { data: listed, error: listError } =
      await admin.auth.admin.listUsers({
        page: 1,
        perPage: 1000,
      });

    if (listError) {
      return NextResponse.json(
        { error: listError.message },
        { status: 502 }
      );
    }

    let authUser: any =
      listed.users.find(
        (u) => u.email?.toLowerCase() === email
      ) || null;

    const { data: existingTargetMembership } = authUser
      ? await c.supabase
          .from('business_memberships')
          .select('id,status')
          .eq('business_id', c.businessId)
          .eq('user_id', authUser.id)
          .maybeSingle()
      : { data: null };

    // Check the seat limit before creating or activating a member.
    if (
      existingTargetMembership?.status !== 'active' &&
      Number(currentEntitlements.active_users) >=
        Number(currentEntitlements.user_limit)
    ) {
      return NextResponse.json(
        {
          error: `Your workspace has used all ${currentEntitlements.user_limit} available member seats. Purchase additional staff seats or an expansion bundle to add another member.`,
          code: 'USER_ENTITLEMENT_LIMIT',
          entitlements: currentEntitlements,
        },
        { status: 409 }
      );
    }

    const temporaryPassword = generateTemporaryPassword();

    // --------------------------------------------------
    // Existing Supabase Auth account
    // --------------------------------------------------

    if (authUser) {
      const { data: existingMembership } = await c.supabase
        .from('business_memberships')
        .select('id,status')
        .eq('business_id', c.businessId)
        .eq('user_id', authUser.id)
        .maybeSingle();

      if (existingMembership?.status === 'active') {
        return NextResponse.json(
          {
            error:
              'This person is already an active member of this workspace.',
          },
          { status: 409 }
        );
      }

      if (existingMembership) {
        const { error } = await admin
          .from('business_memberships')
          .update({
            role_id: roleId,
            status: 'active',
            joined_at: new Date().toISOString(),
          })
          .eq('id', existingMembership.id)
          .eq('business_id', c.businessId)
          .eq('user_id', authUser.id);

        if (error) {
          return NextResponse.json(
            { error: error.message },
            { status: 400 }
          );
        }
      } else {
        const { error } = await admin
          .from('business_memberships')
          .insert({
            business_id: c.businessId,
            user_id: authUser.id,
            role_id: roleId,
            status: 'active',
            joined_at: new Date().toISOString(),
          });

        if (error) {
          return NextResponse.json(
            { error: error.message },
            { status: 400 }
          );
        }
      }

      // Retrieve the membership and explicitly check for null.
      const {
        data: activeMembership,
        error: activeMembershipError,
      } = await admin
        .from('business_memberships')
        .select('id')
        .eq('business_id', c.businessId)
        .eq('user_id', authUser.id)
        .maybeSingle();

      if (activeMembershipError || !activeMembership) {
        return NextResponse.json(
          {
            error:
              activeMembershipError?.message ||
              'Membership could not be found after activation.',
          },
          { status: 500 }
        );
      }

      const branchSave = await saveMemberBranches(
        admin,
        c.businessId,
        activeMembership.id,
        branchIds
      );

      if (branchSave.error) {
        return NextResponse.json(
          {
            error: `Membership is active, but branch assignment failed: ${branchSave.error}`,
          },
          { status: 500 }
        );
      }

      // Keep existing credentials and update profile information.
      await admin.auth.admin.updateUserById(authUser.id, {
        user_metadata: {
          ...(authUser.user_metadata || {}),
          full_name: fullName,
        },
      });

      const { error: profileError } = await admin
        .from('profiles')
        .upsert(
          {
            id: authUser.id,
            full_name: fullName,
            email,
          },
          { onConflict: 'id' }
        );

      if (profileError) {
        return NextResponse.json(
          {
            error: `Membership was created, but the member profile could not be saved: ${profileError.message}`,
          },
          { status: 500 }
        );
      }

      return NextResponse.json({
        success: true,
        member: {
          id: authUser.id,
          fullName,
          email,
          role: role.role_key,
        },
        existingAccount: true,
        mustChangePassword: false,
      });
    }

    // --------------------------------------------------
    // New Supabase Auth account
    // --------------------------------------------------

    const { data, error } = await admin.auth.admin.createUser({
      email,
      password: temporaryPassword,
      email_confirm: true,
      app_metadata: {
        must_change_password: true,
      },
      user_metadata: {
        full_name: fullName,
        created_by_workspace_owner: c.user.id,
      },
    });

    if (error || !data.user) {
      return NextResponse.json(
        {
          error: error?.message || 'Could not create the account.',
        },
        { status: 502 }
      );
    }

    authUser = data.user;

    const { error: profileError } = await admin
      .from('profiles')
      .upsert(
        {
          id: authUser.id,
          full_name: fullName,
          email,
        },
        { onConflict: 'id' }
      );

    if (profileError) {
      await admin.auth.admin.deleteUser(authUser.id);

      return NextResponse.json(
        {
          error: `Could not create the member profile: ${profileError.message}`,
        },
        { status: 400 }
      );
    }

    const { error: memberError } = await admin
      .from('business_memberships')
      .insert({
        business_id: c.businessId,
        user_id: authUser.id,
        role_id: roleId,
        status: 'active',
        joined_at: new Date().toISOString(),
      });

    if (memberError) {
      await admin.auth.admin.deleteUser(authUser.id);

      return NextResponse.json(
        { error: memberError.message },
        { status: 400 }
      );
    }

    // Retrieve the newly created membership and check for null.
    const {
      data: newMembership,
      error: newMembershipError,
    } = await admin
      .from('business_memberships')
      .select('id')
      .eq('business_id', c.businessId)
      .eq('user_id', authUser.id)
      .maybeSingle();

    if (newMembershipError || !newMembership) {
      await admin
        .from('business_memberships')
        .delete()
        .eq('business_id', c.businessId)
        .eq('user_id', authUser.id);

      await admin.auth.admin.deleteUser(authUser.id);

      return NextResponse.json(
        {
          error:
            newMembershipError?.message ||
            'Could not retrieve the newly created membership.',
        },
        { status: 500 }
      );
    }

    const branchSave = await saveMemberBranches(
      admin,
      c.businessId,
      newMembership.id,
      branchIds
    );

    if (branchSave.error) {
      await admin
        .from('business_membership_branches')
        .delete()
        .eq('membership_id', newMembership.id);

      await admin
        .from('business_memberships')
        .delete()
        .eq('id', newMembership.id);

      await admin.auth.admin.deleteUser(authUser.id);

      return NextResponse.json(
        {
          error: `Could not assign branches: ${branchSave.error}`,
        },
        { status: 400 }
      );
    }

    return NextResponse.json({
      success: true,
      member: {
        id: authUser.id,
        fullName,
        email,
        role: role.role_key,
      },
      temporaryPassword,
      existingAccount: false,
      mustChangePassword: true,
    });
  }

  return NextResponse.json(
    { error: 'Unknown action.' },
    { status: 400 }
  );
}
