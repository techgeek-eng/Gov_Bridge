// Assistive "AI" layer. Deliberately dependency-free and deterministic (TF-IDF cosine + domain lexicon),
// so the prototype runs offline. The functions return explainable output; callers log every suggestion.
// To use an LLM/embeddings later, replace the bodies but keep the signatures.

const STOP = new Set('a an the and or of to in on for with by from at as is are be this that it its we our their into than then so such using use used can will should must may not no per via over under between within across about'.split(' '));

export function tokenize(text: string): string[] {
  return (text.toLowerCase().match(/[a-z0-9]+/g) ?? []).filter(w => w.length > 2 && !STOP.has(w)).map(stem);
}
function stem(w: string) {
  return w.replace(/(ing|ed|es|s|ly)$/, m => (w.length - m.length >= 4 ? '' : m));
}

export const DOMAINS: Record<string, { label: string; words: string[]; kpis: { name: string; unit: string; direction: 'down' | 'up' }[] }> = {
  water: { label: 'Water & Sanitation', words: 'water pipeline leak leakage supply sewage drinking tank pump reservoir flow nrw'.split(' '),
    kpis: [{ name: 'Non-revenue water / leakage', unit: '%', direction: 'down' }, { name: 'Leak detection time', unit: 'hours', direction: 'down' }, { name: 'Households with 24x7 supply', unit: '%', direction: 'up' }] },
  health: { label: 'Health', words: 'health hospital patient clinic medicine diagnosis record telemedicine disease doctor ambulance'.split(' '),
    kpis: [{ name: 'Patient waiting time', unit: 'minutes', direction: 'down' }, { name: 'Records digitised', unit: '%', direction: 'up' }, { name: 'Stock-outs of essential medicines', unit: '%', direction: 'down' }] },
  transport: { label: 'Transport & Traffic', words: 'traffic transport bus road vehicle signal congestion parking commute fleet'.split(' '),
    kpis: [{ name: 'Average commute time', unit: 'minutes', direction: 'down' }, { name: 'Junction waiting time', unit: 'seconds', direction: 'down' }, { name: 'Road accidents', unit: 'per month', direction: 'down' }] },
  agriculture: { label: 'Agriculture', words: 'farm farmer crop agriculture irrigation soil yield pest seed mandi'.split(' '),
    kpis: [{ name: 'Crop yield', unit: 'quintal/acre', direction: 'up' }, { name: 'Water used per acre', unit: 'litres', direction: 'down' }, { name: 'Post-harvest loss', unit: '%', direction: 'down' }] },
  waste: { label: 'Waste & Environment', words: 'waste garbage solid recycling segregation landfill pollution air emission environment'.split(' '),
    kpis: [{ name: 'Waste segregated at source', unit: '%', direction: 'up' }, { name: 'Missed collections', unit: '%', direction: 'down' }, { name: 'Air quality index', unit: 'AQI', direction: 'down' }] },
  governance: { label: 'Governance & Citizen Services', words: 'grievance complaint certificate citizen service application records document portal workflow approval delay'.split(' '),
    kpis: [{ name: 'Average grievance resolution time', unit: 'days', direction: 'down' }, { name: 'Applications processed within SLA', unit: '%', direction: 'up' }, { name: 'Citizen satisfaction', unit: '%', direction: 'up' }] },
  education: { label: 'Education & Skills', words: 'school student teacher education learning skill training attendance curriculum literacy'.split(' '),
    kpis: [{ name: 'Student attendance', unit: '%', direction: 'up' }, { name: 'Learning outcome score', unit: '%', direction: 'up' }, { name: 'Training completion rate', unit: '%', direction: 'up' }] },
  energy: { label: 'Energy', words: 'energy electricity power solar meter grid street light consumption'.split(' '),
    kpis: [{ name: 'Energy consumption', unit: 'kWh', direction: 'down' }, { name: 'Outage duration', unit: 'hours', direction: 'down' }, { name: 'Billing losses', unit: '%', direction: 'down' }] },
};

export function detectDomain(text: string): { key: string; score: number } {
  const toks = new Set(tokenize(text));
  let best = { key: 'governance', score: 0 };
  for (const [key, d] of Object.entries(DOMAINS)) {
    const s = d.words.filter(w => toks.has(stem(w))).length;
    if (s > best.score) best = { key, score: s };
  }
  return best;
}

// ---------- Problem analyser ----------
export type KpiDraft = { name: string; unit: string; direction: 'down' | 'up'; target?: number };
export type ProblemAnalysis = {
  domain: string; domainLabel: string; outcome: string; kpis: KpiDraft[]; questions: string[]; warnings: string[];
};

const SOLUTION_WORDS = /\b(app|software|platform|dashboard|sensor|iot|blockchain|ai|machine learning|portal|system|device|camera|drone)\b/i;

export function analyseProblem(problem: string, baseline?: { metric?: string; value?: number; unit?: string }): ProblemAnalysis {
  const { key } = detectDomain(problem);
  const d = DOMAINS[key];
  const warnings: string[] = [];
  const questions: string[] = [];
  if (SOLUTION_WORDS.test(problem)) warnings.push('The problem text names a technology or product. State the outcome you need instead, and let startups propose the solution.');
  if (problem.trim().split(/\s+/).length < 25) warnings.push('The description is short. Add who is affected, where, how often and what it costs today.');
  if (!/\d/.test(problem) && baseline?.value == null) warnings.push('No numbers found. Baseline data is mandatory so results can be measured before and after.');
  questions.push('What is the current value of the main metric, and where does that number come from?');
  questions.push('What improvement would count as success, and by when?');
  questions.push('Which data can the pilot use, and is any of it personal or sensitive?');

  const kpis: KpiDraft[] = d.kpis.map(k => ({ ...k }));
  if (baseline?.value != null && baseline.value > 0) {
    // First KPI mirrors the baseline metric with a proposed 25% improvement as a starting point for the officer.
    const first = kpis[0];
    const down = first.direction === 'down';
    first.target = Math.round(baseline.value * (down ? 0.75 : 1.25) * 100) / 100;
    if (baseline.metric) first.name = baseline.metric;
    if (baseline.unit) first.unit = baseline.unit;
  }
  const m = baseline?.metric || d.kpis[0].name;
  const verb = d.kpis[0].direction === 'down' ? 'Reduce' : 'Increase';
  const outcome = baseline?.value != null && kpis[0].target != null
    ? `${verb} ${m.toLowerCase()} from ${baseline.value}${baseline.unit ? ' ' + baseline.unit : ''} to ${kpis[0].target}${baseline.unit ? ' ' + baseline.unit : ''} within the pilot period, verified independently.`
    : `${verb} ${m.toLowerCase()} by a measurable margin within the pilot period, verified independently.`;
  return { domain: key, domainLabel: d.label, outcome, kpis, questions, warnings };
}

// ---------- Similarity / duplicate detection ----------
function vec(tokens: string[]) { const v = new Map<string, number>(); tokens.forEach(t => v.set(t, (v.get(t) ?? 0) + 1)); return v; }
function cosine(a: Map<string, number>, b: Map<string, number>, idf: (t: string) => number) {
  let dot = 0, na = 0, nb = 0;
  for (const [t, x] of a) { const w = x * idf(t); na += w * w; const y = b.get(t); if (y) dot += w * y * idf(t); }
  for (const [t, y] of b) { const w = y * idf(t); nb += w * w; }
  return na && nb ? dot / Math.sqrt(na * nb) : 0;
}
function makeIdf(docs: string[][]) {
  const df = new Map<string, number>();
  docs.forEach(d => new Set(d).forEach(t => df.set(t, (df.get(t) ?? 0) + 1)));
  const n = docs.length + 1;
  return (t: string) => Math.log(1 + n / (1 + (df.get(t) ?? 0)));
}

export function findDuplicates(text: string, others: { id: number; title: string; text: string; status: string }[], threshold = 0.3) {
  const q = tokenize(text);
  const docs = others.map(o => tokenize(o.text));
  const idf = makeIdf([q, ...docs]);
  return others
    .map((o, i) => ({ id: o.id, title: o.title, status: o.status, similarity: cosine(vec(q), vec(docs[i]), idf) }))
    .filter(x => x.similarity >= threshold)
    .sort((a, b) => b.similarity - a.similarity).slice(0, 5);
}

// ---------- Semantic matching with explainable sub-scores ----------
const STAGE_SCORE: Record<string, number> = { idea: 0.2, prototype: 0.55, mvp: 0.8, revenue: 1 };
export type StartupLite = { id: number; name: string; domain: string | null; description: string | null; tech_readiness: number | null; stage: string | null };
export type MatchResult = { startupId: number; total: number; domainFit: number; technicalReadiness: number; stage: number; explanation: string };

export function matchStartups(challenge: { title: string; problem: string; outcome: string | null; domain: string | null }, startups: StartupLite[]): MatchResult[] {
  const ctext = `${challenge.title} ${challenge.problem} ${challenge.outcome ?? ''}`;
  const cTok = tokenize(ctext);
  const sTok = startups.map(s => tokenize(`${s.name} ${s.domain ?? ''} ${s.description ?? ''}`));
  const idf = makeIdf([cTok, ...sTok]);
  const cd = challenge.domain || detectDomain(ctext).key;
  return startups.map((s, i) => {
    const text = cosine(vec(cTok), vec(sTok[i]), idf);
    const sd = (s.domain || '').toLowerCase();
    const domainHit = sd === cd.toLowerCase() || detectDomain(`${s.domain} ${s.description}`).key === cd;
    const domainFit = Math.min(1, text * 2.2 + (domainHit ? 0.45 : 0));
    const trl = Math.max(1, Math.min(9, s.tech_readiness ?? 4));
    const technicalReadiness = trl / 9;
    const stage = STAGE_SCORE[s.stage ?? 'prototype'] ?? 0.5;
    const total = 0.6 * domainFit + 0.25 * technicalReadiness + 0.15 * stage;
    const shared = [...new Set(cTok.filter(t => sTok[i].includes(t)))].slice(0, 5);
    const explanation = `Domain fit ${(domainFit * 100).toFixed(0)}%${domainHit ? ' (same domain)' : ''}${shared.length ? `, shared terms: ${shared.join(', ')}` : ''}; technology readiness level ${trl}/9; stage "${s.stage}".`;
    return { startupId: s.id, total: Math.round(total * 100) / 100, domainFit: Math.round(domainFit * 100) / 100, technicalReadiness: Math.round(technicalReadiness * 100) / 100, stage, explanation };
  }).sort((a, b) => b.total - a.total);
}

// ---------- Evidence summariser (extractive) ----------
export function summariseEvidence(text: string, kpi: { name: string; target: number | null; direction: string }, value: number | null): string {
  const sentences = text.split(/(?<=[.!?])\s+|\n+/).map(s => s.trim()).filter(Boolean);
  const kw = tokenize(kpi.name);
  const scored = sentences.map(s => {
    const t = tokenize(s);
    return { s, score: (/\d/.test(s) ? 2 : 0) + t.filter(w => kw.includes(w)).length + (/\b(result|reduc|increas|improv|detect|verified|achiev)/i.test(s) ? 1 : 0) };
  }).sort((a, b) => b.score - a.score).slice(0, 3).map(x => x.s);
  let line = '';
  if (value != null && kpi.target != null) {
    const met = kpi.direction === 'down' ? value <= kpi.target : value >= kpi.target;
    line = `Reported ${kpi.name}: ${value} against target ${kpi.target} (${met ? 'meets' : 'does not meet'} the claim; independent verification required). `;
  }
  return line + (scored.length ? 'Key points: ' + scored.join(' ') : 'No substantive evidence text provided.');
}
