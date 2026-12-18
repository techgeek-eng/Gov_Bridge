import { requireSession } from '@/lib/auth';
import { createChallengeAction } from '@/lib/actions';
import ChallengeForm from '@/components/ChallengeForm';
import { Flash, Back } from '@/components/ui';

export default async function NewChallenge({ searchParams }: { searchParams: any }) {
  const s = await requireSession();
  if (s.role !== 'officer') return <div className="flash err">Only department officers can create challenges.</div>;
  return <><Back href="/challenges">Challenges</Back><h1>New challenge</h1><Flash searchParams={searchParams} /><ChallengeForm action={createChallengeAction} /></>;
}
