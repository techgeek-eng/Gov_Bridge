import { requireSession } from '@/lib/auth';
import { db } from '@/lib/db';
import { getSettings } from '@/lib/settings';
import { profileAction } from '@/lib/actions';
import { gate1Formal, gate2Status } from '@/lib/eligibility';
import { Flash } from '@/components/ui';

export default async function Profile({ searchParams }: { searchParams: any }) {
  const s = await requireSession();
  if (s.role !== 'startup') return <div className="flash err">Only startups have a profile.</div>;
  const st = db().prepare('SELECT * FROM startups WHERE id=?').get(s.startup_id) as any;
  const g1 = gate1Formal(st), g2 = gate2Status(st, getSettings());
  const v = (k: string) => st[k] ?? '';
  return <><Flash searchParams={searchParams} /><h1>Startup profile</h1>
    <div className="card cream"><b>Your eligibility today</b><div className="muted">Gate 1: {g1.checks.map(x => <span key={x.label} className="tag">{x.pass ? '✓' : '✗'} {x.label}</span>)}<br />Gate 2: {g2.checks.map(x => <span key={x.label} className="tag">{x.pass ? '✓' : '✗'} {x.label}</span>)}</div>
      <p className="muted">No turnover or prior-experience test applies. A validated pilot is your track record.</p></div>
    <form action={profileAction} className="card"><input type="hidden" name="back" value="/startup" />
      <div className="grid g2"><div><label>Name</label><input name="name" defaultValue={v('name')} required /></div><div><label>Website</label><input name="website" defaultValue={v('website')} /></div>
        <div><label>Registration number (CIN)</label><input name="registration_no" defaultValue={v('registration_no')} /></div><div><label>Incorporation date</label><input name="incorporated_on" type="date" defaultValue={v('incorporated_on')} /></div>
        <div><label>Recognition</label><select name="recognition" defaultValue={v('recognition')}><option value="DPIIT">DPIIT recognised</option><option value="Maharashtra">Maharashtra recognised</option><option value="Other state">Other state</option><option value="none">Not recognised</option></select></div>
        <div><label>Recognition number</label><input name="recognition_no" defaultValue={v('recognition_no')} /></div>
        <div><label>Domain</label><select name="domain" defaultValue={v('domain')}>{['water', 'health', 'transport', 'agriculture', 'waste', 'governance', 'education', 'energy'].map(d => <option key={d}>{d}</option>)}</select></div>
        <div><label>Stage</label><select name="stage" defaultValue={v('stage')}><option value="idea">Idea</option><option value="prototype">Prototype</option><option value="mvp">MVP</option><option value="revenue">Revenue</option></select></div>
        <div><label>Technology readiness level (1 to 9)</label><input name="tech_readiness" type="number" min={1} max={9} defaultValue={v('tech_readiness')} /></div></div>
      <label>What your solution does (used for AI matching)</label><textarea name="description" defaultValue={v('description')} />
      <label className="chk"><input type="checkbox" name="docs_complete" defaultChecked={!!st.docs_complete} />Mandatory documents uploaded (registration, recognition certificate, PAN)</label>
      <p className="muted">Recognition status is checked against the Startup India dataset in a later phase. In this prototype it is self-declared and reviewed by the department.</p>
      <button className="btn">Save profile</button></form></>;
}
