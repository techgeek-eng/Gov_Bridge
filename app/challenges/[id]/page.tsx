import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { canSeeChallenge } from '@/lib/queries';
import { suggestedStartups, requiredApprovals, applicationScore, evaluationComplete, defaultMilestones, pathwayFor, REASON_CODES, DEFAULT_IP } from '@/lib/services';
import { assignTier } from '@/lib/tier';
import { getSettings } from '@/lib/settings';
import * as A from '@/lib/actions';
import { Flash, StageTracker, StatusBadge, TierBadge, Pill, Back, inr, lakh, dateOnly } from '@/components/ui';

const all = (sql: string, ...p: any[]) => db().prepare(sql).all(...p) as any[];
const one = (sql: string, ...p: any[]) => db().prepare(sql).get(...p) as any;
const H = ({ id, back }: { id: number; back: string }) => <><input type="hidden" name="id" value={id} /><input type="hidden" name="back" value={back} /></>;

export default async function ChallengePage({ params, searchParams }: { params: { id: string }; searchParams: any }) {
  const s = await requireSession();
  const c = one('SELECT c.*, d.name dept FROM challenges c JOIN departments d ON d.id=c.department_id WHERE c.id=?', Number(params.id));
  if (!c || !canSeeChallenge(s, c)) return <><Back href="/challenges">Challenges</Back><div className="flash err">Challenge not found or not visible to you.</div></>;
  const back = `/challenges/${c.id}`;
  const cfg = getSettings();
  const kpis = JSON.parse(c.kpis) as any[];
  const isOfficer = (s.role === 'officer' && s.department_id === c.department_id) || s.role === 'admin';
  const apps = all(`SELECT a.*, st.name startup_name, st.recognition, st.tech_readiness FROM applications a JOIN startups st ON st.id=a.startup_id WHERE a.challenge_id=? ORDER BY a.id`, c.id);
  const myApp = s.role === 'startup' ? apps.find(a => a.startup_id === s.startup_id) : null;
  const pilot = one('SELECT * FROM pilots WHERE challenge_id=?', c.id);
  const approvals = all('SELECT a.*, u.name FROM approvals a JOIN users u ON u.id=a.approver_id WHERE challenge_id=? ORDER BY level', c.id);
  const reasons: string[] = c.tier_reasons ? JSON.parse(c.tier_reasons) : [];
  const tierInfo = c.tier ? assignTier({ budget: c.budget, duration_months: c.duration_months, data_sensitivity: c.data_sensitivity, citizen_facing: !!c.citizen_facing, critical_system: !!c.critical_system }, cfg) : null;
  const decision = pilot ? one('SELECT * FROM scale_decisions WHERE pilot_id=?', pilot.id) : null;
  const level = approvals.length + 1;
  const need = c.tier ? requiredApprovals(c.tier) : 1;
  const canApprove = c.status === 'pending_approval' && ((level === 1 && isOfficer && s.role === 'officer') || (level > 1 && s.role === 'admin')) && !approvals.some(a => a.approver_id === s.id);
  const visibleApps = s.role === 'startup' ? (myApp ? [myApp] : []) : apps;

  return <>
    <Back href="/challenges">Challenges</Back><Flash searchParams={searchParams} />
    <div className="row"><h1 style={{ margin: 0 }}>{c.title}</h1><span className="right row"><TierBadge tier={c.tier} /><StatusBadge status={c.status} /></span></div>
    <p className="muted">{c.dept} · created {dateOnly(c.created_at)}{c.published_at ? ` · published ${dateOnly(c.published_at)}` : ''}</p>
    <StageTracker stage={c.stage} closed={c.status === 'closed'} />

    <div className="grid g2">
      <div className="card"><h2>Problem</h2><p>{c.problem}</p>
        {c.outcome && <><h3>Desired outcome</h3><p>{c.outcome}</p></>}
        <h3>Baseline</h3><p>{c.baseline_metric}: <b>{c.baseline_value} {c.baseline_unit}</b> <span className="muted">(source: {c.baseline_source || 'not stated'})</span></p>
      </div>
      <div className="card"><h2>KPIs {c.kpis_locked ? <Pill c="green">🔒 locked</Pill> : <Pill c="amber">editable</Pill>}</h2>
        {kpis.map((k, i) => <div className="kpi" key={i}><span>{k.name}</span><b>{k.direction === 'down' ? '≤' : '≥'} {k.target} {k.unit}</b></div>)}
        <h3 style={{ marginTop: '.8rem' }}>Constraints</h3>
        <p className="muted">Budget cap {inr(c.budget)} · {c.duration_months} months · data: {c.data_sensitivity}{c.citizen_facing ? ' · citizen-facing' : ''}{c.critical_system ? ' · critical system' : ''}</p>
        <a href={`/api/doc/problem/${c.id}`}>Download problem statement (template)</a>
      </div>
    </div>

    {c.tier && <div className="card cream"><h2>Risk tier: {c.tier}</h2>
      <ul style={{ margin: '0 0 .5rem 1.1rem', padding: 0 }}>{reasons.map(r => <li key={r}>{r}</li>)}</ul>
      <p className="muted">Process: {tierInfo!.evaluators} evaluator{tierInfo!.evaluators > 1 ? 's' : ''} · approval by {tierInfo!.approval} · illustrative thresholds, set by the administrator.</p>
      {approvals.length > 0 && <p>Approvals: {approvals.map(a => <span key={a.id} className="tag">L{a.level} {a.name}{a.note ? `: ${a.note}` : ''}</span>)}</p>}
    </div>}

    {/* ---------- Stage actions ---------- */}
    {c.status === 'draft' && isOfficer && <div className="card"><h2>Next: submit for approval</h2><div className="row">
      <Link className="btn sec" href={`/challenges/${c.id}/edit`}>Edit draft</Link>
      <form action={A.submitApprovalAction}><H id={c.id} back={back} /><button className="btn">Submit and assign risk tier</button></form></div></div>}

    {c.status === 'pending_approval' && <div className="card"><h2>Approval {approvals.length} of {need} given</h2>
      <p className="muted">Responsibility is shared: {c.tier === 'Small' ? 'the head of department approves.' : 'a department officer and then an administrator (finance or committee) must both approve. KPIs lock after the last approval.'}</p>
      {canApprove ? <form action={A.approveAction}><H id={c.id} back={back} /><label htmlFor="note">Approval note</label><input id="note" name="note" /><p><button className="btn green">Approve (level {level})</button></p></form> : <p className="muted">Waiting for the next approver.</p>}</div>}

    {c.status === 'approved' && isOfficer && <div className="card"><h2>Next: publish</h2><p className="muted">Startups will see this challenge and can apply. The matching suggestions are logged.</p><form action={A.publishAction}><H id={c.id} back={back} /><button className="btn">Publish to startups</button></form></div>}

    {c.stage === 3 && s.role === 'startup' && (myApp ? <div className="card"><h2>You applied</h2><p>Status: <Pill c="blue">{myApp.status}</Pill></p></div> :
      <div className="card"><h2>Apply to this challenge</h2><p className="muted">No turnover or experience test applies. You need formal registration and a recognised startup status.</p>
        <form action={A.applyAction}><H id={c.id} back={back} /><label htmlFor="proposal">Your proposal: approach, evidence of readiness, how you will measure the KPI</label><textarea id="proposal" name="proposal" required /><label htmlFor="cost">Proposed cost (₹)</label><input id="cost" name="cost" type="number" /><p><button className="btn">Submit application</button></p></form></div>)}

    {c.stage === 3 && isOfficer && <>
      <div className="card"><h2>AI-suggested startups <span className="muted">(explainable scores, a suggestion only)</span></h2>
        <table><thead><tr><th>Startup</th><th>Match</th><th>Domain fit</th><th>Tech readiness</th><th>Why</th></tr></thead><tbody>
          {suggestedStartups(c.id).slice(0, 6).map(m => <tr key={m.startupId}><td>{m.startup.name}{apps.some(a => a.startup_id === m.startupId) && <> <Pill c="green">applied</Pill></>}</td>
            <td><b>{Math.round(m.total * 100)}%</b></td><td>{Math.round(m.domainFit * 100)}%</td><td>{Math.round(m.technicalReadiness * 100)}%</td><td className="muted">{m.explanation}</td></tr>)}</tbody></table></div>
      <div className="card"><h2>Applications ({apps.length})</h2>
        {apps.map(a => <div key={a.id} className="kpi"><span><b>{a.startup_name}</b> <span className="muted">· match {Math.round((a.match_score ?? 0) * 100)}% · proposed {inr(a.proposed_cost)}</span><br />{a.proposal}</span></div>)}
        {!apps.length && <p className="muted">No applications yet.</p>}
        <form action={A.eligibilityAction}><H id={c.id} back={back} /><p><button className="btn" disabled={!apps.length}>Close applications and run eligibility screening</button></p></form></div></>}

    {c.stage === 4 && isOfficer && <div className="card"><h2>Eligibility screening complete</h2>
      <form action={A.startEvalAction}><H id={c.id} back={back} /><button className="btn">Start expert evaluation ({tierInfo?.evaluators} evaluator{(tierInfo?.evaluators ?? 1) > 1 ? 's' : ''} assigned at random)</button></form></div>}

    {c.stage >= 4 && visibleApps.length > 0 && <div className="card"><h2>{s.role === 'startup' ? 'Your screening result' : 'Screening and evaluation'}</h2>
      {visibleApps.map(a => {
        const g1 = a.gate1 ? JSON.parse(a.gate1) : null, g2 = a.gate2 ? JSON.parse(a.gate2) : null;
        const sc = applicationScore(a.id); const done = evaluationComplete(a.id);
        const evs = all('SELECT e.*, u.name FROM evaluations e JOIN users u ON u.id=e.evaluator_id WHERE e.application_id=?', a.id);
        const asg = all("SELECT e.*, u.name FROM eval_assignments e JOIN users u ON u.id=e.evaluator_id WHERE e.application_id=?", a.id);
        return <div key={a.id} className="card cream">
          <div className="row"><b>{a.startup_name}</b><Pill c={a.status === 'selected' ? 'green' : a.status === 'eligible' ? 'blue' : 'red'}>{a.status}</Pill>
            {sc.avg != null && <span className="badge b-amber">Average score {sc.avg} ({sc.n} evaluator{sc.n > 1 ? 's' : ''})</span>}</div>
          {g1 && <div className="muted" style={{ marginTop: '.4rem' }}>Gate 1 (formal existence): {g1.checks.map((x: any) => <span key={x.label} className="tag">{x.pass ? '✓' : '✗'} {x.label}</span>)}<br />
            Gate 2 (startup status): {g2.checks.map((x: any) => <span key={x.label} className="tag">{x.pass ? '✓' : '✗'} {x.label}</span>)}</div>}
          {a.reason_code && <p><b>Reason code:</b> {a.reason_code}{a.reason_text ? ` · ${a.reason_text}` : ''}</p>}
          {s.role !== 'startup' && c.stage >= 5 && a.eligible === 1 && <>
            <table><thead><tr><th>Evaluator</th><th>Status</th>{cfg.rubric.map(r => <th key={r.key}>{r.label}</th>)}<th>Total</th></tr></thead><tbody>
              {asg.map(x => { const e = evs.find(y => y.evaluator_id === x.evaluator_id); const sc2 = e ? JSON.parse(e.scores) : {};
                return <tr key={x.id}><td>{x.name}</td><td>{x.status === 'conflict' ? <Pill c="red">conflict declared</Pill> : e ? <Pill c="green">scored</Pill> : <Pill c="amber">pending</Pill>}</td>{cfg.rubric.map(r => <td key={r.key}>{sc2[r.key] ?? '—'}</td>)}<td>{e?.total ?? '—'}</td></tr>; })}</tbody></table>
            {isOfficer && c.stage === 5 && a.status === 'eligible' && <div className="row" style={{ marginTop: '.6rem' }}>
              <form action={A.selectAction}><H id={c.id} back={back} /><input type="hidden" name="application" value={a.id} /><button className="btn green sm" disabled={!done}>Select for pilot</button></form>
              <form action={A.rejectAction} className="row"><H id={c.id} back={back} /><input type="hidden" name="application" value={a.id} />
                <select name="code" style={{ width: 'auto' }}>{REASON_CODES.map(r => <option key={r}>{r}</option>)}</select><input name="text" placeholder="Reason (required for OTHER)" style={{ width: 220 }} /><button className="btn red sm">Reject</button></form></div>}
          </>}
        </div>;
      })}
      {s.role === 'startup' && !myApp && <p className="muted">You did not apply to this challenge.</p>}</div>}

    {c.stage === 6 && isOfficer && (() => {
      const app = one('SELECT a.*, st.name FROM applications a JOIN startups st ON st.id=a.startup_id WHERE a.id=?', c.selected_application_id);
      const pw = pathwayFor(c.tier); const ms = defaultMilestones(kpis[0].target, c.baseline_value, kpis[0].direction);
      return <div className="card"><h2>Pilot design: {app.name}</h2>
        <div className="card cream"><b>Pathway selector:</b> {pw.label}<br /><span className="muted">Approval chain: {pw.approval}. Template attached: {pw.template}. Department legal and finance review stays mandatory.</span></div>
        <form action={A.pilotAction}><H id={c.id} back={back} />
          <label htmlFor="scope">Scope and sandbox description</label><textarea id="scope" name="scope" required />
          <div className="grid g3"><div><label>Budget head</label><input name="budget_head" required placeholder="Innovation Fund (Grant 42)" /></div><div><label>Sanction reference</label><input name="sanction_ref" required placeholder="SAN/2026/…" /></div>
            <div><label>Sanctioned amount (₹, up to {inr(c.budget)})</label><input name="sanction_amount" type="number" required defaultValue={app.proposed_cost ?? c.budget} /></div></div>
          <div className="grid g3"><div><label>Duration (months)</label><input name="duration_months" type="number" min={1} max={12} defaultValue={c.duration_months} /></div>
            <div><label>Data classification</label><select name="data_class" defaultValue={c.data_sensitivity}><option value="public">Public</option><option value="internal">Internal</option><option value="personal">Personal</option><option value="sensitive">Sensitive</option></select></div>
            <div><label>Data used in sandbox</label><select name="data_mode" defaultValue={c.tier === 'Small' ? 'real' : 'anonymised'}><option value="real">Real data</option><option value="anonymised">Anonymised</option><option value="synthetic">Synthetic</option></select></div></div>
          <p className="muted">Higher tiers and personal or sensitive data require anonymised or synthetic data.</p>
          <label>IP clause (default: startup keeps IP, department gets a licence)</label><textarea name="ip_clause" defaultValue={DEFAULT_IP} style={{ minHeight: 60 }} />
          <label>Cybersecurity notes</label><input name="security_notes" placeholder="Hosting, access control, vulnerability assessment" />
          <label>Exit conditions</label><textarea name="exit_conditions" required style={{ minHeight: 60 }} defaultValue="Exit if two consecutive milestones miss their KPI by more than 30 percent, or on a data-protection breach." />
          <h3 style={{ marginTop: '1rem' }}>Milestones (percentages must add to 100; KPI target is checked by the validator)</h3>
          {[0, 1, 2, 3, 4, 5].map(i => <div className="grid g4" key={i}><div style={{ gridColumn: 'span 1' }}><label>Title</label><input name={`m_title_${i}`} defaultValue={ms[i]?.title ?? ''} /></div>
            <div><label>% of payment</label><input name={`m_pct_${i}`} type="number" step="any" defaultValue={ms[i]?.percent ?? ''} /></div><div><label>KPI target to meet</label><input name={`m_kpi_${i}`} type="number" step="any" defaultValue={ms[i]?.kpi_target ?? ''} /></div>
            <div><label>Due (days from start)</label><input name={`m_due_${i}`} type="number" defaultValue={ms[i]?.due_days ?? ''} /></div></div>)}
          {c.tier === 'Small' && <label className="chk" style={{ marginTop: '.8rem' }}><input type="checkbox" name="advance" />Pay the first milestone ({cfg.advancePercentSmall}% suggested) as an advance at signing, to ease startup cash flow (subject to financial rules)</label>}
          <p><button className="btn">Create pilot and generate agreement</button></p></form></div>;
    })()}

    {pilot && <div className="card"><h2>Pilot</h2><p>Status: <Pill c={pilot.status === 'active' ? 'green' : 'blue'}>{pilot.status}</Pill> · sanctioned {inr(pilot.sanction_amount)} · route: {pathwayFor(c.tier).label}</p><Link className="btn" href={`/pilots/${pilot.id}`}>Open pilot</Link></div>}
    {decision && <div className="card cream"><h2>Outcome: {decision.decision.replace(/_/g, ' ')}</h2><p>{decision.rationale}</p>{decision.lessons && <p><b>Lessons:</b> {decision.lessons}</p>}</div>}
  </>;
}
