import { sql, type Q } from './db';

export interface Actor {
  id: string;
  email: string;
}

export async function audit(
  q: Q,
  actor: Actor | null,
  action: string,
  entity: string,
  entityId: string | null,
  before: unknown = null,
  after: unknown = null,
) {
  await q`
    insert into audit_log (actor_id, actor_email, action, entity, entity_id, before, after)
    values (${actor?.id ?? null}, ${actor?.email ?? 'system'}, ${action}, ${entity}, ${entityId},
            ${before === null ? null : sql.json(before as any)}, ${after === null ? null : sql.json(after as any)})`;
}
