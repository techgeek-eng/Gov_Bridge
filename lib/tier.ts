import type { Settings } from './settings';

export type TierInput = { budget: number; duration_months: number; data_sensitivity: string; citizen_facing: boolean; critical_system: boolean };
export type TierResult = { tier: 'Small' | 'Medium' | 'Large'; reasons: string[]; evaluators: number; approval: string };

const rank = { Small: 0, Medium: 1, Large: 2 } as const;
const names = ['Small', 'Medium', 'Large'] as const;

// Value alone is not enough: data sensitivity, criticality and citizen exposure also raise the tier.
export function assignTier(i: TierInput, s: Settings): TierResult {
  const reasons: string[] = [];
  let r = 0;
  const bump = (to: number, why: string) => { if (to > r) r = to; reasons.push(why); };
  const lakh = (n: number) => `₹${(n / 100000).toFixed(n % 100000 ? 1 : 0)} lakh`;

  if (i.budget > s.tiers.mediumMax) bump(2, `Budget ${lakh(i.budget)} exceeds ${lakh(s.tiers.mediumMax)}`);
  else if (i.budget > s.tiers.smallMax) bump(1, `Budget ${lakh(i.budget)} is between ${lakh(s.tiers.smallMax)} and ${lakh(s.tiers.mediumMax)}`);
  else reasons.push(`Budget ${lakh(i.budget)} is within the Small limit of ${lakh(s.tiers.smallMax)}`);

  if (i.duration_months > s.tiers.mediumMonths) bump(2, `Duration ${i.duration_months} months exceeds ${s.tiers.mediumMonths}`);
  else if (i.duration_months > s.tiers.smallMonths) bump(1, `Duration ${i.duration_months} months exceeds ${s.tiers.smallMonths}`);

  if (i.data_sensitivity === 'sensitive') bump(2, 'Sensitive data raises the tier to Large');
  else if (i.data_sensitivity === 'personal') bump(1, 'Personal data raises the tier to at least Medium');
  if (i.critical_system) bump(2, 'Critical system raises the tier to Large');
  if (i.citizen_facing) bump(1, 'Citizen-facing system raises the tier to at least Medium');

  const tier = names[r];
  return {
    tier, reasons,
    evaluators: tier === 'Small' ? 1 : tier === 'Medium' ? 3 : 5,
    approval: tier === 'Small' ? 'Head of department' : tier === 'Medium' ? 'Department and finance' : 'Higher-level committee',
  };
}
export const tierRank = (t: string) => rank[t as keyof typeof rank] ?? 0;
