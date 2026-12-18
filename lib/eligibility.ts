import type { Settings } from './settings';
import { today } from './db';

export type Startup = {
  id: number; name: string; registration_no: string | null; incorporated_on: string | null;
  recognition: string; recognition_no: string | null; docs_complete: number; blacklisted: number;
};
export type Gate = { pass: boolean; checks: { label: string; pass: boolean }[] };

// Two gates only. Deliberately NO turnover or prior-experience test: evidence from the pilot replaces track record.
export function gate1Formal(s: Startup): Gate {
  const checks = [
    { label: 'Registration number provided', pass: !!s.registration_no?.trim() },
    { label: 'Incorporation date valid and in the past', pass: !!s.incorporated_on && s.incorporated_on <= today() },
    { label: 'Not blacklisted or debarred', pass: !s.blacklisted },
    { label: 'Mandatory documents uploaded', pass: !!s.docs_complete },
  ];
  return { pass: checks.every(c => c.pass), checks };
}
export function gate2Status(s: Startup, cfg: Settings): Gate {
  const recognised = cfg.recognisedStatuses.includes(s.recognition);
  const checks = [
    { label: `Recognised startup (accepted: ${cfg.recognisedStatuses.join(' or ')})`, pass: recognised },
    { label: 'Recognition number provided', pass: !!s.recognition_no?.trim() },
  ];
  return { pass: checks.every(c => c.pass), checks };
}
