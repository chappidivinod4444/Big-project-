import React, { useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import type { Department, WorkItem } from '../src/portfolio.ts';
import './style.css';

type View = 'overview' | Department | 'lab';
type Run = { id: number; scenario: string; qa: string; events: { role: string; message: string }[] };
const navigation: { id: View; name: string; path: string }[] = [
  { id: 'overview', name: 'Overview', path: 'M3 3h6v6H3z M15 3h6v6h-6z M3 15h6v6H3z M15 15h6v6h-6z' },
  { id: 'sales', name: 'Sales', path: 'm4 17 6-6 4 4 6-8 M14 7h6v6' },
  { id: 'engineering', name: 'Engineering', path: 'm8 6-6 6 6 6 M16 6l6 6-6 6 M14 4l-4 16' },
  { id: 'lab', name: 'Workflow lab', path: 'M9 3h6 M10 3v8l-5 7a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-7V3 M8 15h8' },
];
const scenarios = [
  ['handoff', 'Quota handoff'], ['warning', 'Quota warning'],
  ['uncertain', 'Unknown writer'], ['failed-test', 'Failed test'],
];

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new Error(payload?.error ?? 'The local service did not respond as expected.');
  }
  return await response.json() as T;
}

function WorkflowLab() {
  const [runs, setRuns] = useState<Run[]>([]);
  const [selected, setSelected] = useState<Run>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    api<Run[]>('/api/runs').then(rows => {
      if (active) { setRuns(rows); setSelected(rows[0]); }
    }).catch((e: Error) => { if (active) setError(e.message); });
    return () => { active = false; };
  }, []);

  async function run(scenario: string) {
    setBusy(true);
    setError('');
    try {
      const result = await api<Run>('/api/demo?scenario=' + scenario, { method: 'POST' });
      setRuns(previous => [result, ...previous].slice(0, 10));
      setSelected(result);
    } catch (e) { setError(e instanceof Error ? e.message : 'Simulation failed.'); }
    finally { setBusy(false); }
  }

  return <>
    <div className="notice"><span className="eyebrow">SIMULATION</span>
      These runs do not call models, contact anyone, or deploy software.</div>
    <section className="panel">
      <h2>Run a scenario</h2>
      <div className="button-row">{scenarios.map(([key, label]) =>
        <button key={key} disabled={busy} onClick={() => run(key)}>{label}</button>)}</div>
    </section>
    {error && <p className="error" role="alert">{error}</p>}
    <div className="two-col">
      <section className="panel" aria-label="Run timeline">
        <h2>{selected ? 'Run #' + selected.id : 'Run timeline'}</h2>
        {selected ? <ol className="timeline">{selected.events.map(({ role, message }, index) =>
          <li key={index}><strong>{role}</strong><span>{message}</span></li>)}</ol>
          : <p className="muted">Select a scenario to see the team timeline.</p>}
      </section>
      <section className="panel" aria-label="Recent runs">
        <h2>Recent runs</h2>
        {runs.length ? runs.map(r => <button key={r.id} className="history"
          aria-pressed={r.id === selected?.id} onClick={() => setSelected(r)}>
          <span>#{r.id} {scenarios.find(([key]) => key === r.scenario)?.[1] ?? r.scenario}</span>
          <span className="badge">QA {r.qa}</span>
        </button>) : <p className="muted">No runs yet.</p>}
      </section>
    </div>
  </>;
}

function DepartmentQueue({ department, items, refresh }: { department: Department; items: WorkItem[]; refresh: () => Promise<void> }) {
  const [creating, setCreating] = useState(false);
  const [confirmId, setConfirmId] = useState<string>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const isSales = department === 'sales';
  const label = isSales ? 'Sales' : 'Engineering';
  const rows = items.filter(item => item.department === department);
  const linked = new Set(items.map(item => item.sourceId).filter(Boolean));

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true); setError(''); setFeedback('');
    try {
      await api('/api/items', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ department, title: form.get('title'), detail: form.get('detail') }),
      });
      setCreating(false);
      await refresh();
      setFeedback(label + ' work item saved.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not save the item.'); }
    finally { setBusy(false); }
  }

  async function handoff(item: WorkItem) {
    setBusy(true); setError(''); setFeedback('');
    try {
      await api('/api/items/' + encodeURIComponent(item.id) + '/handoff', { method: 'POST' });
      setConfirmId(undefined);
      await refresh();
      setFeedback('Linked Engineering request created.');
    } catch (e) { setError(e instanceof Error ? e.message : 'Could not create the handoff.'); }
    finally { setBusy(false); }
  }

  return <section className="panel queue" aria-label={label + ' queue'}>
    <div className="section-heading"><div><h2>{label} queue</h2><p className="muted">{rows.length} {rows.length === 1 ? 'item' : 'items'}</p></div>
      <button className="primary" onClick={() => setCreating(!creating)} aria-expanded={creating}>
        {creating ? 'Close form' : '+ New work item'}
      </button></div>
    {error && <p className="error" role="alert">{error}</p>}
    {feedback && <p className="success" role="status">{feedback}</p>}
    {creating && <form className="compose" onSubmit={create}>
      <label>Title<input name="title" autoFocus required maxLength={120} placeholder={isSales ? 'Qualify a new opportunity' : 'Improve CSV exports'} /></label>
      <label>Details<textarea name="detail" rows={3} maxLength={2000} placeholder="Add the context this team needs." /></label>
      <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save work item'}</button>
    </form>}
    {rows.length ? <ul className="work-list">{rows.map(item => <li key={item.id}>
      <div className="work-row">
        <div><strong>{item.title}</strong>{item.detail && <p>{item.detail}</p>}</div>
        {item.sourceId ? <span className="badge">From Sales</span> :
          isSales ? linked.has(item.id) ? <span className="badge">Linked to Engineering</span> :
          <button onClick={() => setConfirmId(item.id)} disabled={busy}>Request Engineering</button> :
          <span className="badge">Engineering intake</span>}
      </div>
      {confirmId === item.id && <div className="confirm">
        <p>Copy this item’s title and details to Engineering? Check that they don’t contain sensitive customer information.</p>
        <div className="button-row">
          <button className="primary" disabled={busy} onClick={() => handoff(item)}>Approve handoff</button>
          <button disabled={busy} onClick={() => setConfirmId(undefined)}>Cancel</button>
        </div>
      </div>}
    </li>)}</ul> : <div className="empty"><strong>No work items yet</strong>
      <p>{isSales ? 'Add a lead-research task or a customer request. Sales does not depend on an Engineering project.' :
        'Add a task directly here, or accept a linked request from Sales.'}</p></div>}
  </section>;
}

function App() {
  const [view, setView] = useState<View>('overview');
  const [items, setItems] = useState<WorkItem[]>([]);
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);

  async function refresh() {
    setItems(await api<WorkItem[]>('/api/items'));
  }
  useEffect(() => {
    refresh().catch((e: Error) => setLoadError(e.message)).finally(() => setLoading(false));
  }, []);

  const title = { overview: 'Workspace overview', sales: 'Sales workspace', engineering: 'Engineering workspace', lab: 'Workflow lab' }[view];
  const subtitle = {
    overview: 'Separate teams. A clear path from customer requests to product work.',
    sales: 'Run prospect research and customer work independently of the development queue.',
    engineering: 'Take work directly or receive an approved, linked request from Sales.',
    lab: 'Inspect example agent handoffs and release gates without using model credits.',
  }[view];

  return <div className="app">
    <aside className="sidebar">
      <div className="brand"><span className="brand-icon" aria-hidden="true">∴</span><div><strong>Agent Office</strong><small>LOCAL WORKSPACE</small></div></div>
      <nav aria-label="Workspace navigation"><span className="nav-label">WORKSPACE</span>{navigation.map(link =>
        <button key={link.id} aria-current={view === link.id ? 'page' : undefined} onClick={() => setView(link.id)}>
          <svg aria-hidden="true" className="nav-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={link.path} /></svg>{link.name}</button>)}</nav>
      <div className="sidebar-footer"><span className="status-dot" /> Local pilot</div>
    </aside>
    <main id="main">
      <div className="topline"><span>WORKSPACE <span aria-hidden="true">/</span> {navigation.find(link => link.id === view)?.name.toUpperCase()}</span><span className="badge">PILOT</span></div>
      <header className="hero"><span className="eyebrow">AGENT OPERATIONS</span><h1>{title}</h1><p>{subtitle}</p></header>
      {loadError && <p className="error" role="alert">{loadError}</p>}
      {loading && view !== 'lab' && <p role="status">Loading workspace…</p>}
      {!loading && !loadError && view === 'overview' && <>
        <div className="metrics">
          <section className="panel metric"><span>Sales work</span><strong>{items.filter(i => i.department === 'sales').length}</strong><button onClick={() => setView('sales')}>Open Sales <span aria-hidden="true">→</span></button></section>
          <section className="panel metric"><span>Engineering work</span><strong>{items.filter(i => i.department === 'engineering').length}</strong><button onClick={() => setView('engineering')}>Open Engineering <span aria-hidden="true">→</span></button></section>
          <section className="panel metric"><span>Approved handoffs</span><strong>{items.filter(i => i.sourceId).length}</strong><p className="muted">Sales requests linked to Engineering</p></section>
        </div>
        <section className="panel">
          <h2>How work moves</h2>
          <div className="steps"><div><span>01</span><strong>Work independently</strong><p>Each team maintains its own intake queue.</p></div>
          <div><span>02</span><strong>Approve a handoff</strong><p>Sales requests Engineering only when product work is needed.</p></div>
          <div><span>03</span><strong>Track the link</strong><p>The Engineering task retains a reference to the originating request.</p></div></div>
        </section>
      </>}
      {!loading && !loadError && (view === 'sales' || view === 'engineering') &&
        <DepartmentQueue key={view} department={view} items={items} refresh={refresh} />}
      {view === 'lab' && <WorkflowLab />}
    </main>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App />);
