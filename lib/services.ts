import { db, now, today, addDays, daysBetween } from './db';
import { audit } from './audit';
import { getSettings } from './settings';
import { assignTier, tierRank } from './tier';
import { gate1Formal, gate2Status } from './eligibility';
import { analyseProblem, findDuplicates, matchStartups, summariseEvidence, detectDomain } from './ai';
import { TEMPLATE_SEED, render } from './templates';

export type Session = { id: number; name: string; email: string; role: 'officer' | 'startup' | 'evaluator' | 'validator' | 'admin'; department_id: number | null; startup_id: number | null };
export class AppError extends Error {}
const fail = (m: string): never => { throw new AppError(m); };

export const REASON_CODES = ['BELOW_THRESHOLD', 'LOWER_SCORE', 'INFEASIBLE', 'DATA_RISK', 'INCOMPLETE_PROPOSAL', 'OTHER'] as const;
const A = (s: Session) => ({ id: s.id, name: s.name, role: s.role });
const must = <T,>(v: T | undefined | null, m: string): T => (v == null ? fail(m) : v);
const one = (sql: string, ...p: any[]) => db().prepare(sql).get(...p) as any;
const all = (sql: string, ...p: any[]) => db().prepare(sql).all(...p) as any[];
const run = (sql: string, ...p: any[]) => db().prepare(sql).run(...p);
const num = (v: any, name: string) => { const n = Number(v); if (!Number.isFinite(n)) fail(`${name} must be a number`); return n; };

function officerFor(s: Session, challengeId: number) {
  const c = must(one('SELECT * FROM challenges WHERE id=?', challengeId), 'Challenge not found');
  if (s.role === 'admin') return c;
  if (s.role !== 'officer') fail('Only department officers can do this');
  if (s.department_id !== c.department_id) fail('This challenge belongs to another department');
  return c;
}
function setStage(challengeId: number, stage: number, status: string, actor: Session) {
  run('UPDATE challenges SET stage=?, status=? WHERE id=?', stage, status, challengeId);
  audit(A(actor), 'stage_changed', 'challenge', challengeId, { stage, status });
}

// ---------------- Stage 1: challenge identification ----------------
export type ChallengeInput = {
  title: string; problem: string; outcome?: string; domain?: string; baseline_metric: string; baseline_value: number | string; baseline_unit?: string; baseline_source?: string;
  kpis: { name: string; unit: string; direction: 'down' | 'up'; target: number | string }[]; budget: number | string; duration_months: number | string;
  data_sensitivity: string; citizen_facing?: boolean; critical_system?: boolean;
};
function validateChallenge(i: ChallengeInput) {
  if (!i.title?.trim() || !i.problem?.trim()) fail('Title and problem description are required');
  if (i.baseline_value === '' || i.baseline_value == null || !i.baseline_metric?.trim()) fail('Baseline metric and value are mandatory at challenge creation');
  const kpis = (i.kpis || []).filter(k => k.name?.trim() && String(k.target ?? '').trim() !== '').map(k => ({ name: k.name.trim(), unit: k.unit || '', direction: k.direction === 'up' ? 'up' : 'down', target: num(k.target, `Target for ${k.name}`) }));
  if (!kpis.length) fail('At least one measurable KPI with a target is required');
  if (!['public', 'internal', 'personal', 'sensitive'].includes(i.data_sensitivity)) fail('Invalid data classification');
  return { kpis, budget: num(i.budget, 'Budget'), duration: Math.round(num(i.duration_months, 'Duration')), baseline: num(i.baseline_value, 'Baseline value') };
}

export function createChallenge(s: Session, i: ChallengeInput) {
  if (s.role !== 'officer') fail('Only department officers can create challenges');
  const v = validateChallenge(i);
  const domain = i.domain || detectDomain(i.problem).key;
  const r = run(`INSERT INTO challenges (department_id, created_by, title, problem, outcome, domain, baseline_metric, baseline_value, baseline_unit, baseline_source,
      kpis, budget, duration_months, data_sensitivity, citizen_facing, critical_system, stage, status, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,1,'draft',?)`,
    s.department_id, s.id, i.title.trim(), i.problem.trim(), i.outcome ?? '', domain, i.baseline_metric.trim(), v.baseline, i.baseline_unit ?? '', i.baseline_source ?? '',
    JSON.stringify(v.kpis), v.budget, v.duration, i.data_sensitivity, i.citizen_facing ? 1 : 0, i.critical_system ? 1 : 0, now());
  const id = Number(r.lastInsertRowid);
  audit(A(s), 'challenge_created', 'challenge', id, { title: i.title });
  return id;
}

export function updateChallenge(s: Session, id: number, i: ChallengeInput) {
  const c = officerFor(s, id);
  if (c.kpis_locked || c.stage > 1) fail('KPIs are locked after approval. This challenge can no longer be edited');
  const v = validateChallenge(i);
  run(`UPDATE challenges SET title=?, problem=?, outcome=?, domain=?, baseline_metric=?, baseline_value=?, baseline_unit=?, baseline_source=?, kpis=?, budget=?, duration_months=?,
       data_sensitivity=?, citizen_facing=?, critical_system=? WHERE id=?`,
    i.title.trim(), i.problem.trim(), i.outcome ?? '', i.domain || detectDomain(i.problem).key, i.baseline_metric.trim(), v.baseline, i.baseline_unit ?? '', i.baseline_source ?? '',
    JSON.stringify(v.kpis), v.budget, v.duration, i.data_sensitivity, i.citizen_facing ? 1 : 0, i.critical_system ? 1 : 0, id);
  audit(A(s), 'challenge_updated', 'challenge', id, {});
}

// AI: problem analyser and duplicate check (suggest only; logged)
export function aiAnalyse(s: Session, problem: string, baseline: { metric?: string; value?: number; unit?: string }, excludeId?: number) {
  const a = analyseProblem(problem, baseline);
  const others = all("SELECT id,title,problem,outcome,status FROM challenges WHERE id != ?", excludeId ?? -1)
    .map(c => ({ id: c.id, title: c.title, status: c.status, text: `${c.title} ${c.problem} ${c.outcome}` }));
  const dups = findDuplicates(problem, others);
  audit(A(s), 'ai_suggestion', 'challenge', excludeId ?? null, { tool: 'problem_analyser', domain: a.domain, kpis: a.kpis.map(k => k.name), duplicates: dups.map(d => d.id), accepted: 'pending human review' });
  return { analysis: a, duplicates: dups };
}

// ---------------- Stage 2: approval and tiering ----------------
export function submitForApproval(s: Session, id: number) {
  const c = officerFor(s, id);
  if (c.status !== 'draft') fail('Only a draft can be submitted');
  const cfg = getSettings();
  const t = assignTier({ budget: c.budget, duration_months: c.duration_months, data_sensitivity: c.data_sensitivity, citizen_facing: !!c.citizen_facing, critical_system: !!c.critical_system }, cfg);
  run('UPDATE challenges SET tier=?, tier_reasons=? WHERE id=?', t.tier, JSON.stringify(t.reasons), id);
  setStage(id, 2, 'pending_approval', s);
  audit(A(s), 'tier_assigned', 'challenge', id, t);
}
export function requiredApprovals(tier: string) { return tier === 'Small' ? 1 : 2; }
export function approveChallenge(s: Session, id: number, note: string) {
  const c = must(one('SELECT * FROM challenges WHERE id=?', id), 'Challenge not found');
  if (c.status !== 'pending_approval') fail('Challenge is not awaiting approval');
  const done = all('SELECT * FROM approvals WHERE challenge_id=? ORDER BY level', id);
  const need = requiredApprovals(c.tier);
  const level = done.length + 1;
  if (level === 1) { officerFor(s, id); }
  else if (s.role !== 'admin') fail(`Level ${level} approval (${assignTier({ budget: c.budget, duration_months: c.duration_months, data_sensitivity: c.data_sensitivity, citizen_facing: !!c.citizen_facing, critical_system: !!c.critical_system }, getSettings()).approval}) must be given by an administrator`);
  if (done.some(d => d.approver_id === s.id)) fail('Responsibility is shared: a different person must give the next approval');
  run('INSERT INTO approvals (challenge_id, level, approver_id, approver_role, note, created_at) VALUES (?,?,?,?,?,?)', id, level, s.id, s.role, note ?? '', now());
  audit(A(s), 'approval_given', 'challenge', id, { level, of: need, note });
  if (level >= need) {
    run('UPDATE challenges SET kpis_locked=1, approved_at=? WHERE id=?', now(), id);
    audit(A(s), 'kpis_locked', 'challenge', id, { kpis: JSON.parse(c.kpis) });
    setStage(id, 2, 'approved', s);
  }
}

// ---------------- Stage 3: publication and discovery ----------------
export function publishChallenge(s: Session, id: number) {
  const c = officerFor(s, id);
  if (c.status !== 'approved') fail('Only an approved challenge can be published');
  run('UPDATE challenges SET published_at=? WHERE id=?', now(), id);
  setStage(id, 3, 'published', s);
}
export function suggestedStartups(id: number) {
  const c = must(one('SELECT * FROM challenges WHERE id=?', id), 'Challenge not found');
  const st = all('SELECT id,name,domain,description,tech_readiness,stage FROM startups WHERE blacklisted=0');
  const m = matchStartups(c, st);
  return m.map(x => ({ ...x, startup: st.find(y => y.id === x.startupId) }));
}
export function logMatching(s: Session, id: number) {
  audit(A(s), 'ai_suggestion', 'challenge', id, { tool: 'semantic_matching', top: suggestedStartups(id).slice(0, 5).map(x => ({ startup: x.startupId, score: x.total })), accepted: 'pending human review' });
}
export function applyToChallenge(s: Session, challengeId: number, proposal: string, cost: number | string) {
  if (s.role !== 'startup' || !s.startup_id) fail('Only startups can apply');
  const c = must(one('SELECT * FROM challenges WHERE id=?', challengeId), 'Challenge not found');
  if (c.stage !== 3) fail('This challenge is not open for applications');
  if (!proposal?.trim()) fail('A proposal is required');
  if (one('SELECT id FROM applications WHERE challenge_id=? AND startup_id=?', challengeId, s.startup_id)) fail('You have already applied');
  const st = one('SELECT id,name,domain,description,tech_readiness,stage FROM startups WHERE id=?', s.startup_id);
  const m = matchStartups(c, [st])[0];
  const r = run('INSERT INTO applications (challenge_id, startup_id, proposal, proposed_cost, created_at, match_score, match_detail) VALUES (?,?,?,?,?,?,?)',
    challengeId, s.startup_id, proposal.trim(), cost === '' ? null : num(cost, 'Proposed cost'), now(), m.total, JSON.stringify(m));
  audit(A(s), 'application_submitted', 'application', Number(r.lastInsertRowid), { challengeId });
}

// ---------------- Stage 4: eligibility screening (two gates) ----------------
export function runEligibility(s: Session, challengeId: number) {
  const c = officerFor(s, challengeId);
  if (c.stage !== 3) fail('Eligibility screening runs once, after the challenge is published');
  const apps = all('SELECT * FROM applications WHERE challenge_id=?', challengeId);
  if (!apps.length) fail('No applications to screen yet');
  const cfg = getSettings();
  for (const a of apps) {
    const st = one('SELECT * FROM startups WHERE id=?', a.startup_id);
    const g1 = gate1Formal(st), g2 = gate2Status(st, cfg);
    const ok = g1.pass && g2.pass;
    run('UPDATE applications SET gate1=?, gate2=?, eligible=?, status=?, reason_code=?, reason_text=? WHERE id=?',
      JSON.stringify(g1), JSON.stringify(g2), ok ? 1 : 0, ok ? 'eligible' : 'ineligible', ok ? null : 'INELIGIBLE',
      ok ? null : [...g1.checks, ...g2.checks].filter(x => !x.pass).map(x => x.label).join('; '), a.id);
    audit(A(s), 'eligibility_checked', 'application', a.id, { gate1: g1.pass, gate2: g2.pass });
  }
  setStage(challengeId, 4, 'screened', s);
}

// ---------------- Stage 5: expert evaluation ----------------
function assignEvaluators(applicationId: number, need: number, actor: Session | null, exclude: number[] = []) {
  const taken = all('SELECT evaluator_id FROM eval_assignments WHERE application_id=?', applicationId).map(r => r.evaluator_id);
  const pool = all("SELECT id,name FROM users WHERE role='evaluator'").filter(u => !taken.includes(u.id) && !exclude.includes(u.id));
  for (let i = pool.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [pool[i], pool[j]] = [pool[j], pool[i]]; } // random assignment
  const active = all("SELECT id FROM eval_assignments WHERE application_id=? AND status != 'conflict'", applicationId).length;
  const pick = pool.slice(0, Math.max(0, need - active));
  for (const u of pick) {
    run('INSERT INTO eval_assignments (application_id, evaluator_id) VALUES (?,?)', applicationId, u.id);
    audit(actor ? A(actor) : null, 'evaluator_assigned', 'application', applicationId, { evaluator: u.id, method: 'random' });
  }
  return pick.length;
}
export function startEvaluation(s: Session, challengeId: number) {
  const c = officerFor(s, challengeId);
  if (c.stage !== 4) fail('Run eligibility screening first');
  const eligible = all("SELECT id FROM applications WHERE challenge_id=? AND eligible=1", challengeId);
  if (!eligible.length) fail('No eligible applications. The challenge cannot proceed. Re-publish a new challenge or close it');
  const need = assignTier({ budget: c.budget, duration_months: c.duration_months, data_sensitivity: c.data_sensitivity, citizen_facing: !!c.citizen_facing, critical_system: !!c.critical_system }, getSettings()).evaluators;
  const evaluators = all("SELECT id FROM users WHERE role='evaluator'").length;
  if (evaluators < need) fail(`The ${c.tier} tier needs ${need} evaluators but only ${evaluators} are registered`);
  for (const a of eligible) assignEvaluators(a.id, need, s);
  setStage(challengeId, 5, 'evaluation', s);
}
export function declareConflict(s: Session, assignmentId: number, note: string) {
  const a = must(one('SELECT * FROM eval_assignments WHERE id=?', assignmentId), 'Assignment not found');
  if (a.evaluator_id !== s.id) fail('This assignment is not yours');
  if (!note?.trim()) fail('Describe the conflict of interest');
  run("UPDATE eval_assignments SET status='conflict', coi_note=? WHERE id=?", note, assignmentId);
  audit(A(s), 'conflict_declared', 'application', a.application_id, { note });
  const app = one('SELECT challenge_id FROM applications WHERE id=?', a.application_id);
  const c = one('SELECT * FROM challenges WHERE id=?', app.challenge_id);
  const need = assignTier({ budget: c.budget, duration_months: c.duration_months, data_sensitivity: c.data_sensitivity, citizen_facing: !!c.citizen_facing, critical_system: !!c.critical_system }, getSettings()).evaluators;
  assignEvaluators(a.application_id, need, null);
}
export function weightedTotal(scores: Record<string, number>) {
  const r = getSettings().rubric; const w = r.reduce((x, y) => x + y.weight, 0);
  return Math.round((r.reduce((x, y) => x + (scores[y.key] ?? 0) * y.weight, 0) / w) * 100) / 100;
}
export function submitEvaluation(s: Session, applicationId: number, scores: Record<string, number | string>, comment: string) {
  const asg = must(one("SELECT * FROM eval_assignments WHERE application_id=? AND evaluator_id=? AND status != 'conflict'", applicationId, s.id), 'You are not assigned to this application');
  if (one('SELECT id FROM evaluations WHERE application_id=? AND evaluator_id=?', applicationId, s.id)) fail('You have already scored this application');
  const clean: Record<string, number> = {};
  for (const r of getSettings().rubric) {
    const v = num(scores[r.key], r.label);
    if (v < 1 || v > 10) fail(`${r.label} must be between 1 and 10`);
    clean[r.key] = v;
  }
  const total = weightedTotal(clean);
  run('INSERT INTO evaluations (application_id, evaluator_id, scores, total, comment, created_at) VALUES (?,?,?,?,?,?)', applicationId, s.id, JSON.stringify(clean), total, comment ?? '', now());
  run("UPDATE eval_assignments SET status='scored' WHERE id=?", asg.id);
  audit(A(s), 'evaluation_submitted', 'application', applicationId, { total });
}
export function applicationScore(applicationId: number) {
  const r = one('SELECT AVG(total) avg, COUNT(*) n FROM evaluations WHERE application_id=?', applicationId);
  return { avg: r.avg == null ? null : Math.round(r.avg * 100) / 100, n: r.n as number };
}
export function evaluationComplete(applicationId: number) {
  const pending = one("SELECT COUNT(*) n FROM eval_assignments WHERE application_id=? AND status='assigned'", applicationId).n;
  const scored = one('SELECT COUNT(*) n FROM evaluations WHERE application_id=?', applicationId).n;
  return pending === 0 && scored > 0;
}
export function rejectApplication(s: Session, applicationId: number, code: string, text: string) {
  const a = must(one('SELECT * FROM applications WHERE id=?', applicationId), 'Application not found');
  const c = officerFor(s, a.challenge_id);
  if (c.stage !== 5) fail('Applications can be rejected during evaluation');
  if (!REASON_CODES.includes(code as any)) fail('A valid reason code is required for every rejection');
  if (code === 'OTHER' && !text?.trim()) fail('Explain the reason when using code OTHER');
  run("UPDATE applications SET status='rejected', reason_code=?, reason_text=? WHERE id=?", code, text ?? '', applicationId);
  audit(A(s), 'application_rejected', 'application', applicationId, { code, text });
}
export function selectApplication(s: Session, applicationId: number) {
  const a = must(one('SELECT * FROM applications WHERE id=?', applicationId), 'Application not found');
  const c = officerFor(s, a.challenge_id);
  if (c.stage !== 5) fail('Selection happens during evaluation');
  const cands = all("SELECT * FROM applications WHERE challenge_id=? AND status='eligible'", c.id);
  for (const x of cands) if (!evaluationComplete(x.id)) fail(`Evaluation of "${one('SELECT name FROM startups WHERE id=?', x.startup_id).name}" is not complete`);
  if (a.status !== 'eligible') fail('Only an eligible, unrejected application can be selected');
  const sc = applicationScore(a.id).avg ?? 0;
  const min = getSettings().shortlistMinScore;
  if (sc < min) fail(`Average score ${sc} is below the minimum of ${min}. Reject it with code BELOW_THRESHOLD instead`);
  run("UPDATE applications SET status='selected' WHERE id=?", a.id);
  for (const x of cands.filter(y => y.id !== a.id)) {
    const xs = applicationScore(x.id).avg ?? 0;
    const code = xs < min ? 'BELOW_THRESHOLD' : 'LOWER_SCORE';
    run("UPDATE applications SET status='rejected', reason_code=?, reason_text=? WHERE id=?", code, `Average score ${xs} (selected: ${sc})`, x.id);
    audit(A(s), 'application_rejected', 'application', x.id, { code, auto: true });
  }
  run('UPDATE challenges SET selected_application_id=? WHERE id=?', a.id, c.id);
  audit(A(s), 'application_selected', 'application', a.id, { score: sc });
  setStage(c.id, 6, 'pilot_design', s);
}

// ---------------- Stage 6: pilot design ----------------
export function pathwayFor(tier: string) {
  if (tier === 'Small') return { key: 'small_value_purchase', label: 'Small-value purchase (innovation pilot under delegated powers)', approval: 'Head of department', template: 'pilot-agreement' };
  if (tier === 'Medium') return { key: 'innovation_pilot', label: 'Innovation pilot with department and finance approval', approval: 'Department and finance', template: 'pilot-agreement' };
  return { key: 'limited_tender', label: 'Limited tender / committee-approved route (security review and legal vetting mandatory)', approval: 'Higher-level committee', template: 'procurement-pathway' };
}
export const DEFAULT_IP = 'The Startup retains background and foreground IP. The Department receives a non-exclusive licence to use the solution for its own purposes.';
export type PilotInput = {
  scope: string; budget_head: string; sanction_ref: string; sanction_amount: number | string; duration_months: number | string; data_class: string; data_mode: string;
  ip_clause?: string; security_notes?: string; exit_conditions: string; advance?: boolean;
  milestones: { title: string; percent: number | string; kpi_target?: number | string; due_days?: number | string }[];
};
export function defaultMilestones(kpiTarget: number, baseline: number, direction: string) {
  const step = (f: number) => Math.round((baseline + (kpiTarget - baseline) * f) * 100) / 100;
  return [
    { title: 'Setup, sandbox ready and baseline verified', percent: 20, kpi_target: baseline, due_days: 14 },
    { title: 'Interim result 1 (about 40% of the improvement)', percent: 20, kpi_target: step(0.4), due_days: 45 },
    { title: 'Interim result 2 (about 75% of the improvement)', percent: 25, kpi_target: step(0.75), due_days: 75 },
    { title: 'Final KPI target met and handover documented', percent: 35, kpi_target: kpiTarget, due_days: 90 },
  ];
}
export function createPilot(s: Session, challengeId: number, i: PilotInput) {
  const c = officerFor(s, challengeId);
  if (c.stage !== 6) fail('Select a startup before designing the pilot');
  const cfg = getSettings();
  if (!i.scope?.trim() || !i.exit_conditions?.trim()) fail('Scope and exit conditions are required');
  if (!i.budget_head?.trim() || !i.sanction_ref?.trim()) fail('Record the budget head and sanction reference. A pilot cannot start without a sanctioned budget');
  const amount = num(i.sanction_amount, 'Sanction amount');
  if (amount <= 0 || amount > c.budget) fail(`Sanction must be above 0 and within the challenge budget cap of ₹${c.budget.toLocaleString('en-IN')}`);
  const months = Math.round(num(i.duration_months, 'Duration'));
  if (months < 1 || months > 12) fail('Pilot duration must be 1 to 12 months');
  if (!['public', 'internal', 'personal', 'sensitive'].includes(i.data_class)) fail('Choose a data classification');
  if (!['real', 'anonymised', 'synthetic'].includes(i.data_mode)) fail('Choose a data mode');
  if (tierRank(c.tier) >= 1 && i.data_mode === 'real' && (tierRank(c.tier) === 2 || ['personal', 'sensitive'].includes(i.data_class)))
    fail(`${c.tier}-tier pilots with ${tierRank(c.tier) === 2 ? 'this risk level' : i.data_class + ' data'} must use anonymised or synthetic data in the sandbox`);
  if (['personal', 'sensitive'].includes(c.data_sensitivity) && !['personal', 'sensitive'].includes(i.data_class)) fail('Data classification cannot be lower than the classification set on the challenge');
  const ms = (i.milestones || []).filter(m => m.title?.trim());
  if (ms.length < 2) fail('Define at least two milestones');
  const total = ms.reduce((x, m) => x + num(m.percent, 'Milestone percent'), 0);
  if (Math.abs(total - 100) > 0.01) fail(`Milestone percentages must add up to 100 (currently ${total})`);
  const kpi = JSON.parse(c.kpis)[0];
  const app = one('SELECT * FROM applications WHERE id=?', c.selected_application_id);
  const pw = pathwayFor(c.tier);
  const r = run(`INSERT INTO pilots (challenge_id, application_id, scope, duration_months, budget_head, sanction_ref, sanction_amount, pathway, data_class, data_mode, ip_clause, security_notes, exit_conditions, status, created_at)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,'contracting',?)`,
    c.id, app.id, i.scope.trim(), months, i.budget_head.trim(), i.sanction_ref.trim(), amount, pw.key, i.data_class, i.data_mode, i.ip_clause?.trim() || DEFAULT_IP, i.security_notes ?? '', i.exit_conditions.trim(), now());
  const pid = Number(r.lastInsertRowid);
  const startDate = today();
  ms.forEach((m, idx) => {
    const pct = num(m.percent, 'Milestone percent');
    const isAdv = idx === 0 && !!i.advance && c.tier === 'Small';
    run(`INSERT INTO milestones (pilot_id, seq, title, percent, amount, due_on, kpi_name, kpi_target, kpi_direction, is_advance) VALUES (?,?,?,?,?,?,?,?,?,?)`,
      pid, idx + 1, m.title.trim(), pct, Math.round(amount * pct) / 100, addDays(startDate, Math.round(Number(m.due_days) || 30 * (idx + 1))), kpi.name,
      m.kpi_target === '' || m.kpi_target == null ? null : num(m.kpi_target, 'KPI target'), kpi.direction, isAdv ? 1 : 0);
  });
  audit(A(s), 'pilot_designed', 'pilot', pid, { tier: c.tier, pathway: pw.key, amount, data_class: i.data_class, data_mode: i.data_mode, advance: !!i.advance });
  setStage(c.id, 7, 'contracting', s);
  return pid;
}

// ---------------- Stage 7: contracting ----------------
export function signAgreement(s: Session, pilotId: number) {
  const p = must(one('SELECT * FROM pilots WHERE id=?', pilotId), 'Pilot not found');
  const c = one('SELECT * FROM challenges WHERE id=?', p.challenge_id);
  const app = one('SELECT * FROM applications WHERE id=?', p.application_id);
  if (p.status !== 'contracting') fail('This agreement is not awaiting signatures');
  if (s.role === 'officer' || s.role === 'admin') {
    officerFor(s, c.id);
    if (p.dept_signed_at) fail('Already signed for the department');
    run('UPDATE pilots SET dept_signed_by=?, dept_signed_at=? WHERE id=?', s.name, now(), pilotId);
  } else if (s.role === 'startup') {
    if (s.startup_id !== app.startup_id) fail('This agreement is not for your startup');
    if (p.startup_signed_at) fail('Already signed for the startup');
    run('UPDATE pilots SET startup_signed_by=?, startup_signed_at=? WHERE id=?', s.name, now(), pilotId);
  } else fail('You cannot sign this agreement');
  audit(A(s), 'agreement_signed', 'pilot', pilotId, {});
  const q = one('SELECT * FROM pilots WHERE id=?', pilotId);
  if (q.dept_signed_at && q.startup_signed_at) {
    run("UPDATE pilots SET status='active', contracted_at=? WHERE id=?", now(), pilotId);
    setStage(c.id, 8, 'executing', s);
    const adv = one('SELECT * FROM milestones WHERE pilot_id=? AND is_advance=1', pilotId);
    if (adv) { // configurable first tranche at signing (Small tier), subject to financial rules
      run("UPDATE milestones SET status='verified' WHERE id=?", adv.id);
      createPayment(adv, s, 'Advance tranche at contract signing');
    }
  }
}

// ---------------- Stage 8: execution and measurement ----------------
export function submitEvidence(s: Session, milestoneId: number, text: string, value: number | string) {
  const m = must(one('SELECT * FROM milestones WHERE id=?', milestoneId), 'Milestone not found');
  const p = one('SELECT * FROM pilots WHERE id=?', m.pilot_id);
  const app = one('SELECT * FROM applications WHERE id=?', p.application_id);
  if (s.role !== 'startup' || s.startup_id !== app.startup_id) fail('Only the pilot startup can submit evidence');
  if (p.status !== 'active') fail('The pilot is not active');
  if (!['pending', 'failed'].includes(m.status) || m.is_advance) fail('Evidence cannot be submitted for this milestone');
  const earlier = all("SELECT * FROM milestones WHERE pilot_id=? AND seq<? AND is_advance=0 AND status != 'verified'", m.pilot_id, m.seq);
  if (earlier.length) fail('Complete earlier milestones first');
  if (!text?.trim()) fail('Evidence description is required');
  const val = value === '' || value == null ? null : num(value, 'Measured value');
  const summary = summariseEvidence(text, { name: m.kpi_name, target: m.kpi_target, direction: m.kpi_direction }, val);
  run("UPDATE milestones SET status='submitted', evidence_text=?, evidence_value=?, evidence_at=?, evidence_summary=? WHERE id=?", text.trim(), val, now(), summary, milestoneId);
  audit(A(s), 'evidence_submitted', 'milestone', milestoneId, { value: val });
  audit({ id: null, name: 'AI evidence summariser', role: 'system' }, 'ai_suggestion', 'milestone', milestoneId, { tool: 'evidence_summariser', summary, accepted: 'pending validator review' });
  const c = one('SELECT id FROM challenges WHERE id=?', p.challenge_id);
  setStage(c.id, 9, 'validation', s);
}

// ---------------- Stage 9: independent validation and payment ----------------
function createPayment(m: any, actor: Session, note: string) {
  const sla = getSettings().paymentSlaDays;
  const ready = today();
  const r = run('INSERT INTO payments (milestone_id, pilot_id, amount, ready_on, due_by, checklist) VALUES (?,?,?,?,?,?)', m.id, m.pilot_id, m.amount, ready, addDays(ready, sla), JSON.stringify({ note }));
  audit(A(actor), 'payment_ready', 'payment', Number(r.lastInsertRowid), { milestone: m.id, amount: m.amount, due_by: addDays(ready, sla) });
}
export function validateMilestone(s: Session, milestoneId: number, measured: number | string, findings: string, recommendation: string) {
  if (s.role !== 'validator') fail('Only independent validators can verify milestones');
  const m = must(one('SELECT * FROM milestones WHERE id=?', milestoneId), 'Milestone not found');
  if (m.status !== 'submitted') fail('No evidence is awaiting validation for this milestone');
  const p = one('SELECT * FROM pilots WHERE id=?', m.pilot_id);
  // independence: a validator may not have evaluated this application or declared an interest
  if (one('SELECT id FROM eval_assignments WHERE application_id=? AND evaluator_id=?', p.application_id, s.id)) fail('Conflict of interest: you evaluated this application and cannot validate its pilot');
  if (!findings?.trim()) fail('Findings are required in the validation report');
  const val = num(measured, 'Measured value');
  const met = m.kpi_target == null ? true : m.kpi_direction === 'down' ? val <= m.kpi_target : val >= m.kpi_target;
  run('INSERT INTO validation_reports (milestone_id, validator_id, measured_value, kpi_met, findings, recommendation, created_at) VALUES (?,?,?,?,?,?,?)', milestoneId, s.id, val, met ? 1 : 0, findings.trim(), recommendation ?? '', now());
  run('UPDATE milestones SET status=? WHERE id=?', met ? 'verified' : 'failed', milestoneId);
  audit(A(s), met ? 'milestone_verified' : 'milestone_failed', 'milestone', milestoneId, { measured: val, target: m.kpi_target });
  if (met) createPayment(m, s, 'Validated by independent validator');
  refreshPilotCompletion(p.id, s);
}
function refreshPilotCompletion(pilotId: number, actor: Session) {
  const p = one('SELECT * FROM pilots WHERE id=?', pilotId);
  const open = one("SELECT COUNT(*) n FROM milestones WHERE pilot_id=? AND status IN ('pending','submitted')", pilotId).n;
  if (p.status === 'active' && open === 0) {
    run("UPDATE pilots SET status='completed' WHERE id=?", pilotId);
    setStage(p.challenge_id, 10, 'scale_decision', actor);
  }
}
export function terminatePilot(s: Session, pilotId: number, reason: string) {
  const p = must(one('SELECT * FROM pilots WHERE id=?', pilotId), 'Pilot not found');
  officerFor(s, p.challenge_id);
  if (p.status !== 'active') fail('Only an active pilot can be terminated');
  if (!reason?.trim()) fail('Record the exit condition that was triggered');
  run("UPDATE pilots SET status='terminated' WHERE id=?", pilotId);
  audit(A(s), 'pilot_terminated', 'pilot', pilotId, { reason });
  setStage(p.challenge_id, 10, 'scale_decision', s);
}
export function markPaid(s: Session, paymentId: number, reference: string, checklist: { sanction: boolean; report: boolean; invoice: boolean }) {
  const pay = must(one('SELECT * FROM payments WHERE id=?', paymentId), 'Payment not found');
  const p = one('SELECT * FROM pilots WHERE id=?', pay.pilot_id);
  officerFor(s, p.challenge_id);
  if (pay.status === 'paid') fail('Already paid');
  if (!checklist.sanction || !checklist.report || !checklist.invoice) fail('Complete the payment-readiness checklist (sanction, validation report, invoice)');
  if (!reference?.trim()) fail('Enter the payment reference from the financial system');
  run("UPDATE payments SET status='paid', paid_on=?, reference=?, checklist=? WHERE id=?", today(), reference.trim(), JSON.stringify(checklist), paymentId);
  audit(A(s), 'payment_released', 'payment', paymentId, { reference, days_taken: daysBetween(pay.ready_on, today()) });
}
export function runEscalations() {
  const overdue = all("SELECT * FROM payments WHERE status='pending' AND due_by < ? AND escalated_at IS NULL", today());
  for (const p of overdue) {
    run("UPDATE payments SET escalated_at=?, status='pending' WHERE id=?", now(), p.id);
    audit(null, 'payment_escalated', 'payment', p.id, { due_by: p.due_by, note: 'SLA breached. Escalated to the next approving authority' });
  }
  return overdue.length;
}

// ---------------- Stage 10: scale-up decision ----------------
export const DECISIONS = ['scale', 'modify', 'reject', 'failed_as_designed'] as const;
export const ROUTES = ['gem', 'limited_tender', 'open_tender'] as const;
export function decideScale(s: Session, pilotId: number, d: { decision: string; route?: string; rationale: string; preference?: boolean; preference_justification?: string; lessons?: string }) {
  const p = must(one('SELECT * FROM pilots WHERE id=?', pilotId), 'Pilot not found');
  const c = officerFor(s, p.challenge_id);
  if (!['completed', 'terminated'].includes(p.status)) fail('The pilot must be completed or terminated before a scale-up decision');
  if (one('SELECT id FROM scale_decisions WHERE pilot_id=?', pilotId)) fail('A decision has already been recorded');
  if (!(DECISIONS as readonly string[]).includes(d.decision)) fail('Choose a decision');
  if (!d.rationale?.trim()) fail('Record the evidence-based rationale for this decision');
  if (['reject', 'failed_as_designed'].includes(d.decision) && !d.lessons?.trim()) fail('Record the lessons learned so the knowledge base benefits');
  let route: string | null = null;
  if (d.decision === 'scale') {
    const unmet = all("SELECT * FROM milestones WHERE pilot_id=? AND status != 'verified'", pilotId);
    if (p.status === 'terminated' || unmet.length) fail('Scale-up needs every milestone verified by the independent validator. Choose Modify, Reject or Failed-as-Designed instead');
    if (!(ROUTES as readonly string[]).includes(d.route || '')) fail('Choose a compliant purchase route: GeM, limited tender or open tender');
    route = d.route!;
    if (d.preference && !d.preference_justification?.trim()) fail('Any preference for the pilot winner needs a justification from the legal wing, and it is recorded');
  }
  run('INSERT INTO scale_decisions (pilot_id, decision, route, rationale, preference_justification, lessons, decided_by, decided_at) VALUES (?,?,?,?,?,?,?,?)',
    pilotId, d.decision, route, d.rationale.trim(), d.preference ? d.preference_justification!.trim() : null, d.lessons ?? '', s.id, now());
  audit(A(s), 'scale_decision', 'pilot', pilotId, { decision: d.decision, route, preference: !!d.preference, justification: d.preference_justification });
  if (d.decision === 'scale') {
    const app = one('SELECT * FROM applications WHERE id=?', p.application_id);
    const ms = all('SELECT * FROM milestones WHERE pilot_id=? ORDER BY seq', pilotId);
    const last = ms[ms.length - 1];
    const rep = one('SELECT measured_value FROM validation_reports WHERE milestone_id=? ORDER BY id DESC', last.id);
    const kpi = JSON.parse(c.kpis)[0];
    const summary = `${kpi.name}: ${c.baseline_value} → ${rep?.measured_value} ${kpi.unit} (target ${kpi.target})`;
    run('INSERT INTO validated_solutions (startup_id, challenge_id, use_case, domain, kpi_summary, validated_on) VALUES (?,?,?,?,?,?)', app.startup_id, c.id, c.title, c.domain, summary, today());
    audit(A(s), 'added_to_register', 'challenge', c.id, { startup: app.startup_id });
  }
  run("UPDATE challenges SET status='closed', closed_at=? WHERE id=?", now(), c.id);
  audit(A(s), 'challenge_closed', 'challenge', c.id, { outcome: d.decision });
}

// ---------------- Documents ----------------
export function seedTemplates() {
  for (const t of TEMPLATE_SEED) run('INSERT INTO templates (slug,title,rule_note,body) VALUES (?,?,?,?) ON CONFLICT(slug) DO UPDATE SET title=excluded.title, rule_note=excluded.rule_note, body=excluded.body', t.slug, t.title, t.rule_note, t.body);
}
export function agreementText(pilotId: number) {
  const p = must(one('SELECT * FROM pilots WHERE id=?', pilotId), 'Pilot not found');
  const c = one('SELECT * FROM challenges WHERE id=?', p.challenge_id);
  const d = one('SELECT * FROM departments WHERE id=?', c.department_id);
  const app = one('SELECT * FROM applications WHERE id=?', p.application_id);
  const st = one('SELECT * FROM startups WHERE id=?', app.startup_id);
  const ms = all('SELECT * FROM milestones WHERE pilot_id=? ORDER BY seq', pilotId);
  const t = one("SELECT * FROM templates WHERE slug='pilot-agreement'");
  return render(t.body, {
    date: today(), department: d.name, startup: st.name, challenge_id: c.id, pilot_id: p.id, tier: c.tier, pathway: pathwayFor(c.tier).label, scope: p.scope, duration: p.duration_months,
    budget_head: p.budget_head, sanction_ref: p.sanction_ref, amount: '₹' + p.sanction_amount.toLocaleString('en-IN'), sla: getSettings().paymentSlaDays,
    milestones: ms.map(m => `  ${m.seq}. ${m.title} - ${m.percent}% (₹${m.amount.toLocaleString('en-IN')})${m.kpi_target != null ? `, KPI ${m.kpi_name} ${m.kpi_direction === 'down' ? '≤' : '≥'} ${m.kpi_target}` : ''}${m.is_advance ? ' [advance tranche at signing]' : ''}`).join('\n'),
    data_class: p.data_class, data_mode: p.data_mode, security_notes: p.security_notes || '', ip_clause: p.ip_clause, exit_conditions: p.exit_conditions,
    dept_sign: p.dept_signed_by ? `${p.dept_signed_by} on ${p.dept_signed_at?.slice(0, 10)}` : '(pending)', startup_sign: p.startup_signed_by ? `${p.startup_signed_by} on ${p.startup_signed_at?.slice(0, 10)}` : '(pending)',
  });
}
export function problemStatementText(challengeId: number) {
  const c = must(one('SELECT * FROM challenges WHERE id=?', challengeId), 'Challenge not found');
  const d = one('SELECT * FROM departments WHERE id=?', c.department_id);
  const t = one("SELECT * FROM templates WHERE slug='problem-statement'");
  return render(t.body, {
    title: c.title, department: d.name, problem: c.problem, outcome: c.outcome, baseline: `${c.baseline_metric}: ${c.baseline_value} ${c.baseline_unit} (source: ${c.baseline_source || 'not stated'})`,
    kpis: JSON.parse(c.kpis).map((k: any) => `- ${k.name}: ${k.direction === 'down' ? 'reduce' : 'increase'} to ${k.target} ${k.unit}`).join('\n'),
    budget: '₹' + c.budget.toLocaleString('en-IN'), duration: c.duration_months, data_sensitivity: c.data_sensitivity, tier: c.tier ?? 'not yet assigned',
  });
}
export function procurementPackText(challengeId: number) {
  const c = must(one('SELECT * FROM challenges WHERE id=?', challengeId), 'Challenge not found');
  const p = one('SELECT * FROM pilots WHERE challenge_id=?', challengeId);
  const dec = p && one('SELECT * FROM scale_decisions WHERE pilot_id=?', p.id);
  if (!dec || dec.decision !== 'scale') fail('A procurement pack exists only after a Scale decision');
  const d = one('SELECT * FROM departments WHERE id=?', c.department_id);
  const reg = all('SELECT v.*, s.name startup FROM validated_solutions v JOIN startups s ON s.id=v.startup_id WHERE v.domain=? AND v.use_case=?', c.domain, c.title);
  const routeText: Record<string, string> = { gem: 'GeM listing or purchase hand-off', limited_tender: 'Limited tender among Validated Solutions Register vendors', open_tender: 'Open tender in which pilot evidence is a qualifying credential in place of turnover and experience' };
  return `PROCUREMENT PACK (scale-up)
Department: ${d.name}
Use case: ${c.title}
Route: ${routeText[dec.route]}
Decision rationale: ${dec.rationale}
${dec.preference_justification ? `Preference to pilot winner (legal justification recorded): ${dec.preference_justification}\n` : 'No preference given to the pilot winner. The process stays competitive.\n'}
Validated solutions on the register for this use case:
${reg.map(r => `- ${r.startup}: ${r.kpi_summary} (validated ${r.validated_on})`).join('\n')}

Qualifying credential: independent validation report(s) for pilot #${p.id}.
NOTE: verify the route, thresholds and any preference with the department legal and finance wings before use.`;
}
