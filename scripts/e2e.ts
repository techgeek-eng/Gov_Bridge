// End-to-end test of the judges' demo scenario plus the key guard-rails. Uses a throwaway database.
import fs from 'fs'; import os from 'os'; import path from 'path';
process.env.GOVBRIDGE_DB = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'gb-')), 'e2e.db');
let pass = 0, failN = 0;
const ok = (c: any, m: string) => { if (c) { pass++; console.log('  ok  ', m); } else { failN++; console.log('  FAIL', m); } };
const throws = (f: () => any, m: string, part?: string) => { try { f(); ok(false, m + ' (expected an error)'); } catch (e: any) { ok(!part || e.message.includes(part), m + ` -> "${e.message.slice(0, 70)}"`); } };

(async () => {
  const S = await import('../lib/services'); const { seedBase, sess } = await import('../lib/seed'); const { db } = await import('../lib/db'); const { verifyChain } = await import('../lib/audit');
  const { analyseProblem } = await import('../lib/ai');
  seedBase();
  const off = sess('officer@water.gov.in'), admin = sess('admin@govbridge.in'), v1 = sess('validator1@govbridge.in');
  const row = (sql: string, ...p: any[]) => db().prepare(sql).get(...p) as any;

  console.log('1. Challenge with AI problem analyser');
  const an = S.aiAnalyse(off, 'Undetected leakage in the pipeline network wastes water. About 38 percent of supplied water is lost before reaching households in the pilot zone.', { metric: 'Non-revenue water', value: 38, unit: '%' });
  ok(an.analysis.domain === 'water', 'domain detected as water');
  ok(an.analysis.kpis[0].target === 28.5, 'KPI target proposed as 25% improvement on baseline (28.5)');
  ok(analyseProblem('We need a mobile app and a dashboard').warnings.some(w => w.includes('technology')), 'warns when problem names a solution');
  throws(() => S.createChallenge(off, { title: 'x', problem: 'y', baseline_metric: '', baseline_value: '', kpis: [], budget: 1, duration_months: 1, data_sensitivity: 'internal' }), 'baseline is mandatory', 'Baseline');
  const id = S.createChallenge(off, { title: 'Reduce undetected pipeline leakage', problem: 'Undetected leakage in the pipeline network wastes water. About 38 percent of supplied water is lost before reaching households in the pilot zone.', domain: 'water',
    baseline_metric: 'Non-revenue water', baseline_value: 38, baseline_unit: '%', baseline_source: 'SCADA audit 2025-26', kpis: [{ name: 'Non-revenue water', unit: '%', direction: 'down', target: 28 }], budget: 3000000, duration_months: 4, data_sensitivity: 'internal', citizen_facing: true });
  S.submitForApproval(off, id);
  ok(row('SELECT tier t FROM challenges WHERE id=?', id).t === 'Medium', 'tier engine marks it Medium');
  S.approveChallenge(off, id, 'Officer approval');
  ok(row('SELECT status s FROM challenges WHERE id=?', id).s === 'pending_approval', 'Medium tier needs a second approval');
  throws(() => S.approveChallenge(off, id, 'again'), 'a second approval must come from someone else', 'administrator');
  S.approveChallenge(admin, id, 'Finance concurrence');
  ok(row('SELECT kpis_locked k FROM challenges WHERE id=?', id).k === 1, 'KPIs lock after final approval');
  throws(() => S.updateChallenge(off, id, {} as any), 'locked challenge cannot be edited', 'locked');

  console.log('2. Publish, discovery, apply');
  S.publishChallenge(off, id);
  const top = S.suggestedStartups(id);
  ok(top[0].startup.name === 'AquaSense Analytics', 'semantic matching ranks AquaSense first: ' + top.slice(0, 3).map(t => `${t.startup.name} ${t.total}`).join(', '));
  ok(top.findIndex(t => t.startup.domain === 'health') > 2, 'health startups rank lower');
  S.applyToChallenge(sess('aquasense@startup.in'), id, 'Acoustic leak detection with ML across the zone.', 2400000);
  S.applyToChallenge(sess('hydrotrack@startup.in'), id, 'Flow and pressure analytics for non-revenue water.', 2200000);
  S.applyToChallenge(sess('pipeguard@startup.in'), id, 'Robotic inspection of mains.', 2800000);
  throws(() => S.applyToChallenge(sess('aquasense@startup.in'), id, 'again', 1), 'duplicate application blocked', 'already');

  console.log('3. Two-gate eligibility (no turnover / experience test)');
  S.runEligibility(off, id);
  const apps = db().prepare('SELECT a.*, s.name FROM applications a JOIN startups s ON s.id=a.startup_id WHERE challenge_id=?').all(id) as any[];
  ok(apps.filter(a => a.eligible).length === 2, 'two eligible, one rejected at gate 2 (unrecognised)');
  ok(apps.find(a => a.name === 'PipeGuard Tech').reason_text.includes('Recognised startup'), 'ineligibility reason is recorded');

  console.log('4. Evaluation by independent panel (3 evaluators for Medium)');
  S.startEvaluation(off, id);
  const asg = db().prepare('SELECT e.*, u.email FROM eval_assignments e JOIN users u ON u.id=e.evaluator_id').all() as any[];
  ok(asg.length === 6, '3 evaluators randomly assigned to each of 2 applications');
  const first = asg[0];
  S.declareConflict(sess(first.email), first.id, 'Former colleague of the founder');
  ok(db().prepare("SELECT COUNT(*) n FROM eval_assignments WHERE application_id=? AND status!='conflict'").get(first.application_id) as any && (db().prepare("SELECT COUNT(*) n FROM eval_assignments WHERE application_id=? AND status!='conflict'").get(first.application_id) as any).n === 3, 'conflicted evaluator replaced automatically');
  throws(() => S.submitEvaluation(sess(first.email), first.application_id, { innovation: 9, feasibility: 9, impact: 9, scalability: 9, viability: 9 }, ''), 'conflicted evaluator cannot score', 'not assigned');
  const aqua = apps.find(a => a.name === 'AquaSense Analytics'), hydro = apps.find(a => a.name === 'HydroTrack Labs');
  throws(() => S.selectApplication(off, aqua.id), 'cannot select before evaluation completes', 'not complete');
  const live = db().prepare("SELECT e.*, u.email FROM eval_assignments e JOIN users u ON u.id=e.evaluator_id WHERE e.status='assigned'").all() as any[];
  for (const a of live) { const g = a.application_id === aqua.id ? 8 : 5; S.submitEvaluation(sess(a.email), a.application_id, { innovation: g, feasibility: g, impact: g, scalability: g, viability: g }, 'ok'); }
  throws(() => S.selectApplication(off, hydro.id), 'low scorer cannot be selected', 'below the minimum');
  S.selectApplication(off, aqua.id);
  const rej = row('SELECT * FROM applications WHERE id=?', hydro.id);
  ok(rej.status === 'rejected' && rej.reason_code === 'BELOW_THRESHOLD', 'other startup rejected with a reason code');

  console.log('5. Pilot design with guard-rails');
  const ms = S.defaultMilestones(28, 38, 'down');
  const base = { scope: 'Acoustic sensors in zone 4', budget_head: 'Innovation Fund', sanction_ref: 'SAN/2026/77', sanction_amount: 2400000, duration_months: 4, data_class: 'internal', data_mode: 'real', exit_conditions: 'Exit on two missed milestones', milestones: ms };
  throws(() => S.createPilot(off, id, { ...base, sanction_ref: '' }), 'no pilot without sanction reference', 'sanction');
  throws(() => S.createPilot(off, id, { ...base, sanction_amount: 9000000 }), 'sanction cannot exceed budget cap', 'budget cap');
  throws(() => S.createPilot(off, id, { ...base, data_class: 'personal', data_mode: 'real' }), 'personal data in Medium tier must be anonymised', 'anonymised');
  throws(() => S.createPilot(off, id, { ...base, milestones: ms.map(m => ({ ...m, percent: 10 })) }), 'milestones must add to 100', '100');
  const pid = S.createPilot(off, id, base);
  ok(row('SELECT COUNT(*) n FROM milestones WHERE pilot_id=?', pid).n === 4, 'four milestones created');
  ok(row('SELECT pathway p FROM pilots WHERE id=?', pid).p === 'innovation_pilot', 'pathway selector chose innovation pilot');
  ok(S.agreementText(pid).includes('AquaSense Analytics') && S.agreementText(pid).includes('The Startup retains'), 'agreement generated with default IP clause');

  console.log('6. Contracting, evidence, validation, payments');
  S.signAgreement(off, pid);
  ok(row('SELECT status s FROM pilots WHERE id=?', pid).s === 'contracting', 'one signature is not enough');
  S.signAgreement(sess('aquasense@startup.in'), pid);
  ok(row('SELECT status s FROM pilots WHERE id=?', pid).s === 'active', 'both signatures activate the pilot');
  const m = db().prepare('SELECT * FROM milestones WHERE pilot_id=? ORDER BY seq').all(pid) as any[];
  const aq = sess('aquasense@startup.in');
  throws(() => S.submitEvidence(aq, m[1].id, 'skip ahead', 30), 'milestones must be done in order', 'earlier');
  S.submitEvidence(aq, m[0].id, 'Sensors installed. Baseline NRW measured at 38 percent.', 38);
  ok(row('SELECT evidence_summary s FROM milestones WHERE id=?', m[0].id).s.includes('Key points'), 'AI evidence summary created');
  throws(() => S.validateMilestone(sess('evaluator1@govbridge.in'), m[0].id, 38, 'x', ''), 'only validators can validate', 'validators');
  S.validateMilestone(v1, m[0].id, 38, 'Baseline verified from SCADA logs.', '');
  ok(row('SELECT COUNT(*) n FROM payments WHERE pilot_id=?', pid).n === 1, 'verified milestone makes a payment ready with SLA timer');
  S.submitEvidence(aq, m[1].id, 'Leaks fixed in 6 segments; NRW fell to 34 percent.', 34);
  S.validateMilestone(v1, m[1].id, 34, 'Measured 34 percent against a target of 34. Verified.', '');
  ok(row('SELECT status s FROM milestones WHERE id=?', m[1].id).s === 'verified', 'milestone 2 verified at target');
  S.submitEvidence(aq, m[2].id, 'Further leaks repaired. NRW is now 31 percent.', 31);
  S.validateMilestone(v1, m[2].id, 31, 'Measured 31 against target 30.5. Not met.', 'Resubmit');
  ok(row('SELECT status s FROM milestones WHERE id=?', m[2].id).s === 'failed', 'a missed KPI fails the milestone and releases no payment');
  ok(row('SELECT COUNT(*) n FROM payments WHERE pilot_id=?', pid).n === 2, 'no payment created for the failed milestone');
  S.submitEvidence(aq, m[2].id, 'More repairs. NRW is now 30 percent.', 30);
  S.validateMilestone(v1, m[2].id, 30, 'Verified after rework.', '');
  S.submitEvidence(aq, m[3].id, 'Final measurement 27 percent. Handover done.', 27);
  S.validateMilestone(v1, m[3].id, 27, 'Verified on site with flow meters.', '');
  ok(row('SELECT status s FROM pilots WHERE id=?', pid).s === 'completed', 'pilot completes when all milestones verified');
  ok(row('SELECT stage s FROM challenges WHERE id=?', id).s === 10, 'challenge reaches stage 10');
  const pays = db().prepare('SELECT * FROM payments WHERE pilot_id=?').all(pid) as any[];
  throws(() => S.markPaid(off, pays[0].id, 'REF1', { sanction: true, report: false, invoice: true }), 'payment checklist enforced', 'checklist');
  S.markPaid(off, pays[0].id, 'TRS/1001', { sanction: true, report: true, invoice: true });
  ok(row('SELECT status s FROM payments WHERE id=?', pays[0].id).s === 'paid', 'payment released');

  console.log('7. Scale-up decision');
  throws(() => S.decideScale(off, pid, { decision: 'scale', rationale: 'good' }), 'scale needs a compliant route', 'route');
  throws(() => S.decideScale(off, pid, { decision: 'scale', route: 'open_tender', rationale: 'good', preference: true }), 'preference needs legal justification', 'justification');
  S.decideScale(off, pid, { decision: 'scale', route: 'limited_tender', rationale: 'KPIs verified; NRW fell 38 to 27 percent.' });
  ok(row('SELECT COUNT(*) n FROM validated_solutions').n === 1, 'solution added to Validated Solutions Register');
  ok(S.procurementPackText(id).includes('Limited tender'), 'procurement pack generated');
  ok(row('SELECT status s FROM challenges WHERE id=?', id).s === 'closed', 'challenge closed; outcome in knowledge base');

  console.log('8. Audit log');
  const chain = verifyChain();
  ok(chain.ok && chain.count > 40, `hash chain verifies over ${chain.count} events`);
  throws(() => db().prepare("UPDATE audit_events SET action='x' WHERE id=1").run(), 'audit log rejects UPDATE', 'append-only');
  throws(() => db().prepare('DELETE FROM audit_events').run(), 'audit log rejects DELETE', 'append-only');
  ok(row("SELECT COUNT(*) n FROM audit_events WHERE action='ai_suggestion'").n >= 2, 'AI suggestions are logged');
  console.log(`\n${pass} passed, ${failN} failed`); process.exit(failN ? 1 : 0);
})();
