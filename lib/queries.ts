import { db, daysBetween, today } from './db';
import { runEscalations } from './services';
import type { Session } from './services';

const all = (sql: string, ...p: any[]) => db().prepare(sql).all(...p) as any[];
const one = (sql: string, ...p: any[]) => db().prepare(sql).get(...p) as any;

export function computeStats() {
  runEscalations();
  const contracted = all("SELECT c.published_at, p.contracted_at FROM pilots p JOIN challenges c ON c.id=p.challenge_id WHERE p.contracted_at IS NOT NULL AND c.published_at IS NOT NULL");
  const paid = all("SELECT ready_on, paid_on FROM payments WHERE status='paid'");
  const avg = (xs: number[]) => (xs.length ? Math.round((xs.reduce((a, b) => a + b, 0) / xs.length) * 10) / 10 : null);
  const finished = one("SELECT SUM(status='completed') ok, SUM(status='terminated') bad FROM pilots");
  const dec = one("SELECT COUNT(*) n, SUM(decision='scale') sc FROM scale_decisions");
  return {
    challenges: one('SELECT COUNT(*) n FROM challenges').n as number,
    open: one("SELECT COUNT(*) n FROM challenges WHERE status != 'closed'").n as number,
    startups: one('SELECT COUNT(*) n FROM startups').n as number,
    daysToPilot: avg(contracted.map(r => daysBetween(r.published_at.slice(0, 10), r.contracted_at.slice(0, 10)))),
    daysToPayment: avg(paid.map(r => daysBetween(r.ready_on, r.paid_on))),
    pilotSuccess: (finished.ok || 0) + (finished.bad || 0) ? Math.round(((finished.ok || 0) / ((finished.ok || 0) + (finished.bad || 0))) * 100) : null,
    scaleRate: dec.n ? Math.round(((dec.sc || 0) / dec.n) * 100) : null,
    overdue: one("SELECT COUNT(*) n FROM payments WHERE status='pending' AND due_by < ?", today()).n as number,
    pilots: one('SELECT COUNT(*) n FROM pilots').n as number,
    register: one('SELECT COUNT(*) n FROM validated_solutions').n as number,
  };
}

// What each role may see in the challenge list. Startups see only published challenges and later; evaluators only those they are assigned to.
export function visibleChallenges(s: Session) {
  const base = `SELECT c.*, d.name dept FROM challenges c JOIN departments d ON d.id=c.department_id`;
  if (s.role === 'admin') return all(`${base} ORDER BY c.id DESC`);
  if (s.role === 'officer') return all(`${base} WHERE c.department_id=? ORDER BY c.id DESC`, s.department_id);
  if (s.role === 'startup') return all(`${base} WHERE c.stage >= 3 ORDER BY c.id DESC`);
  if (s.role === 'evaluator') return all(`${base} WHERE c.id IN (SELECT a.challenge_id FROM applications a JOIN eval_assignments e ON e.application_id=a.id WHERE e.evaluator_id=?) ORDER BY c.id DESC`, s.id);
  return all(`${base} WHERE c.id IN (SELECT p.challenge_id FROM pilots p) ORDER BY c.id DESC`);
}
export function canSeeChallenge(s: Session, c: any) {
  if (s.role === 'admin') return true;
  if (s.role === 'officer') return s.department_id === c.department_id;
  if (s.role === 'startup') return c.stage >= 3;
  return visibleChallenges(s).some(x => x.id === c.id);
}
