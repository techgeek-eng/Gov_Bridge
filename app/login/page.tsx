import { loginAction } from '@/lib/actions';
import { Flash } from '@/components/ui';

const DEMO = [
  ['officer@water.gov.in', 'Department officer (Water)', 'Runs the demo scenario'], ['officer@health.gov.in', 'Department officer (Health)', 'Has completed pilots'], ['admin@govbridge.in', 'Administrator', 'Second approver, rules, audit'],
  ['evaluator1@govbridge.in', 'Evaluator', 'Scores proposals'], ['validator1@govbridge.in', 'Independent validator', 'Verifies pilot evidence'], ['aquasense@startup.in', 'Startup: AquaSense Analytics', 'Water leak detection'],
  ['hydrotrack@startup.in', 'Startup: HydroTrack Labs', 'Water analytics'], ['pipeguard@startup.in', 'Startup: PipeGuard Tech', 'Not recognised, fails gate 2'],
];
export default function Login({ searchParams }: { searchParams: any }) {
  return <div className="login">
    <h1>GovBridge</h1><p className="muted">A startup-friendly public procurement mechanism. Sign in with a demo account.</p>
    <Flash searchParams={searchParams} />
    <form action={loginAction} className="card"><label htmlFor="email">Email</label><input id="email" name="email" type="email" required /><label htmlFor="password">Password</label><input id="password" name="password" type="password" required />
      <p><button className="btn">Sign in</button></p></form>
    <details className="card" open><summary>Demo accounts (password: demo1234)</summary>
      {DEMO.map(([e, r, n]) => <form action={loginAction} className="demo" key={e}><input type="hidden" name="email" value={e} /><input type="hidden" name="password" value="demo1234" />
        <button className="btn sec sm" title={n}>{r}<span className="muted"> — {e}</span></button></form>)}
      <p className="muted">Other accounts: officer@urban.gov.in, evaluator2..5@govbridge.in, validator2@govbridge.in, and mediqueue, stockwise, urbanflow, kisansense, civicdesk, greenloop @startup.in.</p>
    </details></div>;
}
