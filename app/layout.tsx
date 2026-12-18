import './globals.css';
import Link from 'next/link';
import type { Metadata } from 'next';
import { getSession } from '@/lib/auth';
import { logoutAction } from '@/lib/actions';

export const metadata: Metadata = { title: 'GovBridge | Startup-friendly public procurement', description: 'Outcome-based challenges, safe pilots and evidence-based scale-up for government departments and startups.' };
export const dynamic = 'force-dynamic';

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const s = await getSession();
  const r = s?.role;
  return (
    <html lang="en"><body>
      <nav className="top">
        <Link href="/" className="brand">GovBridge</Link>
        {s && <>
          <Link href="/">Dashboard</Link>
          <Link href="/challenges">Challenges</Link>
          {r === 'evaluator' && <Link href="/evaluations">My evaluations</Link>}
          {r === 'startup' && <Link href="/startup">My profile</Link>}
          <Link href="/register">Validated register</Link>
          <Link href="/knowledge">Knowledge base</Link>
          <Link href="/templates">Templates</Link>
          {r === 'admin' && <><Link href="/admin">Rules</Link><Link href="/audit">Audit log</Link></>}
        </>}
        <span className="sp" />
        {s ? <><span className="who">{s.name} · {s.role}</span><form action={logoutAction}><button>Sign out</button></form></> : <><Link href="/public">Public view</Link><Link href="/login">Sign in</Link></>}
      </nav>
      <main>{children}</main>
    </body></html>
  );
}
