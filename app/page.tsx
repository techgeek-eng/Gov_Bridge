import Link from 'next/link';
import { redirect } from 'next/navigation';
import { requireSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { computeStats, visibleChallenges } from '@/lib/queries';
import { verifyChain } from '@/lib/audit';
import { Flash, StatusBadge, TierBadge, inr } from '@/components/ui';

const all = (sql: string, ...p: any[]) => db().prepare(sql).all(...p) as any[];
const NEXT: Record<string, string> = {
  draft: 'Complete and submit for approval', pending_approval: 'Waiting for approval', approved: 'Publish to startups', published: 'Review applications and run eligibility screening', screened: 'Start expert evaluation',
  evaluation: 'Select a startup', pilot_design: 'Design the pilot', contracting: 'Sign the agreement', executing: 'Pilot running', validation: 'Verify milestones and release payments', scale_decision: 'Record the scale-up decision', closed: 'Closed',
};

export default async function Dashboard({ searchParams }: { searchParams: any }) {
  const s = await requireSession();
  const st = computeStats();
  const mine = visibleChallenges(s);
  const x = (v: number | null, u = '') => (v == null ? '—' : v + u);

  let todo: React.ReactNode = null;
  if (s.role === 'evaluator') {
    const q = all(`SELECT e.id, a.id app_id, c.title, st.name startup FROM eval_assignments e JOIN applications a ON a.id=e.application_id JOIN challenges c ON c.id=a.challenge_id JOIN startups st ON st.id=a.startup_id
      WHERE e.evaluator_id=? AND e.status='assigned' AND c.stage=5`, s.id);
    todo = <div className="card"><h2>Your evaluation queue</h2>{q.length ? <table><tbody>{q.map(r => <tr key={r.id}><td>{r.title}</td><td>{r.startup}</td><td><Link className="btn sm" href={`/evaluations/${r.app_id}`}>Score</Link></td></tr>)}</tbody></table> : <p className="muted">Nothing waiting for you.</p>}</div>;
  } else if (s.role === 'validator') {
    const q = all(`SELECT m.id, m.title, p.id pid, c.title ct FROM milestones m JOIN pilots p ON p.id=m.pilot_id JOIN challenges c ON c.id=p.challenge_id WHERE m.status='submitted'`);
    todo = <div className="card"><h2>Evidence awaiting independent validation</h2>{q.length ? <table><tbody>{q.map(r => <tr key={r.id}><td>{r.ct}</td><td>{r.title}</td><td><Link className="btn sm" href={`/pilots/${r.pid}`}>Open</Link></td></tr>)}</tbody></table> : <p className="muted">Nothing waiting for you.</p>}</div>;
  } else if (s.role === 'startup') {
    const open = mine.filter(c => c.stage === 3 && !db().prepare('SELECT 1 FROM applications WHERE challenge_id=? AND startup_id=?').get(c.id, s.startup_id));
    const apps = all(`SELECT a.status, c.title, c.id cid, p.id pid FROM applications a JOIN challenges c ON c.id=a.challenge_id LEFT JOIN pilots p ON p.challenge_id=c.id WHERE a.startup_id=? ORDER BY a.id DESC`, s.startup_id);
    todo = <div className="grid g2">
      <div className="card"><h2>Open challenges you can apply to</h2>{open.length ? open.map(c => <div key={c.id} className="kpi"><span>{c.title}<br /><span className="muted">{c.dept} · budget up to {inr(c.budget)}</span></span><Link className="btn sm" href={`/challenges/${c.id}`}>View</Link></div>) : <p className="muted">No open challenges right now.</p>}</div>
      <div className="card"><h2>Your applications</h2>{apps.length ? apps.map((a, i) => <div key={i} className="kpi"><span>{a.title}</span><span><span className="badge b-blue">{a.status}</span> <Link href={a.pid ? `/pilots/${a.pid}` : `/challenges/${a.cid}`}>open</Link></span></div>) : <p className="muted">You have not applied yet.</p>}</div></div>;
  } else if (s.role === 'admin') {
    const pend = mine.filter(c => c.status === 'pending_approval');
    const chain = verifyChain();
    todo = <div className="grid g2">
      <div className="card"><h2>Awaiting your approval</h2>{pend.length ? pend.map(c => <div key={c.id} className="kpi"><span>{c.title} <TierBadge tier={c.tier} /></span><Link className="btn sm" href={`/challenges/${c.id}`}>Review</Link></div>) : <p className="muted">No approvals pending.</p>}</div>
      <div className="card"><h2>Audit log integrity</h2><p>{chain.ok ? <span className="badge b-green">Chain intact</span> : <span className="badge b-red">Broken at event {chain.brokenAt}</span>} {chain.count} events recorded.</p><Link href="/audit">Open audit log</Link></div></div>;
  }

  return <>
    <Flash searchParams={searchParams} />
    <h1>{s.role === 'officer' ? 'Department dashboard' : 'Dashboard'}</h1>
    <p className="muted">From government problem to validated purchase. AI assists, humans decide.</p>
    <div className="grid g4" style={{ marginBottom: '1rem' }}>
      <div className="stat"><b>{st.challenges}</b><span>Challenges ({st.open} active)</span></div>
      <div className="stat"><b>{x(st.daysToPilot, ' d')}</b><span>Average days, publication to signed pilot</span></div>
      <div className="stat"><b>{x(st.daysToPayment, ' d')}</b><span>Average days, payment ready to paid</span></div>
      <div className="stat"><b>{st.overdue}</b><span>Payments past SLA</span></div>
      <div className="stat"><b>{x(st.pilotSuccess, '%')}</b><span>Pilot success rate</span></div>
      <div className="stat"><b>{x(st.scaleRate, '%')}</b><span>Scale-up rate</span></div>
      <div className="stat"><b>{st.register}</b><span>Validated solutions</span></div>
      <div className="stat"><b>{st.startups}</b><span>Registered startups</span></div>
    </div>
    {todo}
    {s.role === 'officer' && <div className="row" style={{ marginBottom: '1rem' }}><Link className="btn" href="/challenges/new">+ New challenge</Link></div>}
    {(s.role === 'officer' || s.role === 'admin') && <div className="card"><h2>{s.role === 'officer' ? 'Your department\'s challenges' : 'All challenges'}</h2>
      <table><thead><tr><th>Challenge</th><th>Status</th><th>Tier</th><th>Next step</th></tr></thead><tbody>
        {mine.map(c => <tr key={c.id}><td><Link href={`/challenges/${c.id}`}>{c.title}</Link><br /><span className="muted">{c.dept}</span></td><td><StatusBadge status={c.status} /></td><td><TierBadge tier={c.tier} /></td><td>{NEXT[c.status]}</td></tr>)}
        {!mine.length && <tr><td colSpan={4} className="muted">No challenges yet.</td></tr>}</tbody></table></div>}
  </>;
}
