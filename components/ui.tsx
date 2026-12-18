import Link from 'next/link';

export function Flash({ searchParams }: { searchParams?: { err?: string; ok?: string } }) {
  if (searchParams?.err) return <div className="flash err" role="alert">{searchParams.err}</div>;
  if (searchParams?.ok) return <div className="flash ok">{searchParams.ok}</div>;
  return null;
}
export const inr = (n: number | null | undefined) => (n == null ? '—' : '₹' + Number(n).toLocaleString('en-IN'));
export const lakh = (n: number) => (n >= 100000 ? `₹${+(n / 100000).toFixed(2)} lakh` : inr(n));

const STATUS: Record<string, [string, string]> = {
  draft: ['Draft', 'grey'], pending_approval: ['Awaiting approval', 'amber'], approved: ['Approved', 'blue'], published: ['Open for applications', 'green'], screened: ['Screened', 'blue'],
  evaluation: ['In evaluation', 'amber'], pilot_design: ['Pilot design', 'blue'], contracting: ['Contracting', 'amber'], executing: ['Pilot running', 'green'], validation: ['Validation', 'amber'],
  scale_decision: ['Scale-up decision', 'amber'], closed: ['Closed', 'grey'],
};
export function StatusBadge({ status }: { status: string }) { const [l, c] = STATUS[status] ?? [status, 'grey']; return <span className={`badge b-${c}`}>{l}</span>; }
export function TierBadge({ tier }: { tier: string | null }) { if (!tier) return <span className="badge b-grey">Tier pending</span>; return <span className={`badge ${tier === 'Small' ? 'b-green' : tier === 'Medium' ? 'b-amber' : 'b-red'}`}>{tier} tier</span>; }
export function Pill({ c, children }: { c: 'green' | 'amber' | 'red' | 'blue' | 'grey'; children: React.ReactNode }) { return <span className={`badge b-${c}`}>{children}</span>; }

export const STAGES = ['Challenge', 'Approval & tier', 'Publish & discover', 'Eligibility', 'Evaluation', 'Pilot design', 'Contract', 'Execute & measure', 'Validate & pay', 'Scale decision'];
export function StageTracker({ stage, closed }: { stage: number; closed?: boolean }) {
  return <div className="stages" aria-label="Ten-stage pathway">{STAGES.map((n, i) => {
    const k = i + 1; const cls = closed || k < stage ? 'done' : k === stage ? 'cur' : '';
    return <div key={n} className={`stg ${cls}`}><i>{closed || k < stage ? '✓' : k}</i>{n}</div>;
  })}</div>;
}
export function Back({ href, children }: { href: string; children: React.ReactNode }) { return <p className="muted"><Link href={href}>← {children}</Link></p>; }
export const dateOnly = (s?: string | null) => (s ? s.slice(0, 10) : '—');
