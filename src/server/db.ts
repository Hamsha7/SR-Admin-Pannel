import postgres from 'postgres';

declare global {
  // eslint-disable-next-line no-var
  var __srSql: postgres.Sql | undefined;
}

function create() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Missing DATABASE_URL. See .env.example.');
  return postgres(url, {
    // Supabase's transaction pooler (port 6543) and RDS Proxy don't support prepared statements.
    prepare: false,
    max: Number(process.env.DB_POOL_MAX ?? 5),
    idle_timeout: 20,
    transform: postgres.camel,
    onnotice: () => {},
  });
}

/** Lazily created so `next build` works without a database. */
export const sql: postgres.Sql = new Proxy((() => {}) as unknown as postgres.Sql, {
  get(_t, prop) {
    globalThis.__srSql ??= create();
    return Reflect.get(globalThis.__srSql, prop);
  },
  apply(_t, _this, args) {
    globalThis.__srSql ??= create();
    return Reflect.apply(globalThis.__srSql as unknown as (...a: unknown[]) => unknown, undefined, args);
  },
});

export type Tx = postgres.TransactionSql;
export type Q = postgres.Sql | postgres.TransactionSql;
