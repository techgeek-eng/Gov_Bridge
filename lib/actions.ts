'use server';
import { redirect } from 'next/navigation';
import { revalidatePath } from 'next/cache';
import { login, logout, requireSession } from './auth';
import * as S from './services';
import { db } from './db';
import { audit } from './audit';
import { getSettings, saveSettings } from './settings';

const f = (fd: FormData, k: string) => String(fd.get(k) ?? '');
const id = (fd: FormData, k = 'id') => Number(fd.get(k));
const withMsg = (path: string, key: 'err' | 'ok', msg: string) => `${path}${path.includes('?') ? '&' : '?'}${key}=${encodeURIComponent(msg)}`;

// Runs a service call, turning business-rule errors into a message on the page instead of a crash.
async function act(fd: FormData, okMsg: string, fn: (s: S.Session) => string | void) {
  const s = await requireSession();
  const back = f(fd, 'back') || '/';
  let target = back; let err: string | null = null;
  try { const r = fn(s); if (r) target = r; } catch (e) { if (e instanceof S.AppError) err = e.message; else throw e; }
  revalidatePath('/', 'layout');
  redirect(err ? withMsg(back, 'err', err) : withMsg(target, 'ok', okMsg));
}

export async function loginAction(fd: FormData) {
  const ok = await login(f(fd, 'email'), f(fd, 'password'));
  redirect(ok ? '/' : '/login?err=' + encodeURIComponent('Wrong email or password'));
}
export async function logoutAction() { logout(); redirect('/login'); }

function challengeInput(fd: FormData): S.ChallengeInput {
  const kpis = [0, 1, 2].map(i => ({ name: f(fd, `kpi_name_${i}`), unit: f(fd, `kpi_unit_${i}`), direction: (f(fd, `kpi_dir_${i}`) === 'up' ? 'up' : 'down') as 'up' | 'down', target: f(fd, `kpi_target_${i}`) }))
    .filter(k => k.name.trim() && String(k.target).trim() !== '');
  return { title: f(fd, 'title'), problem: f(fd, 'problem'), outcome: f(fd, 'outcome'), domain: f(fd, 'domain'), baseline_metric: f(fd, 'baseline_metric'), baseline_value: f(fd, 'baseline_value'),
    baseline_unit: f(fd, 'baseline_unit'), baseline_source: f(fd, 'baseline_source'), kpis, budget: f(fd, 'budget'), duration_months: f(fd, 'duration_months'),
    data_sensitivity: f(fd, 'data_sensitivity'), citizen_facing: !!fd.get('citizen_facing'), critical_system: !!fd.get('critical_system') };
}
export async function createChallengeAction(fd: FormData) { return act(fd, 'Challenge saved as a draft', s => `/challenges/${S.createChallenge(s, challengeInput(fd))}`); }
export async function updateChallengeAction(fd: FormData) { return act(fd, 'Challenge updated', s => { S.updateChallenge(s, id(fd), challengeInput(fd)); return `/challenges/${id(fd)}`; }); }
export async function submitApprovalAction(fd: FormData) { return act(fd, 'Submitted. Risk tier assigned', s => S.submitForApproval(s, id(fd))); }
export async function approveAction(fd: FormData) { return act(fd, 'Approval recorded', s => S.approveChallenge(s, id(fd), f(fd, 'note'))); }
export async function publishAction(fd: FormData) { return act(fd, 'Challenge published to startups', s => { S.publishChallenge(s, id(fd)); S.logMatching(s, id(fd)); }); }
export async function applyAction(fd: FormData) { return act(fd, 'Application submitted', s => S.applyToChallenge(s, id(fd), f(fd, 'proposal'), f(fd, 'cost'))); }
export async function eligibilityAction(fd: FormData) { return act(fd, 'Eligibility screening complete', s => S.runEligibility(s, id(fd))); }
export async function startEvalAction(fd: FormData) { return act(fd, 'Evaluation started. Evaluators assigned at random', s => S.startEvaluation(s, id(fd))); }
export async function conflictAction(fd: FormData) { return act(fd, 'Conflict recorded and a replacement evaluator assigned', s => { S.declareConflict(s, id(fd, 'assignment'), f(fd, 'note')); return '/evaluations'; }); }
export async function evaluateAction(fd: FormData) {
  return act(fd, 'Score submitted', s => {
    const scores: Record<string, string> = {}; for (const r of getSettings().rubric) scores[r.key] = f(fd, r.key);
    S.submitEvaluation(s, id(fd, 'application'), scores, f(fd, 'comment')); return '/evaluations';
  });
}
export async function rejectAction(fd: FormData) { return act(fd, 'Application rejected with reason code', s => S.rejectApplication(s, id(fd, 'application'), f(fd, 'code'), f(fd, 'text'))); }
export async function selectAction(fd: FormData) { return act(fd, 'Startup selected. Move on to pilot design', s => S.selectApplication(s, id(fd, 'application'))); }
export async function pilotAction(fd: FormData) {
  return act(fd, 'Pilot designed. Agreement generated and awaiting signatures', s => {
    const milestones = [0, 1, 2, 3, 4, 5].map(i => ({ title: f(fd, `m_title_${i}`), percent: f(fd, `m_pct_${i}`), kpi_target: f(fd, `m_kpi_${i}`), due_days: f(fd, `m_due_${i}`) })).filter(m => m.title.trim());
    const pid = S.createPilot(s, id(fd), { scope: f(fd, 'scope'), budget_head: f(fd, 'budget_head'), sanction_ref: f(fd, 'sanction_ref'), sanction_amount: f(fd, 'sanction_amount'), duration_months: f(fd, 'duration_months'),
      data_class: f(fd, 'data_class'), data_mode: f(fd, 'data_mode'), ip_clause: f(fd, 'ip_clause'), security_notes: f(fd, 'security_notes'), exit_conditions: f(fd, 'exit_conditions'), advance: !!fd.get('advance'), milestones });
    return `/pilots/${pid}`;
  });
}
export async function signAction(fd: FormData) { return act(fd, 'Agreement signed', s => S.signAgreement(s, id(fd))); }
export async function evidenceAction(fd: FormData) { return act(fd, 'Evidence submitted for independent validation', s => S.submitEvidence(s, id(fd, 'milestone'), f(fd, 'text'), f(fd, 'value'))); }
export async function validateAction(fd: FormData) { return act(fd, 'Validation report recorded', s => S.validateMilestone(s, id(fd, 'milestone'), f(fd, 'measured'), f(fd, 'findings'), f(fd, 'recommendation'))); }
export async function payAction(fd: FormData) { return act(fd, 'Payment marked as released', s => S.markPaid(s, id(fd, 'payment'), f(fd, 'reference'), { sanction: !!fd.get('c_sanction'), report: !!fd.get('c_report'), invoice: !!fd.get('c_invoice') })); }
export async function terminateAction(fd: FormData) { return act(fd, 'Pilot terminated under its exit conditions', s => S.terminatePilot(s, id(fd), f(fd, 'reason'))); }
export async function scaleAction(fd: FormData) {
  return act(fd, 'Decision recorded', s => S.decideScale(s, id(fd), { decision: f(fd, 'decision'), route: f(fd, 'route'), rationale: f(fd, 'rationale'), preference: !!fd.get('preference'), preference_justification: f(fd, 'justification'), lessons: f(fd, 'lessons') }));
}
export async function profileAction(fd: FormData) {
  return act(fd, 'Profile saved', s => {
    if (s.role !== 'startup' || !s.startup_id) throw new S.AppError('Only startups have a profile');
    db().prepare('UPDATE startups SET name=?, registration_no=?, incorporated_on=?, recognition=?, recognition_no=?, domain=?, description=?, tech_readiness=?, stage=?, docs_complete=?, website=? WHERE id=?')
      .run(f(fd, 'name'), f(fd, 'registration_no'), f(fd, 'incorporated_on'), f(fd, 'recognition'), f(fd, 'recognition_no'), f(fd, 'domain'), f(fd, 'description'), Number(f(fd, 'tech_readiness')) || 4, f(fd, 'stage'), fd.get('docs_complete') ? 1 : 0, f(fd, 'website'), s.startup_id);
    audit({ id: s.id, name: s.name, role: s.role }, 'profile_updated', 'startup', s.startup_id, {});
  });
}
export async function settingsAction(fd: FormData) {
  return act(fd, 'Rules updated', s => {
    if (s.role !== 'admin') throw new S.AppError('Only administrators can change rules');
    const cur = getSettings();
    const rubric = cur.rubric.map(r => ({ ...r, weight: Number(f(fd, `w_${r.key}`)) }));
    if (rubric.some(r => !(r.weight >= 0)) || rubric.reduce((a, r) => a + r.weight, 0) !== 100) throw new S.AppError('Rubric weights must add up to 100');
    const next = { ...cur, rubric, recognisedStatuses: ['DPIIT', 'Maharashtra', 'Other state'].filter(x => fd.get('rs_' + x)),
      tiers: { ...cur.tiers, smallMax: Number(f(fd, 'smallMax')), mediumMax: Number(f(fd, 'mediumMax')), smallMonths: Number(f(fd, 'smallMonths')), mediumMonths: Number(f(fd, 'mediumMonths')) },
      paymentSlaDays: Number(f(fd, 'sla')), advancePercentSmall: Number(f(fd, 'advance')), shortlistMinScore: Number(f(fd, 'minScore')) };
    if (!next.recognisedStatuses.length) throw new S.AppError('Accept at least one startup recognition type');
    if (!(next.tiers.smallMax > 0 && next.tiers.mediumMax > next.tiers.smallMax)) throw new S.AppError('Medium limit must be above the Small limit');
    saveSettings(next);
    audit({ id: s.id, name: s.name, role: s.role }, 'rules_changed', 'settings', null, next);
  });
}
// Called from the challenge wizard (client component). Suggestions only; the officer decides.
export async function analyseAction(problem: string, metric: string, value: string, unit: string, challengeId?: number) {
  const s = await requireSession();
  if (s.role !== 'officer') return null;
  return S.aiAnalyse(s, problem, { metric: metric || undefined, value: value === '' ? undefined : Number(value), unit: unit || undefined }, challengeId);
}
