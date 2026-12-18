import Link from 'next/link';
import { db } from '@/lib/db';
import { computeStats } from '@/lib/queries';
import { inr } from '@/components/ui';

export default function PublicView() {
  const st = computeStats();
  const open = db().prepare("SELECT c.id, c.title, c.budget, c.domain, d.name dept FROM challenges c JOIN departments d ON d.id=c.department_id WHERE c.stage=3 ORDER BY c.id DESC").all() as any[];
  const tpl = db().prepare('SELECT title FROM templates').all() as any[];
  const x = (v: number | null, u = '') => (v == null ? '—' : v + u);
  return <><h1>GovBridge public view</h1><p className="muted">Open challenges, templates and aggregate outcomes. No personal or commercial data is shown.</p>
    <div className="grid g4" style={{ marginBottom: '1rem' }}><div className="stat"><b>{st.challenges}</b><span>Challenges posted</span></div><div className="stat"><b>{x(st.daysToPayment, ' d')}</b><span>Average days to payment</span></div>
      <div className="stat"><b>{x(st.pilotSuccess, '%')}</b><span>Pilot success rate</span></div><div className="stat"><b>{x(st.scaleRate, '%')}</b><span>Scale-up rate</span></div></div>
    <div className="card"><h2>Open challenges</h2>{open.map(c => <div key={c.id} className="kpi"><span>{c.title}<br /><span className="muted">{c.dept} · budget up to {inr(c.budget)}</span></span><Link href="/login">Sign in to apply</Link></div>)}{!open.length && <p className="muted">No open challenges right now.</p>}</div>
    <div className="card"><h2>Template library</h2><p>{tpl.map(t => <span key={t.title} className="tag">{t.title}</span>)}</p></div></>;
}
