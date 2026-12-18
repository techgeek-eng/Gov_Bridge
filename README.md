# GovBridge: Startup-Friendly Public Procurement Mechanism

Prototype for SIH 2026, PS 26136 (Government of Maharashtra). Built to the working document: ten-stage pathway,
risk tiering, two-gate eligibility, independent validation, Validated Solutions Register, safe-to-fail audit trail.

Stack: Next.js 14 (App Router) + TypeScript, SQLite (better-sqlite3), JWT sessions (jose) with role-based access.

## Run it

```bash
npm install
cp .env.example .env.local      # set JWT_SECRET
npm run seed                    # creates data/govbridge.db with demo users, startups and history
npm run dev                     # http://localhost:3000
```

All demo accounts use the password `demo1234`. The login page has one-click buttons.

| Role | Email |
|---|---|
| Water Dept officer (runs the demo) | officer@water.gov.in |
| Health / Urban Dev officers | officer@health.gov.in, officer@urban.gov.in |
| Administrator (second approver, rules, audit) | admin@govbridge.in |
| Evaluators | evaluator1..5@govbridge.in |
| Validators | validator1..2@govbridge.in |
| Startups | aquasense, hydrotrack, pipeguard, mediqueue, stockwise, urbanflow, kisansense, civicdesk, greenloop @startup.in |

## Judge demo (water leakage), about 10 minutes

1. **Officer (water)**: New challenge. Paste a plain-language problem, enter baseline 38 %, click *AI: analyse problem*. Set budget 30,00,000, 4 months, citizen-facing. Save, submit: tier engine says **Medium**. Approve (level 1).
2. **Admin**: open the challenge, approve (level 2). KPIs lock.
3. **Officer**: Publish. See AI-suggested startups with explainable scores.
4. **Startups** (aquasense, hydrotrack, pipeguard): apply. No turnover test. PipeGuard fails Gate 2 (not recognised).
5. **Officer**: run eligibility, start evaluation (3 evaluators assigned at random).
6. **Evaluators**: score. Try declaring a conflict of interest on one.
7. **Officer**: select AquaSense; HydroTrack is rejected automatically with a reason code.
8. **Officer**: design the pilot (data classification, IP clause, 4 milestones), then both sides sign the generated agreement.
9. **AquaSense** submits evidence per milestone; **validator1** verifies each. Each verified milestone creates a payment with an SLA timer.
10. **Officer**: release payments (checklist enforced), record **Scale** with a purchase route. The solution joins the Validated Solutions Register and a procurement pack can be downloaded.
11. **Admin**: Audit log shows every step and the hash-chain check.

Seeded history already contains a completed and scaled pilot (Health), a *Failed-as-Designed* pilot, a payment past its SLA, and a published Urban challenge awaiting screening.

## Tests

```bash
npm run test:e2e     # 49 checks of the full scenario and guard-rails on a throwaway database
```

## Where things live

- `lib/services.ts` all business rules and the ten stages (every UI action goes through it)
- `lib/tier.ts` risk tier engine; `lib/eligibility.ts` two-gate screening; `lib/settings.ts` configurable rules (admin page)
- `lib/ai.ts` assistive layer: problem analyser, duplicate detection, semantic matching, evidence summariser
- `lib/audit.ts` append-only, hash-chained audit log (SQLite triggers reject UPDATE and DELETE)
- `lib/templates.ts` standard template library, each with a rule note
- `app/` pages; `lib/actions.ts` server actions

## Honest limits of this prototype

- **AI is rule-based, not an LLM.** It uses TF-IDF similarity and a domain lexicon so it runs offline and is explainable. Replace the bodies in `lib/ai.ts` with LLM and embedding calls; signatures stay the same. Every suggestion is logged and nothing is auto-decided.
- **No live integrations.** Startup India, GeM, CPPP and treasury are not connected. Recognition is self-declared; payments are recorded and exportable only as documents.
- **Tier thresholds, rubric weights, the 30-day payment SLA and route names are illustrative.** Calibrate with finance and legal wings (see section 11 of the working document). Legal vetting of the scale-up pathway is required before real use.
- Not production hardened: set a strong `JWT_SECRET`, add HTTPS, rate limiting, file upload and virus scanning, backups, and a VAPT before go-live.
- Not built yet: Marathi interface, e-sign/DSC, document upload for evidence, email notifications, PostgreSQL (SQLite is used for easy demos; the schema ports directly).
