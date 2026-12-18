import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { findDuplicates } from '@/lib/ai';
import { Pill } from '@/components/ui';

export default async function Knowledge({ searchParams }: { searchParams: { q?: string } }) {
  await requireSession();
  const q = searchParams.q?.trim() ?? '';
  const rows = db().prepare(`SELECT c.id, c.title, c.problem, c.outcome, c.domain, d.name dept, c.closed_at, sd.decision, sd.rationale, sd.lessons, sd.route, st.name startup
    FROM challenges c JOIN departments d ON d.id=c.department_id JOIN pilots p ON p.challenge_id=c.id JOIN scale_decisions sd ON sd.pilot_id=p.id JOIN applications a ON a.id=p.application_id JOIN startups st ON st.id=a.startup_id ORDER BY c.closed_at DESC`).all() as any[];
  let shown = rows;
  if (q) { const sim = findDuplicates(q, rows.map(r => ({ id: r.id, title: r.title, status: r.decision, text: `${r.title} ${r.problem} ${r.outcome} ${r.lessons} ${r.domain}` })), 0.05); shown = sim.map(x => rows.find(r => r.id === x.id)); }
  const col: Record<string, 'green' | 'blue' | 'red' | 'amber'> = { scale: 'green', modify: 'blue', reject: 'red', failed_as_designed: 'amber' };
  return <><h1>Cross-department knowledge base</h1><p className="muted">Past pilots and what they taught us, so departments do not repeat the same challenge or the same mistake. Failed-as-designed is a valid outcome.</p>
    <form className="card row"><input name="q" defaultValue={q} placeholder="Describe a problem to find similar past pilots (semantic search)" style={{ flex: 1 }} /><button className="btn">Search</button></form>
    {shown.map(r => <div key={r.id} className="card"><div className="row"><h3 style={{ margin: 0 }}><Link href={`/challenges/${r.id}`}>{r.title}</Link></h3><Pill c={col[r.decision]}>{r.decision.replace(/_/g, ' ')}</Pill></div>
      <p className="muted">{r.dept} · {r.startup} · closed {r.closed_at?.slice(0, 10)}</p><p>{r.rationale}</p>{r.lessons && <p><b>Lessons:</b> {r.lessons}</p>}</div>)}
    {!shown.length && <p className="muted">No matching past pilots.</p>}</>;
}
