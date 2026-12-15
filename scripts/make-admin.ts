import 'dotenv/config';
import { getSupabaseAdminClient } from '../lib/supabase/admin';
import type { UserRole } from '../lib/supabase/types';

const ALLOWED_ROLES: UserRole[] = ['user', 'support', 'editor', 'admin', 'super_admin'];

async function main() {
  const email = process.argv[2]?.trim().toLowerCase();
  const targetRole = (process.argv[3]?.trim() || 'super_admin') as UserRole;

  if (!email || !email.includes('@')) {
    console.error('Usage: npm run admin:promote -- <user-email> [super_admin|admin|editor|support|user]');
    console.error('\nOr run this SQL in the Supabase SQL Editor:');
    console.error("  UPDATE public.profiles SET role = 'super_admin' WHERE email = 'you@example.com';");
    process.exit(1);
  }

  if (!ALLOWED_ROLES.includes(targetRole)) {
    console.error(`Invalid role "${targetRole}". Must be one of: ${ALLOWED_ROLES.join(', ')}`);
    process.exit(1);
  }

  const supabase = getSupabaseAdminClient();

  const { data: profile, error: lookupError } = await supabase
    .from('profiles')
    .select('id, email, role')
    .eq('email', email)
    .maybeSingle();

  if (lookupError) {
    throw new Error(`Failed to look up profile: ${lookupError.message}`);
  }

  if (!profile) {
    console.error(`No profile found for email "${email}". Ensure the user has signed up first.`);
    process.exit(1);
  }

  const { error: updateError } = await supabase
    .from('profiles')
    .update({ role: targetRole })
    .eq('id', profile.id);

  if (updateError) {
    throw new Error(`Failed to update role: ${updateError.message}`);
  }

  await supabase.from('admin_logs').insert({
    actor_id: profile.id,
    actor_email: email,
    actor_role: targetRole,
    action: 'role.promote',
    entity_type: 'profile',
    entity_id: profile.id,
    summary: `Promoted ${email} from ${profile.role} to ${targetRole} via CLI script`,
    metadata: { previous_role: profile.role, new_role: targetRole },
  });

  console.log(`Success: ${email} (${profile.id}) is now "${targetRole}".`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
