import { requireSession } from '@/lib/auth';
import { db } from '@/lib/db';

export default async function Templates() {
  await requireSession();
  const rows = db().prepare('SELECT * FROM templates ORDER BY id').all() as any[];
  return <><h1>Standard templates</h1><p className="muted">Each template names the rule or policy it relies on, so officers know what to verify.</p>
    {rows.map(t => <details key={t.id} className="card"><summary>{t.title}</summary><p className="muted"><b>Rule note:</b> {t.rule_note}</p><pre className="doc">{t.body}</pre></details>)}</>;
}
