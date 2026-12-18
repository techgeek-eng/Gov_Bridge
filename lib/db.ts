import Database from 'better-sqlite3';
import path from 'path';
import fs from 'fs';

const DB_PATH = process.env.GOVBRIDGE_DB || path.join(process.cwd(), 'data', 'govbridge.db');

const SCHEMA = `
CREATE TABLE IF NOT EXISTS departments (id INTEGER PRIMARY KEY, name TEXT NOT NULL, district TEXT);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY, email TEXT UNIQUE NOT NULL, name TEXT NOT NULL, password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('officer','startup','evaluator','validator','admin')),
  department_id INTEGER REFERENCES departments(id), startup_id INTEGER
);
CREATE TABLE IF NOT EXISTS startups (
  id INTEGER PRIMARY KEY, name TEXT NOT NULL, registration_no TEXT, incorporated_on TEXT,
  recognition TEXT NOT NULL DEFAULT 'none', recognition_no TEXT, domain TEXT, description TEXT,
  tech_readiness INTEGER DEFAULT 5, stage TEXT DEFAULT 'prototype', docs_complete INTEGER DEFAULT 0,
  blacklisted INTEGER DEFAULT 0, website TEXT
);
CREATE TABLE IF NOT EXISTS challenges (
  id INTEGER PRIMARY KEY, department_id INTEGER NOT NULL REFERENCES departments(id), created_by INTEGER REFERENCES users(id),
  title TEXT NOT NULL, problem TEXT NOT NULL, outcome TEXT, domain TEXT,
  baseline_metric TEXT, baseline_value REAL, baseline_unit TEXT, baseline_source TEXT,
  kpis TEXT NOT NULL DEFAULT '[]', budget REAL NOT NULL DEFAULT 0, duration_months INTEGER NOT NULL DEFAULT 3,
  data_sensitivity TEXT NOT NULL DEFAULT 'internal', citizen_facing INTEGER NOT NULL DEFAULT 0, critical_system INTEGER NOT NULL DEFAULT 0,
  tier TEXT, tier_reasons TEXT, kpis_locked INTEGER NOT NULL DEFAULT 0,
  stage INTEGER NOT NULL DEFAULT 1, status TEXT NOT NULL DEFAULT 'draft',
  created_at TEXT NOT NULL, approved_at TEXT, published_at TEXT, closed_at TEXT, selected_application_id INTEGER
);
CREATE TABLE IF NOT EXISTS applications (
  id INTEGER PRIMARY KEY, challenge_id INTEGER NOT NULL REFERENCES challenges(id), startup_id INTEGER NOT NULL REFERENCES startups(id),
  proposal TEXT NOT NULL, proposed_cost REAL, created_at TEXT NOT NULL,
  gate1 TEXT, gate2 TEXT, eligible INTEGER, eligibility_notes TEXT,
  status TEXT NOT NULL DEFAULT 'submitted', reason_code TEXT, reason_text TEXT, match_score REAL, match_detail TEXT,
  UNIQUE (challenge_id, startup_id)
);
CREATE TABLE IF NOT EXISTS eval_assignments (
  id INTEGER PRIMARY KEY, application_id INTEGER NOT NULL REFERENCES applications(id), evaluator_id INTEGER NOT NULL REFERENCES users(id),
  status TEXT NOT NULL DEFAULT 'assigned', coi_note TEXT, UNIQUE (application_id, evaluator_id)
);
CREATE TABLE IF NOT EXISTS evaluations (
  id INTEGER PRIMARY KEY, application_id INTEGER NOT NULL REFERENCES applications(id), evaluator_id INTEGER NOT NULL REFERENCES users(id),
  scores TEXT NOT NULL, total REAL NOT NULL, comment TEXT, created_at TEXT NOT NULL, UNIQUE (application_id, evaluator_id)
);
CREATE TABLE IF NOT EXISTS pilots (
  id INTEGER PRIMARY KEY, challenge_id INTEGER NOT NULL UNIQUE REFERENCES challenges(id), application_id INTEGER NOT NULL REFERENCES applications(id),
  scope TEXT NOT NULL, duration_months INTEGER NOT NULL, budget_head TEXT, sanction_ref TEXT, sanction_amount REAL NOT NULL,
  pathway TEXT, data_class TEXT NOT NULL, data_mode TEXT NOT NULL, ip_clause TEXT NOT NULL, security_notes TEXT, exit_conditions TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'design', created_at TEXT NOT NULL, contracted_at TEXT,
  dept_signed_by TEXT, startup_signed_by TEXT, dept_signed_at TEXT, startup_signed_at TEXT
);
CREATE TABLE IF NOT EXISTS milestones (
  id INTEGER PRIMARY KEY, pilot_id INTEGER NOT NULL REFERENCES pilots(id), seq INTEGER NOT NULL, title TEXT NOT NULL,
  percent REAL NOT NULL, amount REAL NOT NULL, due_on TEXT, kpi_name TEXT, kpi_target REAL, kpi_direction TEXT DEFAULT 'down',
  is_advance INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending', evidence_text TEXT, evidence_value REAL, evidence_at TEXT, evidence_summary TEXT
);
CREATE TABLE IF NOT EXISTS validation_reports (
  id INTEGER PRIMARY KEY, milestone_id INTEGER NOT NULL REFERENCES milestones(id), validator_id INTEGER NOT NULL REFERENCES users(id),
  measured_value REAL, kpi_met INTEGER NOT NULL, findings TEXT NOT NULL, recommendation TEXT, created_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS payments (
  id INTEGER PRIMARY KEY, milestone_id INTEGER NOT NULL UNIQUE REFERENCES milestones(id), pilot_id INTEGER NOT NULL REFERENCES pilots(id),
  amount REAL NOT NULL, ready_on TEXT NOT NULL, due_by TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending',
  paid_on TEXT, reference TEXT, escalated_at TEXT, checklist TEXT
);
CREATE TABLE IF NOT EXISTS scale_decisions (
  id INTEGER PRIMARY KEY, pilot_id INTEGER NOT NULL UNIQUE REFERENCES pilots(id), decision TEXT NOT NULL,
  route TEXT, rationale TEXT NOT NULL, preference_justification TEXT, lessons TEXT, decided_by INTEGER REFERENCES users(id), decided_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS validated_solutions (
  id INTEGER PRIMARY KEY, startup_id INTEGER NOT NULL REFERENCES startups(id), challenge_id INTEGER NOT NULL REFERENCES challenges(id),
  use_case TEXT NOT NULL, domain TEXT, kpi_summary TEXT, validated_on TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS templates (
  id INTEGER PRIMARY KEY, slug TEXT UNIQUE NOT NULL, title TEXT NOT NULL, rule_note TEXT NOT NULL, body TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS approvals (
  id INTEGER PRIMARY KEY, challenge_id INTEGER NOT NULL REFERENCES challenges(id), level INTEGER NOT NULL, approver_id INTEGER NOT NULL REFERENCES users(id),
  approver_role TEXT NOT NULL, note TEXT, created_at TEXT NOT NULL, UNIQUE (challenge_id, level)
);
CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE IF NOT EXISTS audit_events (
  id INTEGER PRIMARY KEY AUTOINCREMENT, ts TEXT NOT NULL, actor_id INTEGER, actor_name TEXT, actor_role TEXT,
  action TEXT NOT NULL, entity TEXT NOT NULL, entity_id INTEGER, detail TEXT, prev_hash TEXT NOT NULL, hash TEXT NOT NULL
);
CREATE TRIGGER IF NOT EXISTS audit_no_update BEFORE UPDATE ON audit_events BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
CREATE TRIGGER IF NOT EXISTS audit_no_delete BEFORE DELETE ON audit_events BEGIN SELECT RAISE(ABORT, 'audit log is append-only'); END;
`;

declare global { var __gbdb: Database.Database | undefined; }

export function db(): Database.Database {
  if (!globalThis.__gbdb) {
    fs.mkdirSync(path.dirname(DB_PATH), { recursive: true });
    const d = new Database(DB_PATH);
    d.pragma('journal_mode = WAL');
    d.pragma('foreign_keys = ON');
    d.exec(SCHEMA);
    globalThis.__gbdb = d;
  }
  return globalThis.__gbdb;
}

export const now = () => new Date().toISOString();
export const today = () => new Date().toISOString().slice(0, 10);
export function addDays(date: string, days: number) {
  const d = new Date(date); d.setDate(d.getDate() + days); return d.toISOString().slice(0, 10);
}
export function daysBetween(a: string, b: string) {
  return Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000);
}
