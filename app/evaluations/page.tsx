import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { Flash, Pill } from '@/components/ui';

export default async function Evaluations({ searchParams }: { searchParams: any }) {
  const s = await requireSession();
  if (s.role !== 'evaluator') return <div className="flash err">This page is for evaluators.</div>;
  const rows = db().prepare(`SELECT e.id, e.status, a.id app_id, c.title, c.stage, st.name startup FROM eval_assignments e JOIN applications a ON a.id=e.application_id JOIN challenges c ON c.id=a.challenge_id JOIN startups st ON st.id=a.startup_id
    WHERE e.evaluator_id=? ORDER BY e.id DESC`).all(s.id) as any[];
  return <><Flash searchParams={searchParams} /><h1>My evaluations</h1><p className="muted">You were assigned at random. Declare any conflict of interest before scoring.</p>
    <div className="card"><table><thead><tr><th>Challenge</th><th>Startup</th><th>Status</th><th></th></tr></thead><tbody>
      {rows.map(r => <tr key={r.id}><td>{r.title}</td><td>{r.startup}</td><td><Pill c={r.status === 'scored' ? 'green' : r.status === 'conflict' ? 'red' : 'amber'}>{r.status}</Pill></td>
        <td>{r.status === 'assigned' && r.stage === 5 && <Link className="btn sm" href={`/evaluations/${r.app_id}`}>Score</Link>}</td></tr>)}
      {!rows.length && <tr><td colSpan={4} className="muted">No assignments yet.</td></tr>}</tbody></table></div></>;
}
