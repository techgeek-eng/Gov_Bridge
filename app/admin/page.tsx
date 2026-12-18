import { requireSession } from '@/lib/auth';
import { getSettings } from '@/lib/settings';
import { db } from '@/lib/db';
import { settingsAction } from '@/lib/actions';
import { Flash } from '@/components/ui';

export default async function Admin({ searchParams }: { searchParams: any }) {
  const s = await requireSession();
  if (s.role !== 'admin') return <div className="flash err">Administrators only.</div>;
  const c = getSettings();
  const users = db().prepare('SELECT u.email, u.name, u.role, d.name dept FROM users u LEFT JOIN departments d ON d.id=u.department_id ORDER BY u.role, u.id').all() as any[];
  return <><Flash searchParams={searchParams} /><h1>Rules configuration</h1><p className="muted">Maharashtra default profile. Thresholds are illustrative and must be calibrated to the state's financial rules.</p>
    <form action={settingsAction} className="card"><input type="hidden" name="back" value="/admin" />
      <h2>Startup status accepted at Gate 2</h2>{['DPIIT', 'Maharashtra', 'Other state'].map(r => <label key={r} className="chk"><input type="checkbox" name={`rs_${r}`} defaultChecked={c.recognisedStatuses.includes(r)} />{r}</label>)}
      <h2 style={{ marginTop: '1rem' }}>Risk tier thresholds</h2><div className="grid g4"><div><label>Small up to (₹)</label><input name="smallMax" type="number" defaultValue={c.tiers.smallMax} /></div><div><label>Medium up to (₹)</label><input name="mediumMax" type="number" defaultValue={c.tiers.mediumMax} /></div>
        <div><label>Small up to (months)</label><input name="smallMonths" type="number" defaultValue={c.tiers.smallMonths} /></div><div><label>Medium up to (months)</label><input name="mediumMonths" type="number" defaultValue={c.tiers.mediumMonths} /></div></div>
      <h2 style={{ marginTop: '1rem' }}>Evaluation rubric weights (must total 100)</h2><div className="grid g4">{c.rubric.map(r => <div key={r.key}><label>{r.label}</label><input name={`w_${r.key}`} type="number" defaultValue={r.weight} /></div>)}</div>
      <div className="grid g3"><div><label>Minimum average score to select</label><input name="minScore" type="number" step="any" defaultValue={c.shortlistMinScore} /></div><div><label>Payment SLA (days after validation)</label><input name="sla" type="number" defaultValue={c.paymentSlaDays} /></div>
        <div><label>Suggested advance for Small tier (%)</label><input name="advance" type="number" defaultValue={c.advancePercentSmall} /></div></div>
      <p><button className="btn">Save rules</button></p></form>
    <div className="card"><h2>Users</h2><table><thead><tr><th>Name</th><th>Email</th><th>Role</th><th>Department</th></tr></thead><tbody>{users.map(u => <tr key={u.email}><td>{u.name}</td><td>{u.email}</td><td>{u.role}</td><td>{u.dept ?? '—'}</td></tr>)}</tbody></table></div></>;
}
