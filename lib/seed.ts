import bcrypt from 'bcryptjs';
import { db, today, addDays } from './db';
import { audit } from './audit';
import { seedTemplates, createChallenge, submitForApproval, approveChallenge, publishChallenge, applyToChallenge, runEligibility, startEvaluation, submitEvaluation,
  selectApplication, createPilot, defaultMilestones, signAgreement, submitEvidence, validateMilestone, markPaid, decideScale, terminatePilot, type Session } from './services';

export const DEMO_PASSWORD = 'demo1234';

export function sess(email: string): Session {
  const u = db().prepare('SELECT * FROM users WHERE email=?').get(email) as any;
  if (!u) throw new Error('no user ' + email);
  return { id: u.id, name: u.name, email: u.email, role: u.role, department_id: u.department_id, startup_id: u.startup_id };
}

export function seedBase() {
  const d = db();
  const hash = bcrypt.hashSync(DEMO_PASSWORD, 8);
  const dep = d.prepare('INSERT INTO departments (name, district) VALUES (?,?)');
  dep.run('Water Supply and Sanitation Department', 'Pune');
  dep.run('Public Health Department', 'Nagpur');
  dep.run('Urban Development Department', 'Mumbai');

  const st = d.prepare(`INSERT INTO startups (name, registration_no, incorporated_on, recognition, recognition_no, domain, description, tech_readiness, stage, docs_complete, blacklisted, website)
    VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`);
  const startups: any[][] = [
    ['AquaSense Analytics', 'U72900MH2022PTC001', '2022-03-14', 'DPIIT', 'DIPP10021', 'water', 'Acoustic sensors and machine learning that detect underground pipeline leakage and estimate leak location in water distribution networks.', 7, 'mvp', 1, 0, 'aquasense.example'],
    ['HydroTrack Labs', 'U74999MH2023PTC002', '2023-06-01', 'Maharashtra', 'MH-SU-2231', 'water', 'Flow and pressure monitoring dashboards for municipal water supply, with anomaly alerts for non-revenue water.', 6, 'prototype', 1, 0, 'hydrotrack.example'],
    ['PipeGuard Tech', 'U29100MH2024PTC003', '2024-01-20', 'none', '', 'water', 'Robotic inspection crawlers for large-diameter water pipelines.', 5, 'prototype', 1, 0, 'pipeguard.example'],
    ['MediQueue', 'U85100MH2021PTC004', '2021-09-09', 'DPIIT', 'DIPP11877', 'health', 'Hospital outpatient queue and appointment management with wait-time prediction, reducing patient waiting time in busy clinics.', 8, 'revenue', 1, 0, 'mediqueue.example'],
    ['StockWise Health', 'U85200MH2022PTC005', '2022-11-02', 'DPIIT', 'DIPP12990', 'health', 'Barcode and RFID based medicine stock tracking for hospital wards and district stores.', 5, 'prototype', 1, 0, 'stockwise.example'],
    ['UrbanFlow AI', 'U60200MH2023PTC006', '2023-02-17', 'DPIIT', 'DIPP13310', 'transport', 'Camera-based adaptive traffic signal control that cuts junction waiting time and congestion.', 6, 'mvp', 1, 0, 'urbanflow.example'],
    ['KisanSense', 'U01100MH2022PTC007', '2022-08-30', 'DPIIT', 'DIPP12011', 'agriculture', 'Soil moisture sensing and irrigation advisory for small farms to reduce water use per acre.', 6, 'mvp', 1, 0, 'kisansense.example'],
    ['CivicDesk', 'U72200MH2023PTC008', '2023-04-12', 'DPIIT', 'DIPP13555', 'governance', 'Grievance management workflow with automatic routing and SLA tracking for citizen complaints.', 7, 'mvp', 1, 0, 'civicdesk.example'],
    ['GreenLoop Recyclers', 'U37200MH2024PTC009', '2024-02-05', 'Maharashtra', 'MH-SU-3011', 'waste', 'Household waste segregation tracking with QR bins and collector app.', 4, 'idea', 0, 0, 'greenloop.example'],
  ];
  startups.forEach(s => st.run(...s));

  const us = d.prepare('INSERT INTO users (email, name, password_hash, role, department_id, startup_id) VALUES (?,?,?,?,?,?)');
  us.run('officer@water.gov.in', 'Meera Kulkarni (Water Dept officer)', hash, 'officer', 1, null);
  us.run('officer@health.gov.in', 'Rahul Deshmukh (Health Dept officer)', hash, 'officer', 2, null);
  us.run('officer@urban.gov.in', 'Sunita Patil (Urban Dev officer)', hash, 'officer', 3, null);
  us.run('admin@govbridge.in', 'Admin (Finance and Governance)', hash, 'admin', null, null);
  for (let i = 1; i <= 5; i++) us.run(`evaluator${i}@govbridge.in`, `Evaluator ${i}`, hash, 'evaluator', null, null);
  us.run('validator1@govbridge.in', 'Validator 1 (Independent)', hash, 'validator', null, null);
  us.run('validator2@govbridge.in', 'Validator 2 (Independent)', hash, 'validator', null, null);
  const emails = ['aquasense', 'hydrotrack', 'pipeguard', 'mediqueue', 'stockwise', 'urbanflow', 'kisansense', 'civicdesk', 'greenloop'];
  emails.forEach((e, i) => us.run(`${e}@startup.in`, `${startups[i][0]} (founder)`, hash, 'startup', null, i + 1));
  seedTemplates();
  audit(null, 'system_seeded', 'system', null, { note: 'Demo data loaded' });
}

// ---- helper to push a challenge through the whole pathway (used for demo history) ----
export function fastForward(o: { officer: string; title: string; problem: string; domain: string; metric: string; baseline: number; unit: string; target: number; direction: 'down' | 'up';
  budget: number; months: number; sensitivity: string; citizen?: boolean; applicants: string[]; winner: string; scores: number; data_mode?: string; data_class?: string; upto?: 'scale' | 'terminate' | 'open' }) {
  const off = sess(o.officer), admin = sess('admin@govbridge.in');
  const id = createChallenge(off, {
    title: o.title, problem: o.problem, outcome: '', domain: o.domain, baseline_metric: o.metric, baseline_value: o.baseline, baseline_unit: o.unit, baseline_source: 'Department records FY 2025-26',
    kpis: [{ name: o.metric, unit: o.unit, direction: o.direction, target: o.target }], budget: o.budget, duration_months: o.months, data_sensitivity: o.sensitivity, citizen_facing: !!o.citizen,
  });
  submitForApproval(off, id);
  approveChallenge(off, id, 'Approved');
  const c = db().prepare('SELECT tier FROM challenges WHERE id=?').get(id) as any;
  if (c.tier !== 'Small') approveChallenge(admin, id, 'Finance concurrence');
  publishChallenge(off, id);
  for (const a of o.applicants) applyToChallenge(sess(`${a}@startup.in`), id, `We propose a proven ${a} solution for: ${o.title}. Pilot plan with baseline measurement and weekly reporting.`, o.budget * 0.8);
  if (o.upto === 'open') return id;
  runEligibility(off, id);
  startEvaluation(off, id);
  const apps = db().prepare("SELECT a.id, s.email FROM applications a JOIN users s ON s.startup_id=a.startup_id WHERE a.challenge_id=? AND a.eligible=1").all(id) as any[];
  const asg = db().prepare('SELECT e.application_id, u.email FROM eval_assignments e JOIN users u ON u.id=e.evaluator_id WHERE e.application_id IN (SELECT id FROM applications WHERE challenge_id=?)').all(id) as any[];
  for (const a of asg) {
    const isWinner = apps.find(x => x.id === a.application_id)?.email.startsWith(o.winner);
    const base = isWinner ? o.scores : o.scores - 2;
    submitEvaluation(sess(a.email), a.application_id, { innovation: base, feasibility: base, impact: base, scalability: base, viability: base }, 'Scored against rubric');
  }
  const win = apps.find(x => x.email.startsWith(o.winner))!;
  selectApplication(off, win.id);
  const ms = defaultMilestones(o.target, o.baseline, o.direction);
  const pid = createPilot(off, id, {
    scope: `Pilot of ${o.winner} for: ${o.title}. Sandbox deployment on a limited area with weekly KPI reporting.`, budget_head: 'Innovation Fund (Grant 42)', sanction_ref: `SAN/2026/${id}`,
    sanction_amount: o.budget, duration_months: o.months, data_class: o.data_class ?? o.sensitivity, data_mode: o.data_mode ?? 'real', exit_conditions: 'Exit if two consecutive milestones miss their KPI by more than 30%, or on a data-protection breach.',
    advance: false, milestones: ms,
  });
  signAgreement(off, pid);
  signAgreement(sess(`${o.winner}@startup.in`), pid);
  return id;
}

export function seedHistory() {
  const d = db();
  const val1 = sess('validator1@govbridge.in');
  // 1. Completed and scaled
  const c1 = fastForward({ officer: 'officer@health.gov.in', title: 'Reduce outpatient waiting time in district hospitals', domain: 'health', metric: 'Average patient waiting time', baseline: 90, unit: 'minutes', target: 45, direction: 'down',
    problem: 'Patients at district hospital outpatient departments wait about 90 minutes on average before seeing a doctor. Queues are managed on paper, peak hours are unpredictable and patients leave without treatment.',
    budget: 3000000, months: 5, sensitivity: 'personal', citizen: true, applicants: ['mediqueue', 'civicdesk'], winner: 'mediqueue', scores: 8, data_class: 'personal', data_mode: 'anonymised' });
  const p1 = d.prepare('SELECT id FROM pilots WHERE challenge_id=?').get(c1) as any;
  const ms1 = d.prepare('SELECT * FROM milestones WHERE pilot_id=? ORDER BY seq').all(p1.id) as any[];
  const st1 = sess('mediqueue@startup.in');
  for (const m of ms1) {
    submitEvidence(st1, m.id, `Deployed queue system in OPD. Measured average waiting time of ${m.kpi_target} minutes across 4 weeks of data. Daily logs attached.`, m.kpi_target - 1);
    validateMilestone(val1, m.id, m.kpi_target - 1, 'Reviewed raw logs and timestamps from the hospital system. Measurement is consistent.', 'Proceed');
  }
  const pays1 = d.prepare('SELECT * FROM payments WHERE pilot_id=? ORDER BY id').all(p1.id) as any[];
  pays1.forEach((p, i) => { if (i < pays1.length - 1) markPaid(sess('officer@health.gov.in'), p.id, `TRS/${p.id}`, { sanction: true, report: true, invoice: true }); });
  d.prepare('UPDATE payments SET due_by=?, ready_on=? WHERE id=?').run(addDays(today(), -12), addDays(today(), -42), pays1[pays1.length - 1].id); // an overdue payment, to show SLA escalation
  d.prepare("UPDATE payments SET ready_on=?, due_by=? WHERE status='paid'").run(addDays(today(), -20), addDays(today(), 10));
  decideScale(sess('officer@health.gov.in'), p1.id, { decision: 'scale', route: 'gem', rationale: 'All four milestones verified independently; waiting time fell from 90 to 44 minutes. Catalogue-fit solution, so GeM hand-off is appropriate.', lessons: 'Training of front-desk staff in week 1 was the main success factor.' });

  // 2. Failed as designed
  const c2 = fastForward({ officer: 'officer@health.gov.in', title: 'Track medicine stock in ward stores to prevent stock-outs', domain: 'health', metric: 'Stock-outs of essential medicines', baseline: 18, unit: '%', target: 8, direction: 'down',
    problem: 'Ward stores run out of essential medicines about 18 percent of the time because stock is tracked in paper registers. Reordering is late and nobody sees the shortage until it happens.',
    budget: 800000, months: 3, sensitivity: 'internal', applicants: ['stockwise'], winner: 'stockwise', scores: 7, data_mode: 'real' });
  const p2 = d.prepare('SELECT id FROM pilots WHERE challenge_id=?').get(c2) as any;
  const m2 = d.prepare('SELECT * FROM milestones WHERE pilot_id=? ORDER BY seq').all(p2.id) as any[];
  submitEvidence(sess('stockwise@startup.in'), m2[0].id, 'RFID tags fitted to 40 percent of items. Stock-out rate still 17 percent because tag reads fail in metal cabinets.', 17.5);
  validateMilestone(val1, m2[0].id, 17.5, 'Independent audit shows read failures in metal cabinets. KPI not met.', 'Stop or redesign');
  terminatePilot(sess('officer@health.gov.in'), p2.id, 'First milestone missed by a wide margin and the technical cause cannot be fixed within the sanctioned budget.');
  decideScale(sess('officer@health.gov.in'), p2.id, { decision: 'failed_as_designed', rationale: 'Pilot ran as agreed. KPIs were locked in advance and independent validation showed the approach does not work in metal cabinets. Decision recorded without blame.', lessons: 'RFID needs a trial in the real storage environment before pilot approval. Consider barcode scanning for metal storage.' });

  // 3. Published, awaiting screening
  fastForward({ officer: 'officer@urban.gov.in', title: 'Cut waiting time at congested city junctions', domain: 'transport', metric: 'Average junction waiting time', baseline: 140, unit: 'seconds', target: 90, direction: 'down',
    problem: 'Vehicles wait about 140 seconds at the ten busiest junctions during peak hours because signals run on fixed timings. Congestion raises fuel use and commute time.',
    budget: 2500000, months: 4, sensitivity: 'internal', citizen: true, applicants: ['urbanflow', 'greenloop'], winner: 'urbanflow', scores: 8, upto: 'open' });
  audit(null, 'history_seeded', 'system', null, { note: 'Demo history created through the same workflow services' });
}
