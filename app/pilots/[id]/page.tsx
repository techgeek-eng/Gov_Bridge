import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { db, today, daysBetween } from '@/lib/db';
import { runEscalations, agreementText, pathwayFor } from '@/lib/services';
import { getSettings } from '@/lib/settings';
import * as A from '@/lib/actions';
import { Flash, Back, Pill, StageTracker, TierBadge, inr, dateOnly } from '@/components/ui';

const all = (sql: string, ...p: any[]) => db().prepare(sql).all(...p) as any[];
const one = (sql: string, ...p: any[]) => db().prepare(sql).get(...p) as any;
const H = ({ id, back }: { id: number; back: string }) => <><input type="hidden" name="id" value={id} /><input type="hidden" name="back" value={back} /></>;

export default async function PilotPage({ params, searchParams }: { params: { id: string }; searchParams: any }) {
  const s = await requireSession();
  runEscalations();
  const p = one('SELECT * FROM pilots WHERE id=?', Number(params.id));
  if (!p) return <div className="flash err">Pilot not found.</div>;
  const c = one('SELECT c.*, d.name dept FROM challenges c JOIN departments d ON d.id=c.department_id WHERE c.id=?', p.challenge_id);
  const app = one('SELECT a.*, st.name startup FROM applications a JOIN startups st ON st.id=a.startup_id WHERE a.id=?', p.application_id);
  const isDept = (s.role === 'officer' && s.department_id === c.department_id) || s.role === 'admin';
  const isStartup = s.role === 'startup' && s.startup_id === app.startup_id;
  const isValidator = s.role === 'validator';
  if (!isDept && !isStartup && !isValidator) return <div className="flash err">This pilot is not visible to you.</div>;
  const back = `/pilots/${p.id}`;
  const ms = all('SELECT * FROM milestones WHERE pilot_id=? ORDER BY seq', p.id);
  const pays = all('SELECT * FROM payments WHERE pilot_id=?', p.id);
  const decision = one('SELECT * FROM scale_decisions WHERE pilot_id=?', p.id);
  const sla = getSettings().paymentSlaDays;
  const nextMs = ms.find(m => !m.is_advance && ['pending', 'failed'].includes(m.status));
  const signedDept = !!p.dept_signed_at, signedStartup = !!p.startup_signed_at;
  const canSign = p.status === 'contracting' && ((isDept && !signedDept && s.role === 'officer') || (isStartup && !signedStartup));
  const mc: Record<string, 'green' | 'amber' | 'red' | 'blue' | 'grey'> = { verified: 'green', submitted: 'amber', failed: 'red', pending: 'grey' };

  return <>
    <Back href={`/challenges/${c.id}`}>Challenge</Back><Flash searchParams={searchParams} />
    <div className="row"><h1 style={{ margin: 0 }}>Pilot: {c.title}</h1><span className="right row"><TierBadge tier={c.tier} /><Pill c={p.status === 'active' ? 'green' : 'blue'}>{p.status}</Pill></span></div>
    <p className="muted">{c.dept} with {app.startup} · {p.duration_months} months · sanction {inr(p.sanction_amount)} ({p.budget_head}, {p.sanction_ref})</p>
    <StageTracker stage={c.stage} closed={c.status === 'closed'} />

    <div className="grid g2">
      <div className="card"><h2>Pilot terms</h2><div className="kpi"><span>Route</span><span>{pathwayFor(c.tier).label}</span></div><div className="kpi"><span>Data</span><span>{p.data_class} · {p.data_mode} data in sandbox</span></div>
        <div className="kpi"><span>IP</span><span>{p.ip_clause}</span></div><div className="kpi"><span>Exit</span><span>{p.exit_conditions}</span></div></div>
      <div className="card"><h2>Agreement</h2><p>Department: {signedDept ? <Pill c="green">signed by {p.dept_signed_by}</Pill> : <Pill c="amber">pending</Pill>} · Startup: {signedStartup ? <Pill c="green">signed by {p.startup_signed_by}</Pill> : <Pill c="amber">pending</Pill>}</p>
        {canSign && <form action={A.signAction}><H id={p.id} back={back} /><button className="btn green">Sign agreement</button></form>}
        <details style={{ marginTop: '.6rem' }}><summary>View generated agreement</summary><pre className="doc">{agreementText(p.id)}</pre></details>
        <p><a href={`/api/doc/agreement/${p.id}`}>Download agreement</a></p></div>
    </div>

    <div className="card"><h2>Milestones, evidence and validation</h2>
      {ms.map(m => {
        const rep = one('SELECT r.*, u.name vname FROM validation_reports r JOIN users u ON u.id=r.validator_id WHERE r.milestone_id=? ORDER BY r.id DESC', m.id);
        return <div key={m.id} className="card cream">
          <div className="row"><b>{m.seq}. {m.title}</b><Pill c={mc[m.status] ?? 'grey'}>{m.status}</Pill>{m.is_advance ? <Pill c="blue">advance at signing</Pill> : null}<span className="right">{m.percent}% · {inr(m.amount)} · due {m.due_on}</span></div>
          {m.kpi_target != null && !m.is_advance && <p className="muted" style={{ margin: '.3rem 0' }}>KPI: {m.kpi_name} {m.kpi_direction === 'down' ? '≤' : '≥'} {m.kpi_target}</p>}
          {m.evidence_text && <p><b>Evidence from startup</b> ({dateOnly(m.evidence_at)}, reported value {m.evidence_value ?? '—'}): {m.evidence_text}</p>}
          {m.evidence_summary && <p className="muted"><b>AI summary (for the validator, not a decision):</b> {m.evidence_summary}</p>}
          {rep && <p><b>Validation by {rep.vname}:</b> measured {rep.measured_value} · KPI {rep.kpi_met ? <Pill c="green">met</Pill> : <Pill c="red">not met</Pill>}<br />{rep.findings}</p>}
          {isStartup && nextMs?.id === m.id && p.status === 'active' && <form action={A.evidenceAction}><H id={p.id} back={back} /><input type="hidden" name="milestone" value={m.id} />
            <label>Evidence against the KPI (what was done, how it was measured)</label><textarea name="text" required /><label>Measured value of {m.kpi_name}</label><input name="value" type="number" step="any" required /><p><button className="btn">Submit evidence</button></p></form>}
          {isValidator && m.status === 'submitted' && <form action={A.validateAction}><H id={p.id} back={back} /><input type="hidden" name="milestone" value={m.id} />
            <label>Your independently measured value of {m.kpi_name}</label><input name="measured" type="number" step="any" required />
            <label>Findings (what you checked)</label><textarea name="findings" required /><label>Recommendation</label><input name="recommendation" /><p className="muted">The KPI is judged against the locked target. You must not have evaluated this application.</p><p><button className="btn">Submit validation report</button></p></form>}
        </div>;
      })}
      {isDept && p.status === 'active' && <details><summary>Terminate pilot under exit conditions</summary><form action={A.terminateAction}><H id={p.id} back={back} /><label>Which exit condition was triggered?</label><textarea name="reason" required style={{ minHeight: 60 }} /><p><button className="btn red sm">Terminate pilot</button></p></form></details>}
    </div>

    <div className="card"><h2>Payments <span className="muted">(SLA: {sla} days after validation)</span></h2>
      {pays.length ? <table><thead><tr><th>Milestone</th><th>Amount</th><th>Ready</th><th>Due by</th><th>Status</th><th></th></tr></thead><tbody>
        {pays.map(y => { const m = ms.find(x => x.id === y.milestone_id); const left = daysBetween(today(), y.due_by);
          return <tr key={y.id}><td>{m?.seq}. {m?.title}</td><td>{inr(y.amount)}</td><td>{y.ready_on}</td><td>{y.due_by}</td>
            <td>{y.status === 'paid' ? <Pill c="green">paid {y.paid_on} ({daysBetween(y.ready_on, y.paid_on)} d) · {y.reference}</Pill> : left < 0 ? <Pill c="red">{-left} days overdue · escalated</Pill> : <Pill c="amber">{left} days left</Pill>}</td>
            <td>{isDept && y.status !== 'paid' && <form action={A.payAction}><H id={p.id} back={back} /><input type="hidden" name="payment" value={y.id} />
              <label className="chk"><input type="checkbox" name="c_sanction" />Sanction in place</label><label className="chk"><input type="checkbox" name="c_report" />Validation report attached</label><label className="chk"><input type="checkbox" name="c_invoice" />Invoice received</label>
              <input name="reference" placeholder="Treasury / payment reference" required /><button className="btn sm" style={{ marginTop: '.3rem' }}>Mark as released</button></form>}</td></tr>; })}</tbody></table> : <p className="muted">No payment is ready yet. A payment becomes ready when a milestone is verified.</p>}
      <p className="muted">Both sides see the same status. Release is recorded here for export to the state financial system; direct treasury integration is on the roadmap.</p></div>

    {isDept && ['completed', 'terminated'].includes(p.status) && !decision && <div className="card"><h2>Scale-up decision</h2>
      <p className="muted">Evidence-based decision. There is no automatic award to the pilot winner.</p>
      <form action={A.scaleAction}><H id={p.id} back={back} />
        <label>Decision</label><select name="decision"><option value="scale">Scale: route into a compliant purchase</option><option value="modify">Modify or extend the pilot</option><option value="reject">Reject</option><option value="failed_as_designed">Failed as designed (learning recorded without blame)</option></select>
        <label>Purchase route (for Scale)</label><select name="route"><option value="gem">GeM listing or purchase (catalogue fit)</option><option value="limited_tender">Limited tender among Validated Solutions Register vendors</option><option value="open_tender">Open tender, pilot evidence counts as a qualifying credential</option></select>
        <label>Rationale, based on the validation reports</label><textarea name="rationale" required />
        <label className="chk"><input type="checkbox" name="preference" />Give preference to the pilot winner (needs justification from the legal wing)</label>
        <label>Legal justification for any preference</label><input name="justification" />
        <label>Lessons learned (required for Reject and Failed-as-designed)</label><textarea name="lessons" style={{ minHeight: 60 }} />
        <p><button className="btn">Record decision</button></p></form></div>}
    {decision && <div className="card cream"><h2>Decision: {decision.decision.replace(/_/g, ' ')}{decision.route ? ` via ${decision.route.replace(/_/g, ' ')}` : ''}</h2><p>{decision.rationale}</p>
      {decision.preference_justification && <p><b>Preference justification (recorded):</b> {decision.preference_justification}</p>}{decision.lessons && <p><b>Lessons:</b> {decision.lessons}</p>}
      {decision.decision === 'scale' && <p><a className="btn sm" href={`/api/doc/pack/${c.id}`}>Download procurement pack</a> <Link href="/register">View register</Link></p>}</div>}
  </>;
}
