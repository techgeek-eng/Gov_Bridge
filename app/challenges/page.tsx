import Link from 'next/link';
import { requireSession } from '@/lib/auth';
import { visibleChallenges } from '@/lib/queries';
import { Flash, StatusBadge, TierBadge, inr } from '@/components/ui';

export default async function Challenges({ searchParams }: { searchParams: any }) {
  const s = await requireSession();
  const list = visibleChallenges(s);
  return <><Flash searchParams={searchParams} /><div className="row"><h1>Challenges</h1>{s.role === 'officer' && <Link className="btn right" href="/challenges/new">+ New challenge</Link>}</div>
    <div className="card"><table><thead><tr><th>Challenge</th><th>Department</th><th>Budget</th><th>Tier</th><th>Status</th></tr></thead><tbody>
      {list.map(c => <tr key={c.id}><td><Link href={`/challenges/${c.id}`}>{c.title}</Link></td><td>{c.dept}</td><td>{inr(c.budget)}</td><td><TierBadge tier={c.tier} /></td><td><StatusBadge status={c.status} /></td></tr>)}
      {!list.length && <tr><td colSpan={5} className="muted">Nothing to show yet.</td></tr>}</tbody></table></div></>;
}
