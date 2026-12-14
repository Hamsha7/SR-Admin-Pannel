/**
 * Creates (or promotes) an admin. Run once to make the first owner:
 *   npm run admin:create -- you@example.com "a-strong-password" owner "Your Name"
 */
import './_env';
import { createAuthUserWithServiceRole } from '../src/providers/supabase/auth-admin';
import { sql } from '../src/server/db';

const [email, password, role = 'owner', name = ''] = process.argv.slice(2);
if (!email || !password) {
  console.error('Usage: npm run admin:create -- <email> <password> [role] [name]');
  process.exit(1);
}
if (!['owner', 'admin', 'catalog_editor', 'content_editor', 'support', 'viewer'].includes(role)) throw new Error('Unknown role');
const id =
  process.env.AUTH_PROVIDER === 'dev'
    ? crypto.randomUUID()
    : await createAuthUserWithServiceRole(email, password);
await sql`insert into admin_users (user_id, email, name, role) values (${id}, ${email.toLowerCase()}, ${name}, ${role})
          on conflict (email) do update set role = excluded.role, is_active = true`;
console.log(`${email} is now ${role}. Sign in at /login.`);
await sql.end();
