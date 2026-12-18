import crypto from 'crypto';
import { db, now } from './db';

export type Actor = { id: number | null; name: string; role: string } | null;

export function audit(actor: Actor, action: string, entity: string, entityId: number | null, detail: unknown = {}) {
  const d = db();
  const last = d.prepare('SELECT hash FROM audit_events ORDER BY id DESC LIMIT 1').get() as { hash: string } | undefined;
  const prev = last?.hash ?? 'GENESIS';
  const ts = now();
  const det = JSON.stringify(detail ?? {});
  const hash = crypto.createHash('sha256')
    .update([prev, ts, actor?.id ?? '', actor?.role ?? 'system', action, entity, entityId ?? '', det].join('|')).digest('hex');
  d.prepare(`INSERT INTO audit_events (ts, actor_id, actor_name, actor_role, action, entity, entity_id, detail, prev_hash, hash)
             VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .run(ts, actor?.id ?? null, actor?.name ?? 'System', actor?.role ?? 'system', action, entity, entityId, det, prev, hash);
}

export function verifyChain(): { ok: boolean; count: number; brokenAt?: number } {
  const rows = db().prepare('SELECT * FROM audit_events ORDER BY id').all() as any[];
  let prev = 'GENESIS';
  for (const r of rows) {
    const h = crypto.createHash('sha256')
      .update([prev, r.ts, r.actor_id ?? '', r.actor_role ?? 'system', r.action, r.entity, r.entity_id ?? '', r.detail].join('|')).digest('hex');
    if (r.prev_hash !== prev || r.hash !== h) return { ok: false, count: rows.length, brokenAt: r.id };
    prev = r.hash;
  }
  return { ok: true, count: rows.length };
}
