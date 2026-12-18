'use client';
import { useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { analyseAction } from '@/lib/actions';

type Kpi = { name: string; unit: string; direction: string; target: number | string };
export default function ChallengeForm({ action, initial, id }: { action: (fd: FormData) => void; initial?: any; id?: number }) {
  const ref = useRef<HTMLFormElement>(null);
  const [res, setRes] = useState<any>(null);
  const [pending, start] = useTransition();
  const kpis: Kpi[] = initial ? JSON.parse(initial.kpis) : [];
  const v = (k: string, d: any = '') => initial?.[k] ?? d;
  const set = (name: string, val: string) => { const el = ref.current?.elements.namedItem(name) as HTMLInputElement | null; if (el) el.value = val; };

  function analyse() {
    const g = (n: string) => ((ref.current?.elements.namedItem(n) as HTMLInputElement)?.value ?? '');
    start(async () => {
      const r = await analyseAction(g('problem'), g('baseline_metric'), g('baseline_value'), g('baseline_unit'), id);
      if (!r) return;
      setRes(r);
      set('domain', r.analysis.domain);
      if (!g('outcome')) set('outcome', r.analysis.outcome);
      r.analysis.kpis.forEach((k: any, i: number) => {
        if (!g(`kpi_name_${i}`)) { set(`kpi_name_${i}`, k.name); set(`kpi_unit_${i}`, k.unit); set(`kpi_dir_${i}`, k.direction); if (k.target != null) set(`kpi_target_${i}`, String(k.target)); }
      });
      if (!g('baseline_metric')) set('baseline_metric', r.analysis.kpis[0].name);
    });
  }

  return <form ref={ref} action={action}>
    <input type="hidden" name="id" value={id ?? ''} /><input type="hidden" name="back" value={id ? `/challenges/${id}/edit` : '/challenges/new'} /><input type="hidden" name="domain" defaultValue={v('domain')} />
    <div className="card"><h2>1. The problem, in plain words</h2>
      <label htmlFor="title">Title</label><input id="title" name="title" required defaultValue={v('title')} placeholder="e.g. Reduce undetected pipeline leakage" />
      <label htmlFor="problem">Describe the problem and who is affected. Do not name a technology.</label>
      <textarea id="problem" name="problem" required defaultValue={v('problem')} style={{ minHeight: 120 }} />
      <div className="grid g4"><div><label htmlFor="baseline_metric">Baseline metric</label><input id="baseline_metric" name="baseline_metric" required defaultValue={v('baseline_metric')} placeholder="Non-revenue water" /></div>
        <div><label htmlFor="baseline_value">Baseline value</label><input id="baseline_value" name="baseline_value" type="number" step="any" required defaultValue={v('baseline_value')} /></div>
        <div><label htmlFor="baseline_unit">Unit</label><input id="baseline_unit" name="baseline_unit" defaultValue={v('baseline_unit')} placeholder="%" /></div>
        <div><label htmlFor="baseline_source">Source of the number</label><input id="baseline_source" name="baseline_source" defaultValue={v('baseline_source')} placeholder="SCADA audit 2025-26" /></div></div>
      <p className="muted">Baseline data is mandatory so results can be proven before and after.</p>
      <button type="button" className="btn sec" onClick={analyse} disabled={pending}>{pending ? 'Analysing…' : 'AI: analyse problem, suggest outcome and KPIs, check duplicates'}</button>
      <span className="muted"> AI only suggests. You review and edit everything below. The suggestion is logged.</span>
      {res && <div className="card cream" style={{ marginTop: '.8rem' }}>
        <b>Suggested domain:</b> {res.analysis.domainLabel}
        {res.analysis.warnings.map((w: string) => <p key={w} style={{ color: '#7a4a00', margin: '.4rem 0' }}>⚠ {w}</p>)}
        <p className="muted" style={{ margin: '.4rem 0' }}>Questions to answer: {res.analysis.questions.join(' · ')}</p>
        {res.duplicates.length ? <div><b>Possible duplicates in other challenges:</b>{res.duplicates.map((d: any) => <div key={d.id}><Link href={`/challenges/${d.id}`}>{d.title}</Link> <span className="badge b-amber">{Math.round(d.similarity * 100)}% similar</span></div>)}</div> : <p className="muted">No similar challenge found in the knowledge base.</p>}
      </div>}
    </div>
    <div className="card"><h2>2. Outcome and KPIs</h2>
      <label htmlFor="outcome">Desired outcome</label><textarea id="outcome" name="outcome" defaultValue={v('outcome')} style={{ minHeight: 60 }} />
      {[0, 1, 2].map(i => <div className="grid g4" key={i}>
        <div><label>KPI {i + 1}{i === 0 ? ' (required)' : ''}</label><input name={`kpi_name_${i}`} defaultValue={kpis[i]?.name ?? ''} /></div>
        <div><label>Unit</label><input name={`kpi_unit_${i}`} defaultValue={kpis[i]?.unit ?? ''} /></div>
        <div><label>Direction</label><select name={`kpi_dir_${i}`} defaultValue={kpis[i]?.direction ?? 'down'}><option value="down">Reduce to</option><option value="up">Increase to</option></select></div>
        <div><label>Target</label><input name={`kpi_target_${i}`} type="number" step="any" defaultValue={kpis[i]?.target ?? ''} /></div></div>)}
      <p className="muted">KPIs lock once the challenge is approved. The first KPI drives milestone verification.</p>
    </div>
    <div className="card"><h2>3. Budget, duration and risk</h2>
      <div className="grid g3"><div><label htmlFor="budget">Budget cap (₹)</label><input id="budget" name="budget" type="number" required defaultValue={v('budget')} /></div>
        <div><label htmlFor="duration_months">Duration (months)</label><input id="duration_months" name="duration_months" type="number" min={1} max={12} required defaultValue={v('duration_months', 3)} /></div>
        <div><label htmlFor="data_sensitivity">Data classification</label><select id="data_sensitivity" name="data_sensitivity" defaultValue={v('data_sensitivity', 'internal')}><option value="public">Public</option><option value="internal">Internal</option><option value="personal">Personal</option><option value="sensitive">Sensitive</option></select></div></div>
      <label className="chk"><input type="checkbox" name="citizen_facing" defaultChecked={!!v('citizen_facing', 0)} />The system faces citizens</label>
      <label className="chk"><input type="checkbox" name="critical_system" defaultChecked={!!v('critical_system', 0)} />It touches a critical system</label>
      <p className="muted">The risk tier (Small, Medium or Large) is assigned when you submit, from value, duration, data sensitivity, criticality and citizen exposure.</p>
    </div>
    <button className="btn">{id ? 'Save changes' : 'Save draft'}</button>
  </form>;
}
