import postgres from 'postgres';

declare global {
  // eslint-disable-next-line no-var
  var __srSql: postgres.Sql | undefined;
}

/**
 * Supabase's transaction pooler (Supavisor, port 6543) stalls when a client pipelines several queries on one
 * connection (postgres.js does that by default once queries queue up). In transaction mode we therefore turn
 * pipelining off and run transactions on a reserved connection. Session mode (5432) and direct connections keep
 * the defaults. Force either mode with DB_POOL_MODE=transaction|session.
 */
export function isTransactionPooler(url: string) {
  const mode = process.env.DB_POOL_MODE?.toLowerCase();
  if (mode === 'transaction') return true;
  if (mode === 'session') return false;
  try {
    return new URL(url).port === '6543';
  } catch {
    return /:6543\//.test(url);
  }
}

export function dbOptions(url: string): postgres.Options<{}> {
  const txMode = isTransactionPooler(url);
  return {
    // Transaction poolers (Supavisor 6543, RDS Proxy, PgBouncer) don't support named prepared statements.
    prepare: false,
    max: Number(process.env.DB_POOL_MAX ?? (txMode ? 8 : 5)),
    idle_timeout: 20,
    connect_timeout: 15,
    max_lifetime: 60 * 10,
    ...(txMode ? { max_pipeline: 0 } : {}),
    onnotice: () => {},
  };
}

function create() {
  const url = process.env.DATABASE_URL;
  if (!url) throw new Error('Missing DATABASE_URL. See .env.example.');
  const inst = postgres(url, { ...dbOptions(url), transform: postgres.camel });
  if (!isTransactionPooler(url)) return inst;

  // With max_pipeline: 0, postgres.js's own sql.begin() cannot reserve its connection, so we do it here.
  const begin = async (...args: unknown[]) => {
    const fn = args.find((a) => typeof a === 'function') as (tx: postgres.Sql) => unknown;
    const c = await inst.reserve();
    try {
      await c`begin`;
      const result = await fn(c);
      const out = Array.isArray(result) ? await Promise.all(result) : await result;
      await c`commit`;
      return out;
    } catch (e) {
      await c`rollback`.catch(() => {});
      throw e;
    } finally {
      c.release();
    }
  };
  return new Proxy(inst, {
    get(t, prop, r) {
      if (prop === 'begin') return begin;
      return Reflect.get(t, prop, r);
    },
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
