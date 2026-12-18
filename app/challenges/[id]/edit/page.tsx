import { requireSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { updateChallengeAction } from '@/lib/actions';
import ChallengeForm from '@/components/ChallengeForm';
import { Flash, Back } from '@/components/ui';

export default async function Edit({ params, searchParams }: { params: { id: string }; searchParams: any }) {
  const s = await requireSession();
  const c = db().prepare('SELECT * FROM challenges WHERE id=?').get(Number(params.id)) as any;
  if (!c || (s.role !== 'admin' && s.department_id !== c.department_id) || s.role === 'startup') return <div className="flash err">Challenge not found.</div>;
  if (c.stage > 1) return <><Back href={`/challenges/${c.id}`}>Challenge</Back><div className="flash err">KPIs are locked after submission. This challenge can no longer be edited.</div></>;
  return <><Back href={`/challenges/${c.id}`}>Challenge</Back><h1>Edit draft</h1><Flash searchParams={searchParams} /><ChallengeForm action={updateChallengeAction} initial={c} id={c.id} /></>;
}
