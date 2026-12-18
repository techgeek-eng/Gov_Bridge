import { NextResponse } from 'next/server';
import { getSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { canSeeChallenge } from '@/lib/queries';
import { agreementText, problemStatementText, procurementPackText, AppError } from '@/lib/services';

export async function GET(_: Request, { params }: { params: { kind: string; id: string } }) {
  const s = await getSession();
  if (!s) return new NextResponse('Sign in required', { status: 401 });
  const id = Number(params.id);
  try {
    let text = '', name = '';
    const d = db();
    if (params.kind === 'problem') {
      const c = d.prepare('SELECT * FROM challenges WHERE id=?').get(id) as any;
      if (!c || !canSeeChallenge(s, c)) return new NextResponse('Not found', { status: 404 });
      text = problemStatementText(id); name = `problem-statement-${id}.txt`;
    } else if (params.kind === 'agreement') {
      const p = d.prepare('SELECT p.*, c.department_id, a.startup_id FROM pilots p JOIN challenges c ON c.id=p.challenge_id JOIN applications a ON a.id=p.application_id WHERE p.id=?').get(id) as any;
      const ok = p && (s.role === 'admin' || s.role === 'validator' || (s.role === 'officer' && s.department_id === p.department_id) || (s.role === 'startup' && s.startup_id === p.startup_id));
      if (!ok) return new NextResponse('Not found', { status: 404 });
      text = agreementText(id); name = `pilot-agreement-${id}.txt`;
    } else if (params.kind === 'pack') {
      const c = d.prepare('SELECT * FROM challenges WHERE id=?').get(id) as any;
      if (!c || !(s.role === 'admin' || (s.role === 'officer' && s.department_id === c.department_id))) return new NextResponse('Not found', { status: 404 });
      text = procurementPackText(id); name = `procurement-pack-${id}.txt`;
    } else return new NextResponse('Unknown document', { status: 404 });
    return new NextResponse(text, { headers: { 'Content-Type': 'text/plain; charset=utf-8', 'Content-Disposition': `attachment; filename="${name}"` } });
  } catch (e) { return new NextResponse(e instanceof AppError ? e.message : 'Error', { status: 400 }); }
}
