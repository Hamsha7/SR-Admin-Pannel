/** Applies db/migrations/*.sql in order, once each (tracked in schema_migrations). Works on Supabase or RDS. */
import './_env';
import { readdirSync, readFileSync } from 'node:fs';
import postgres from 'postgres';

const url = process.env.DATABASE_URL;
if (!url) throw new Error('Set DATABASE_URL in .env.local');
const sql = postgres(url, { prepare: false, onnotice: () => {} });

await sql`create table if not exists schema_migrations (name text primary key, applied_at timestamptz not null default now())`;
const done = new Set((await sql`select name from schema_migrations`).map((r) => r.name as string));
const files = readdirSync('db/migrations').filter((f) => f.endsWith('.sql')).sort();
for (const f of files) {
  if (done.has(f)) continue;
  console.log(`→ ${f}`);
  await sql.begin(async (tx) => {
    await tx.unsafe(readFileSync(`db/migrations/${f}`, 'utf8'));
    await tx`insert into schema_migrations (name) values (${f})`;
  });
}
// keep the migrations table private too
await sql.unsafe(`alter table schema_migrations enable row level security`);
console.log('Migrations up to date.');
await sql.end();
