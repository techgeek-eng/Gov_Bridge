// Standard template library. Each template carries the rule/policy it relies on so officers know what to verify.
export const TEMPLATE_SEED: { slug: string; title: string; rule_note: string; body: string }[] = [
  { slug: 'problem-statement', title: 'Outcome-based problem statement',
    rule_note: 'Outcome-based specification principle; baseline and KPIs mandatory. Verify against GFR 2017 Rule 144 (fair and transparent procurement) and the department manual.',
    body: `PROBLEM STATEMENT: {{title}}
Department: {{department}}

1. Problem
{{problem}}

2. Desired outcome
{{outcome}}

3. Baseline
{{baseline}}

4. Success KPIs (locked after approval)
{{kpis}}

5. Constraints
Budget cap: {{budget}} | Duration: {{duration}} months | Data sensitivity: {{data_sensitivity}}
Risk tier: {{tier}}` },
  { slug: 'evaluation-rubric', title: 'Evaluation criteria and scoring rubric',
    rule_note: 'Weights are configurable per department. Evaluators must declare conflicts of interest. Verify against department evaluation guidelines and CVC guidance.',
    body: `EVALUATION RUBRIC
Each criterion is scored 1 to 10. Total is the weighted average.

{{rubric}}

Rejections must carry a reason code: BELOW_THRESHOLD, LOWER_SCORE, INFEASIBLE, DATA_RISK, INCOMPLETE_PROPOSAL, OTHER.` },
  { slug: 'pilot-agreement', title: 'Pilot agreement',
    rule_note: 'Pilot procurement route and delegated financial powers must be confirmed by the department finance and legal wings before signing. Verify against GFR 2017 and the Maharashtra state procurement rules.',
    body: `PILOT AGREEMENT

This agreement is made on {{date}} between {{department}} ("the Department") and {{startup}} ("the Startup").
Reference: Challenge #{{challenge_id}} | Pilot #{{pilot_id}} | Risk tier: {{tier}} | Route: {{pathway}}

1. Purpose and scope
{{scope}}

2. Duration
{{duration}} months from the date of signing, with a sandbox environment as described in clause 5.

3. Sanction and budget
Budget head: {{budget_head}} | Sanction reference: {{sanction_ref}} | Sanctioned amount: {{amount}}

4. Milestones and payment
Payment is released only after independent validation of each milestone. Target payment time after validation: {{sla}} days.
{{milestones}}

5. Data, security and sandbox
Data classification: {{data_class}} | Data mode: {{data_mode}}
{{security_notes}}
Clauses: purpose limitation; security controls; breach notification; return or deletion of data at exit (aligned with the DPDP Act 2023).

6. Intellectual property
{{ip_clause}}

7. Exit conditions
{{exit_conditions}}

8. No guarantee of award
Successful completion does not entitle the Startup to an automatic purchase order. Scale-up follows a compliant procurement route.

Signed for the Department: {{dept_sign}}
Signed for the Startup: {{startup_sign}}` },
  { slug: 'data-ip-clauses', title: 'Data and IP clauses',
    rule_note: 'DPDP Act 2023 and IT Act 2000. Default: startup keeps background and foreground IP; department receives a non-exclusive licence for its own use. Exceptions need explicit approval.',
    body: `DATA AND IP CLAUSES
IP: The Startup retains background and foreground IP. The Department receives a non-exclusive, royalty-free licence to use the solution for its own purposes.
Data: purpose limitation, security controls, breach notification within 72 hours, return or deletion of data at exit.
Higher tiers: only anonymised or synthetic data in the sandbox.` },
  { slug: 'cybersecurity-checklist', title: 'Cybersecurity checklist',
    rule_note: 'Align with CERT-In guidelines and department IT policy. Large-tier pilots need a security review before contracting.',
    body: `CYBERSECURITY CHECKLIST
[ ] Hosting in India-based cloud or department infrastructure
[ ] Encryption in transit (TLS) and at rest
[ ] Role-based access with multi-factor authentication
[ ] Vulnerability assessment completed before go-live
[ ] Logging and incident response contact named
[ ] Data deletion plan at exit` },
  { slug: 'risk-plan', title: 'Risk management plan',
    rule_note: 'Safe-to-fail principle: KPIs and thresholds are agreed and locked before the pilot starts.',
    body: `RISK MANAGEMENT PLAN
Risk | Likelihood | Impact | Mitigation | Owner
Technical failure | | | Fallback to current process | 
Data incident | | | Synthetic data, deletion at exit | 
Vendor delay | | | Milestone-linked payments | 
Outcome: Failed-as-Designed is a valid recorded result; lessons go to the knowledge base.` },
  { slug: 'procurement-pathway', title: 'Procurement pathway guide',
    rule_note: 'Legal vetting required before real use. Verify thresholds and routes against current GFR 2017, GeM and Maharashtra rules.',
    body: `PROCUREMENT PATHWAY GUIDE (scale-up)
(a) GeM listing or purchase: for catalogue-fit solutions.
(b) Limited tender among Validated Solutions Register vendors.
(c) Open tender where pilot evidence counts as a qualifying credential in place of turnover and experience.
(d) Extend or modify the pilot.
No automatic award to the pilot winner. Any preference must be justified by the department legal wing and is recorded.` },
];

export function render(body: string, vars: Record<string, string | number | null | undefined>) {
  return body.replace(/\{\{(\w+)\}\}/g, (_, k) => String(vars[k] ?? '—'));
}
