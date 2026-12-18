import { requireSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { verifyChain } from '@/lib/audit';
import { Pill } from '@/components/ui';

export default async function Audit({ searchParams }: { searchParams: { entity?: string; id?: string } }) {
  const s = await requireSession();
  if (s.role !== 'admin') return <div className="flash err">Administrators only.</div>;
  const chain = verifyChain();
  const where = searchParams.entity ? 'WHERE entity=?' + (searchParams.id ? ' AND entity_id=?' : '') : '';
  const args = searchParams.entity ? (searchParams.id ? [searchParams.entity, Number(searchParams.id)] : [searchParams.entity]) : [];
  const rows = db().prepare(`SELECT * FROM audit_events ${where} ORDER BY id DESC LIMIT 300`).all(...args) as any[];
  return <><h1>Audit log</h1><p>{chain.ok ? <Pill c="green">Hash chain intact over {chain.count} events</Pill> : <Pill c="red">Chain broken at event {chain.brokenAt}</Pill>} <span className="muted">Append-only: the database rejects edits and deletes, and every event includes the hash of the one before it.</span></p>
    <div className="card" style={{ overflowX: 'auto' }}><table><thead><tr><th>#</th><th>Time</th><th>Who</th><th>Action</th><th>Entity</th><th>Detail</th></tr></thead><tbody>
      {rows.map(r => <tr key={r.id}><td>{r.id}</td><td>{r.ts.replace('T', ' ').slice(0, 19)}</td><td>{r.actor_name}<br /><span className="muted">{r.actor_role}</span></td><td>{r.action === 'ai_suggestion' ? <Pill c="blue">ai_suggestion</Pill> : r.action}</td><td>{r.entity} {r.entity_id ?? ''}</td><td className="muted" style={{ maxWidth: 380, wordBreak: 'break-word' }}>{r.detail?.slice(0, 220)}</td></tr>)}</tbody></table></div></>;
}
