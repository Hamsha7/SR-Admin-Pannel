/**
 * Names (never values) of required settings that are missing or invalid. Used to show a clear message on a fresh
 * deployment instead of a bare "Internal Server Error". Edge-safe: no Node APIs.
 */
export function configProblems(): string[] {
  const env = process.env;
  const problems: string[] = [];
  const need = (name: string) => {
    if (!env[name] || !env[name]!.trim()) problems.push(`${name} is not set`);
  };
  need('DATABASE_URL');
  const auth = env.AUTH_PROVIDER ?? 'supabase';
  const storage = env.STORAGE_PROVIDER ?? 'supabase';
  if (auth === 'supabase' || storage === 'supabase') {
    need('SUPABASE_URL');
    need('SUPABASE_ANON_KEY');
    need('SUPABASE_SERVICE_ROLE_KEY');
  }
  if (env.NODE_ENV === 'production') {
    if (auth === 'dev') problems.push('AUTH_PROVIDER=dev only works on a laptop; set it to supabase');
    if (storage === 'local') problems.push('STORAGE_PROVIDER=local only works on a laptop; set it to supabase');
  }
  if (env.SUPABASE_URL && !/^https:\/\/[^/]+$/.test(env.SUPABASE_URL.trim().replace(/\/$/, ''))) {
    problems.push('SUPABASE_URL must look like https://<project-ref>.supabase.co');
  }
  if (env.DATABASE_URL && !/^postgres(ql)?:\/\//.test(env.DATABASE_URL.trim())) {
    problems.push('DATABASE_URL must start with postgresql://');
  }
  return problems;
}

export function configErrorPage(problems: string[]) {
  const items = problems.map((p) => `<li><code>${p.replace(/[<>&]/g, '')}</code></li>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><title>Setup needed · Saint Roman Admin</title>
<style>body{font-family:system-ui,sans-serif;max-width:640px;margin:10vh auto;padding:0 20px;color:#1a1c1a}code{background:#f3efe8;padding:2px 6px;border-radius:4px}li{margin:6px 0}</style></head>
<body><h1>Setup needed</h1><p>The admin panel is missing some settings:</p><ul>${items}</ul>
<p>On Vercel: <b>Project → Settings → Environment Variables</b>, add them (see <code>.env.example</code> in the repo), then <b>Deployments → ⋯ → Redeploy</b>. Variables only take effect after a redeploy.</p></body></html>`;
}
