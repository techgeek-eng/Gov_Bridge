import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { db } from '@/lib/db';

export default async function Register() {
  await requireSession();
  const rows = db().prepare('SELECT v.*, s.name startup, s.website, c.id cid FROM validated_solutions v JOIN startups s ON s.id=v.startup_id JOIN challenges c ON c.id=v.challenge_id ORDER BY v.id DESC').all() as any[];
  return <><h1>Validated Solutions Register</h1>
    <p className="muted">A startup is listed only when independent validation confirms the pilot KPIs. Listing is not an award: scale-up still goes through a compliant, competitive route, and pilot evidence counts as a credential in place of turnover and experience.</p>
    <div className="card"><table><thead><tr><th>Startup</th><th>Validated for</th><th>Verified result</th><th>Date</th></tr></thead><tbody>
      {rows.map(r => <tr key={r.id}><td><b>{r.startup}</b></td><td>{r.use_case}<br /><span className="tag">{r.domain}</span></td><td>{r.kpi_summary}</td><td>{r.validated_on} · <Link href={`/challenges/${r.cid}`}>details</Link></td></tr>)}
      {!rows.length && <tr><td colSpan={4} className="muted">No validated solutions yet.</td></tr>}</tbody></table></div></>;
}
