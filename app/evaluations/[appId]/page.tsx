import { requireSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { getSettings } from '@/lib/settings';
import { evaluateAction, conflictAction } from '@/lib/actions';
import { Flash, Back, inr } from '@/components/ui';

export default async function Score({ params, searchParams }: { params: { appId: string }; searchParams: any }) {
  const s = await requireSession();
  const d = db();
  const a = d.prepare('SELECT a.*, st.name startup, st.description, st.tech_readiness, st.stage sstage, st.recognition FROM applications a JOIN startups st ON st.id=a.startup_id WHERE a.id=?').get(Number(params.appId)) as any;
  const asg = a && (d.prepare("SELECT * FROM eval_assignments WHERE application_id=? AND evaluator_id=? AND status='assigned'").get(a.id, s.id) as any);
  if (!a || !asg) return <><Back href="/evaluations">My evaluations</Back><div className="flash err">You are not assigned to this application, or it has already been scored.</div></>;
  const c = d.prepare('SELECT * FROM challenges WHERE id=?').get(a.challenge_id) as any;
  const rubric = getSettings().rubric;
  return <><Back href="/evaluations">My evaluations</Back><Flash searchParams={searchParams} />
    <h1>Score: {a.startup}</h1><p className="muted">Challenge: {c.title}</p>
    <div className="grid g2"><div className="card"><h2>Challenge outcome</h2><p>{c.outcome || c.problem}</p><p className="muted">Budget cap {inr(c.budget)}</p></div>
      <div className="card"><h2>Proposal</h2><p>{a.proposal}</p><p className="muted">{a.startup} · TRL {a.tech_readiness}/9 · stage {a.sstage} · proposed cost {inr(a.proposed_cost)}</p><p className="muted">{a.description}</p></div></div>
    <div className="card"><h2>Rubric (1 to 10)</h2>
      <form action={evaluateAction}><input type="hidden" name="application" value={a.id} /><input type="hidden" name="back" value={`/evaluations/${a.id}`} />
        <div className="grid g3">{rubric.map(r => <div key={r.key}><label htmlFor={r.key}>{r.label} <span className="muted">({r.weight}%)</span></label><input id={r.key} name={r.key} type="number" min={1} max={10} step="any" required /></div>)}</div>
        <label htmlFor="comment">Comment</label><textarea id="comment" name="comment" /><p><button className="btn">Submit score</button></p></form></div>
    <details className="card"><summary>Declare a conflict of interest</summary><form action={conflictAction}><input type="hidden" name="assignment" value={asg.id} /><input type="hidden" name="back" value={`/evaluations/${a.id}`} />
      <label htmlFor="note">Describe the conflict. You will be removed and a replacement assigned.</label><input id="note" name="note" required /><p><button className="btn red sm">Declare conflict</button></p></form></details></>;
}
