import { db } from './db';

export type Settings = {
  recognisedStatuses: string[];           // which recognitions count as "startup status"
  tiers: { smallMax: number; mediumMax: number; smallMonths: number; mediumMonths: number }; // rupees
  rubric: { key: string; label: string; weight: number }[];
  paymentSlaDays: number;
  advancePercentSmall: number;            // first tranche at signing for Small tier
  shortlistMinScore: number;
};

export const DEFAULT_SETTINGS: Settings = {
  recognisedStatuses: ['DPIIT', 'Maharashtra'],
  tiers: { smallMax: 1000000, mediumMax: 5000000, smallMonths: 3, mediumMonths: 6 },
  rubric: [
    { key: 'innovation', label: 'Innovation', weight: 25 },
    { key: 'feasibility', label: 'Feasibility', weight: 25 },
    { key: 'impact', label: 'Impact', weight: 25 },
    { key: 'scalability', label: 'Scalability', weight: 15 },
    { key: 'viability', label: 'Viability', weight: 10 },
  ],
  paymentSlaDays: 30,
  advancePercentSmall: 20,
  shortlistMinScore: 6,
};

export function getSettings(): Settings {
  const row = db().prepare("SELECT value FROM settings WHERE key='config'").get() as { value: string } | undefined;
  return row ? { ...DEFAULT_SETTINGS, ...JSON.parse(row.value) } : DEFAULT_SETTINGS;
}
export function saveSettings(s: Settings) {
  db().prepare("INSERT INTO settings (key,value) VALUES ('config',?) ON CONFLICT(key) DO UPDATE SET value=excluded.value").run(JSON.stringify(s));
}
