import { useCallback, useEffect, useState } from 'react';
import { JOB_TYPES, jobStatusLabel, nextJobStatuses, type Customer, type Doc, type Job, type JobType, type Session, type StaffMember } from '@limepos/shared';
import { api } from '../lib/api';
import { errText } from '../lib/errors';

const today = () => new Date().toISOString().slice(0, 10);
const fmtDay = (d: string) => new Date(d + 'T00:00:00').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short' });
type Filter = 'upcoming' | 'today' | 'done' | 'all';

export function Jobs({ me, draft, onDraftUsed }: { me: Session; draft: Doc | null; onDraftUsed: () => void }) {
  const mgr = me.role === 'owner' || me.role === 'manager';
  const [jobs, setJobs] = useState<Job[]>([]); const [state, setState] = useState<'loading' | 'ok' | 'failed'>('loading'); const [err, setErr] = useState('');
  const [filter, setFilter] = useState<Filter>('upcoming'); const [creating, setCreating] = useState(!!draft); const [staff, setStaff] = useState<StaffMember[]>([]); const [open, setOpen] = useState<Job | null>(null);
  const load = useCallback(() => api.jobs().then(j => { setJobs(j); setState('ok'); setErr(''); }).catch(e => { setErr(errText(e)); setState('failed'); }), []);
  useEffect(() => { load(); }, [load]);
  useEffect(() => { if (mgr) api.staff().then(s => setStaff(s.filter(x => !x.disabled && x.role !== 'kitchen'))).catch(() => setStaff([])); }, [mgr]);
  const shown = jobs.filter(j => filter === 'all' || (filter === 'done' ? j.status === 'done' || j.status === 'cancelled' : (j.status === 'scheduled' || j.status === 'in_progress') && (filter === 'today' ? j.scheduledFor <= today() : true)));
  const late = jobs.filter(j => (j.status === 'scheduled') && j.scheduledFor < today()).length;

  if (creating) return <div className="page"><NewJob draft={draft} staff={staff} onCancel={() => { setCreating(false); onDraftUsed(); }} onCreated={j => { setCreating(false); onDraftUsed(); load(); setOpen(j); }} /></div>;
  if (open) return <div className="page"><JobView key={open.id} job={open} mgr={mgr} staff={staff} me={me} onBack={() => { setOpen(null); load(); }} onChanged={setOpen} /></div>;
  return (
    <div className="page">
      <div className="row" style={{ flexWrap: 'wrap' }}><h2 className="display" style={{ margin: 0 }}>Deliveries &amp; installations</h2>{mgr && <button className="btn small" onClick={() => setCreating(true)}>New job</button>}</div>
      {!mgr && <p className="hint" style={{ margin: 0 }}>Showing jobs assigned to you.</p>}
      <div className="seg" role="group" aria-label="Filter jobs">{([['upcoming', 'Upcoming'], ['today', 'Due today'], ['done', 'Finished'], ['all', 'All']] as const).map(([k, l]) => <button key={k} className="pill" aria-pressed={filter === k} onClick={() => setFilter(k)}>{l}</button>)}</div>
      {late > 0 && <div className="msg err" role="status">{late} job{late > 1 ? 's are' : ' is'} past the scheduled date and not started.</div>}
      {err && <div className="msg err" role="alert">{err} <button className="pill" onClick={load}>Try again</button></div>}
      {state === 'loading' && <p className="hint" role="status">Loading…</p>}
      {state === 'ok' && !shown.length && <div className="empty">{filter === 'done' ? 'No finished jobs yet.' : mgr ? 'No jobs here. Open an invoice and choose "Schedule delivery / installation", or press New job.' : 'Nothing assigned to you right now.'}</div>}
      <div className="jobgrid">{shown.map(j => (
        <button key={j.id} className="card jobcard" aria-label={`Open ${j.number}`} onClick={() => setOpen(j)}>
          <span className="row"><b className="mono">{j.number}</b><span className={j.status === 'in_progress' ? 'incart' : j.status === 'scheduled' && j.scheduledFor < today() ? 'low' : 'hint'}>{jobStatusLabel(j.status, j.type)}</span></span>
          <b>{j.customerName}</b><span className="hint">{j.siteAddress}</span>
          <span>{fmtDay(j.scheduledFor)}{j.timeSlot ? ` · ${j.timeSlot}` : ''} · {JOB_TYPES.find(t => t.id === j.type)?.label}</span>
          <span className="hint">{j.assigneeName ? `Assigned to ${j.assigneeName}` : 'Not assigned'}</span>
        </button>))}</div>
    </div>
  );
}

function NewJob({ draft, staff, onCancel, onCreated }: { draft: Doc | null; staff: StaffMember[]; onCancel: () => void; onCreated: (j: Job) => void }) {
  const [customer, setCustomer] = useState<Customer | null>(null); const [cq, setCq] = useState(draft?.customerName ?? ''); const [found, setFound] = useState<Customer[]>([]);
  const [type, setType] = useState<JobType>('delivery'); const [address, setAddress] = useState(draft?.customerAddress ?? ''); const [date, setDate] = useState(today()); const [slot, setSlot] = useState(''); const [who, setWho] = useState(''); const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false); const [err, setErr] = useState('');
  useEffect(() => { if (draft) api.customers(draft.customerName).then(c => { const m = c.find(x => x.id === draft.customerId); if (m) { setCustomer(m); setAddress(a => a || m.address || ''); } }).catch(() => undefined); }, [draft]);
  useEffect(() => { if (customer) return; const t = setTimeout(() => api.customers(cq).then(setFound).catch(() => setFound([])), 200); return () => clearTimeout(t); }, [cq, customer]);
  async function go() {
    if (busy || !customer || !address.trim() || !date) return; setBusy(true); setErr('');
    try { onCreated(await api.createJob({ type, customerId: customer.id, invoiceId: draft?.id, siteAddress: address.trim(), scheduledFor: date, timeSlot: slot.trim() || undefined, assigneeUid: who || undefined, notes: notes.trim() || undefined })); } catch (e) { setErr(errText(e)); } finally { setBusy(false); }
  }
  return (
    <section className="card" aria-label="New job" style={{ display: 'grid', gap: 12 }}>
      <div className="row"><h2 className="display" style={{ margin: 0 }}>New delivery / installation</h2><button className="linkbtn" onClick={onCancel}>Cancel</button></div>
      {draft && <p className="msg note" style={{ margin: 0 }}>For invoice <b>{draft.number}</b>. The items on it are listed on the job automatically.</p>}
      {customer ? <div className="row card" style={{ padding: 10 }}><span><b>{customer.name}</b>{customer.phone && <span className="hint"> · {customer.phone}</span>}</span>{!draft && <button className="linkbtn" onClick={() => setCustomer(null)}>Change</button>}</div> : (
        <div className="lbl"><label htmlFor="jc">Customer</label><input id="jc" className="field" value={cq} onChange={e => setCq(e.target.value)} placeholder="Search customers" /><div className="chips" role="listbox" aria-label="Customers">{found.slice(0, 6).map(c => <button key={c.id} role="option" aria-selected={false} className="pill" onClick={() => { setCustomer(c); setAddress(a => a || c.address || ''); }}>{c.name}</button>)}</div></div>)}
      <div className="lbl" role="group" aria-label="Job type"><span>What is needed?</span><span className="seg">{JOB_TYPES.map(t => <button key={t.id} className="pill" aria-pressed={type === t.id} onClick={() => setType(t.id)}>{t.label}</button>)}</span></div>
      <div className="formgrid">
        <label className="lbl wide">Site address<input className="field" value={address} onChange={e => setAddress(e.target.value)} placeholder="Plot number, area, landmark" /></label>
        <label className="lbl">Date<input className="field" type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
        <label className="lbl">Time (optional)<input className="field" value={slot} onChange={e => setSlot(e.target.value)} placeholder="Morning, 2pm…" /></label>
        <label className="lbl">Assign to<select className="field" value={who} onChange={e => setWho(e.target.value)}><option value="">Not assigned yet</option>{staff.map(s => <option key={s.uid} value={s.uid}>{s.name} ({s.role})</option>)}</select></label>
        <label className="lbl wide">Notes<input className="field" value={notes} onChange={e => setNotes(e.target.value)} placeholder="Gate code, call before arriving…" /></label>
      </div>
      {err && <div className="msg err" role="alert">{err}</div>}
      <div><button className="btn" disabled={busy || !customer || !address.trim() || !date} onClick={go}>{busy ? 'Saving…' : 'Schedule job'}</button></div>
    </section>
  );
}

function JobView({ job, mgr, staff, me, onBack, onChanged }: { job: Job; mgr: boolean; staff: StaffMember[]; me: Session; onBack: () => void; onChanged: (j: Job) => void }) {
  const [err, setErr] = useState(''); const [busy, setBusy] = useState(false); const [note, setNote] = useState(''); const [recv, setRecv] = useState(''); const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(job.scheduledFor); const [who, setWho] = useState(job.assigneeUid ?? '');
  const next = nextJobStatuses(job.status).filter(s => mgr || s !== 'cancelled');
  const run = async (f: () => Promise<Job>) => { if (busy) return; setBusy(true); setErr(''); try { onChanged(await f()); setNote(''); setEditing(false); } catch (e) { setErr(errText(e)); } finally { setBusy(false); } };
  const verb = (s: string) => s === 'in_progress' ? (job.type === 'delivery' ? 'Start delivery' : job.type === 'installation' ? 'Start installation' : 'Start job') : s === 'done' ? 'Mark completed' : 'Cancel job';
  const maps = `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(job.siteAddress)}`;
  return (
    <section className="card" aria-label={job.number} style={{ display: 'grid', gap: 12 }}>
      <button className="linkbtn" style={{ justifySelf: 'start' }} onClick={onBack}>← All jobs</button>
      <div className="row" style={{ flexWrap: 'wrap' }}><div><h2 className="display" style={{ margin: 0 }}>{job.number} · {JOB_TYPES.find(t => t.id === job.type)?.label}</h2><span className="hint">{job.customerName}{job.invoiceNumber ? ` · invoice ${job.invoiceNumber}` : ''}</span></div><b style={{ fontSize: 18 }}>{jobStatusLabel(job.status, job.type)}</b></div>
      <div><b>{fmtDay(job.scheduledFor)}{job.timeSlot ? ` · ${job.timeSlot}` : ''}</b><br />{job.siteAddress} · <a href={maps} target="_blank" rel="noreferrer">Open in Maps</a>{job.customerPhone && <><br />Customer: <a href={`tel:${job.customerPhone}`}>{job.customerPhone}</a></>}<br /><span className="hint">{job.assigneeName ? `Assigned to ${job.assigneeName}` : 'Not assigned'}</span></div>
      {job.items.length > 0 && <div><b>Items</b><ul style={{ margin: '4px 0 0', paddingLeft: 20 }}>{job.items.map((i, k) => <li key={k}>{i}</li>)}</ul></div>}
      {job.notes && <p style={{ margin: 0 }}><b>Notes:</b> {job.notes}</p>}
      {job.status === 'done' && <p className="msg ok" style={{ margin: 0 }}>Completed {job.completedAt && new Date(job.completedAt).toLocaleString('en-GB')}{job.receivedBy ? ` · received by ${job.receivedBy}` : ''}</p>}
      {err && <div className="msg err" role="alert">{err}</div>}
      {next.length > 0 && <div className="card" style={{ display: 'grid', gap: 8 }}>
        {next.includes('done') && <label className="lbl">Received by (optional)<input className="field" value={recv} onChange={e => setRecv(e.target.value)} placeholder="Name of the person who received the goods" /></label>}
        <label className="lbl">Note (optional)<input className="field" value={note} onChange={e => setNote(e.target.value)} placeholder="Anything the office should know" /></label>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>{next.map(s => <button key={s} className={s === 'cancelled' ? 'btn ghost small' : 'btn small'} disabled={busy} onClick={() => { if (s === 'cancelled' && !confirm(`Cancel ${job.number}?`)) return; run(() => api.jobStatus(job.id, { status: s, note: note.trim() || undefined, receivedBy: s === 'done' ? recv.trim() || undefined : undefined })); }}>{verb(s)}</button>)}</div></div>}
      {mgr && next.length > 0 && (editing ? <div className="card formgrid"><label className="lbl">Date<input className="field" type="date" value={date} onChange={e => setDate(e.target.value)} /></label>
        <label className="lbl">Assign to<select className="field" value={who} onChange={e => setWho(e.target.value)}><option value="">Not assigned</option>{staff.map(s => <option key={s.uid} value={s.uid}>{s.name}</option>)}</select></label>
        <div className="wide row" style={{ justifyContent: 'flex-start' }}><button className="btn small" disabled={busy} onClick={() => run(() => api.editJob(job.id, { scheduledFor: date, assigneeUid: who || null }))}>Save changes</button><button className="btn ghost small" onClick={() => setEditing(false)}>Cancel</button></div></div>
        : <button className="btn ghost small" style={{ justifySelf: 'start' }} onClick={() => setEditing(true)}>Reschedule / reassign</button>)}
      <div><b>History</b>{job.history.map((h, i) => <div key={i} className="row line"><span>{h.status === 'created' ? 'Created' : h.status === 'edited' ? 'Changed' : jobStatusLabel(h.status, job.type)} · {h.byName}{h.note ? ` · ${h.note}` : ''}</span><span className="hint">{new Date(h.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</span></div>)}</div>
      <span className="hint">Signed in as {me.name}</span>
    </section>
  );
}
