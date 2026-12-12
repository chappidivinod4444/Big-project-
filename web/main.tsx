import React, { useEffect, useRef, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import type { Department, WorkItem } from '../src/portfolio.ts';
import type { EngineeringMode } from '../src/engineering-runner.ts';
import { engineeringWorkStatus, type EngineeringHistory, type EngineeringState } from './engineering-status.ts';
import './style.css';
import { AgentDesks } from './agent-desks.tsx';
import { RunActivity } from './run-activity.tsx';
import { FlowGraph } from './flow-graph.tsx';
import { simulationColumns, viewFromSearch, workspaceViewPath, type WorkspaceView as View } from './flow-model.ts';

type Run = { id: number; scenario: string; qa: string; events: { role: string; message: string }[] };
const linkWorkspace = document.documentElement.dataset.workspace === 'private-link';
const privateWorkspace = linkWorkspace || document.documentElement.dataset.workspace === 'private';
const navigation: { id: View; name: string; path: string }[] = [
  { id: 'overview', name: 'Overview', path: 'M3 3h6v6H3z M15 3h6v6h-6z M3 15h6v6H3z M15 15h6v6h-6z' },
  { id: 'desks', name: 'Agent desks', path: 'M4 6h16v9H4z M9 15v3 M15 15v3 M6 18h12' },
  { id: 'sales', name: 'Sales', path: 'm4 17 6-6 4 4 6-8 M14 7h6v6' },
  { id: 'engineering', name: 'Engineering', path: 'm8 6-6 6 6 6 M16 6l6 6-6 6 M14 4l-4 16' },
  { id: 'activity', name: 'Run activity', path: 'M4 5h6v5H4z M14 14h6v5h-6z M7 10v6h7 M14 5h6 M17 2v6' },
  { id: 'lab', name: 'Workflow lab', path: 'M9 3h6 M10 3v8l-5 7a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-7V3 M8 15h8' },
];
const scenarios = [
  ['handoff', 'Quota handoff'], ['warning', 'Quota warning'],
  ['uncertain', 'Unknown writer'], ['failed-test', 'Failed test'],
];

class ApiFailure extends Error {
  constructor(message: string, public readonly status: number) { super(message); }
}

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await fetch(path, init);
  if (!response.ok) {
    const payload = await response.json().catch(() => null);
    throw new ApiFailure(payload?.error ?? 'The workspace service did not respond as expected.', response.status);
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
    {selected && <FlowGraph key={selected.id} title="Simulated team flow"
      description="Select a role to see the saved simulation event. These are not live agents or real messages."
      columns={simulationColumns(selected.events, selected.qa)} />}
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

function EngineeringActions({ item, history, onRun, busy, requested }: {
  item: WorkItem; history: EngineeringHistory; onRun: (item: WorkItem, mode: EngineeringMode) => void; busy: boolean; requested: boolean;
}) {
  const status = engineeringWorkStatus(history, item.id, requested, privateWorkspace);
  const recent = status.run;
  const state = history.phase === 'ready' ? history.state : undefined;
  return <div className="engineering-actions">
    <div className="engineering-status" role="status">
      <div><strong>Work status</strong><span className={'badge status-badge status-' + status.tone}>{status.label}</span></div>
      <p>{status.hint}</p>
    </div>
    {state?.enabled && <div className="button-row">
      <button disabled={busy} onClick={() => onRun(item, 'verify')}>Run repository checks</button>
      <button disabled={busy || !state.canUseCodex} onClick={() => onRun(item, 'codex')}>Ask Codex for a Browser QA patch</button>
    </div>}
    {recent && <div className="run-evidence">
      <p>{recent.summary}{recent.commit ? ' Commit: ' + recent.commit.slice(0, 7) + '.' : ''}</p>
      {recent.patchReady && <a href={'/api/engineering/runs/' + recent.id + '/patch'}>Download patch for review</a>}
      {recent.workspaceRetained && <p>Isolated worktree retained. Confirm the prior process has stopped before retrying.</p>}
    </div>}
  </div>;
}

type IntakeState = {
  open: boolean;
  title: string;
  detail: string;
  saving: boolean;
  uncertain: boolean;
  reference?: string;
  error?: string;
  feedback?: string;
};

function emptyIntake(open = false): IntakeState {
  return { open, title: '', detail: '', saving: false, uncertain: false };
}

function DepartmentQueue({ department, items, onSave, openRunActivity, intake, editIntake, submitIntake }: {
  department: Department; items: WorkItem[]; onSave: (item: WorkItem) => void; openRunActivity: () => void;
  intake: IntakeState; editIntake: (change: Partial<IntakeState>) => void; submitIntake: () => Promise<boolean>;
}) {
  const [confirmId, setConfirmId] = useState<string>();
  const [handingOff, setHandingOff] = useState(false);
  const busy = handingOff || intake.saving;
  const [error, setError] = useState('');
  const [feedback, setFeedback] = useState('');
  const [query, setQuery] = useState('');
  const isSales = department === 'sales';
  const label = isSales ? 'Sales' : 'Engineering';
  const departmentItems = items.filter(item => item.department === department);
  const search = query.trim().toLowerCase();
  const rows = search ? departmentItems.filter(item =>
    item.title.toLowerCase().includes(search) || item.detail.toLowerCase().includes(search)) : departmentItems;
  const linked = new Set(items.map(item => item.sourceId).filter(Boolean));
  const [engineeringHistory, setEngineeringHistory] = useState<EngineeringHistory>({ phase: 'loading' });
  const engineering = engineeringHistory.phase === 'ready' ? engineeringHistory.state : undefined;
  const [runItem, setRunItem] = useState<string>();
  useEffect(() => {
    if (isSales) return;
    let active = true;
    api<EngineeringState>('/api/engineering/runs').then(state => { if (active) setEngineeringHistory({ phase: 'ready', state }); })
      .catch(() => { if (active) setEngineeringHistory({ phase: 'unavailable' }); });
    return () => { active = false; };
  }, [isSales]);

  async function runEngineering(item: WorkItem, mode: EngineeringMode) {
    setRunItem(item.id);
    setError('');
    try {
      await api('/api/items/' + encodeURIComponent(item.id) + '/engineering?mode=' + mode, { method: 'POST' });
    } catch (e) { setError(e instanceof Error ? e.message : 'The run request could not be confirmed.'); }
    try {
      const state = await api<EngineeringState>('/api/engineering/runs');
      setEngineeringHistory({ phase: 'ready', state });
    } catch {
      setEngineeringHistory({ phase: 'unavailable' });
    } finally { setRunItem(undefined); }
  }

  async function create(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setError(''); setFeedback('');
    if (await submitIntake()) setQuery('');
  }

  async function handoff(item: WorkItem) {
    if (busy) return;
    setHandingOff(true); setError(''); setFeedback(''); editIntake({ feedback: undefined });
    try {
      const receipt = await api<WorkItem>('/api/items/' + encodeURIComponent(item.id) + '/handoff', { method: 'POST' });
      if (receipt?.sourceId !== item.id || receipt.department !== 'engineering') throw new Error('Unexpected handoff response');
      onSave(receipt);
      setConfirmId(undefined);
      setFeedback('Linked Engineering request saved.');
    } catch (e) {
      setError(e instanceof ApiFailure && e.status >= 400 && e.status < 500
        ? e.message : 'The handoff could not be confirmed. You can retry this handoff without creating a duplicate.');
    } finally { setHandingOff(false); }
  }

  return <section className="panel queue" aria-label={label + ' queue'}>
    <div className="section-heading"><div><h2>{label} queue</h2><p className="muted" aria-live="polite">{search
      ? 'Showing ' + rows.length + ' of ' + departmentItems.length + ' items'
      : departmentItems.length + (departmentItems.length === 1 ? ' item' : ' items')}</p></div>
      <button className="primary" onClick={() => {
        setError(''); setFeedback('');
        editIntake({ ...emptyIntake(!intake.open), error: undefined, feedback: undefined, reference: undefined });
      }} aria-expanded={intake.open} disabled={busy || intake.uncertain}>
        {intake.open ? 'Close form' : '+ New work item'}
      </button></div>
    {error && <p className="error" role="alert">{error}</p>}
    {(feedback || intake.feedback) && <p className="success" role="status">{feedback || intake.feedback}</p>}
    {!isSales && engineering && <p className="muted">{!engineering.enabled
      ? (privateWorkspace ? 'Repository checks and Codex run only in the local workspace.' : 'Repository checks are off. Start the app with the Engineering runner enabled.')
      : !engineering.canUseCodex ? 'Repository checks are available. Configure a signed-in Codex CLI to request a patch.'
      : 'Codex proposals are limited to Browser QA and require review before use.'}</p>}
    {!isSales && <div className="engineering-archive">
      <div><strong>Looking for completed Browser QA tests?</strong>
        <p className="muted">Archived reports are separate from the status of these work items.</p></div>
      <button onClick={openRunActivity}>View archived QA reports</button>
    </div>}
    {intake.open && <form className="compose" onSubmit={create} aria-labelledby={department + '-intake-heading'}>
      <div className="compose-heading">
        <h3 id={department + '-intake-heading'}>New {label} work item</h3>
        <p className="muted">Saving adds this item to the {label} queue.</p>
      </div>
      {intake.error && <p className="error" role="alert">{intake.error}</p>}
      <div className="compose-field">
        <label htmlFor={department + '-intake-title'}>Title</label>
        <input id={department + '-intake-title'} name="title" autoFocus={!intake.uncertain && !intake.saving}
          required readOnly={intake.uncertain || intake.saving} value={intake.title}
          onChange={event => editIntake({ title: event.target.value })}
          maxLength={120} />
      </div>
      <div className="compose-field">
        <label htmlFor={department + '-intake-detail'}>Details</label>
        <textarea id={department + '-intake-detail'} name="detail" rows={3} readOnly={intake.uncertain || intake.saving}
          value={intake.detail} onChange={event => editIntake({ detail: event.target.value })}
          maxLength={2000} aria-describedby={department + '-intake-detail-hint'} />
        <small id={department + '-intake-detail-hint'} className="muted">Details are optional.</small>
      </div>
      <button className="primary" disabled={busy}>{intake.saving ? 'Saving…' : intake.uncertain ? 'Retry save' : 'Save work item'}</button>
    </form>}
    {departmentItems.length > 0 && <div className="queue-search" role="search" aria-label={label + ' work items'}>
      <label>Find work in {label}
        <input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search titles or details" />
      </label>
      {query && <button type="button" onClick={() => setQuery('')}>Clear search</button>}
    </div>}
    {rows.length ? <ul className="work-list">{rows.map(item => <li key={item.id}>
      <div className="work-row">
        <div><strong>{item.title}</strong>{item.detail && <p>{item.detail}</p>}</div>
        {item.sourceId ? <span className="badge">From Sales</span> :
          isSales ? linked.has(item.id) ? <span className="badge">Linked to Engineering</span> :
          <button onClick={() => setConfirmId(item.id)} disabled={busy}>Request Engineering</button> :
          <span className="badge">Engineering intake</span>}
      </div>
      {!isSales && <EngineeringActions item={item} history={engineeringHistory} onRun={runEngineering} busy={Boolean(runItem)} requested={runItem === item.id} />}
      {confirmId === item.id && <div className="confirm">
        <p>Copy this item’s title and details to Engineering? Check that they don’t contain sensitive customer information.</p>
        <div className="button-row">
          <button className="primary" disabled={busy} onClick={() => handoff(item)}>Approve handoff</button>
          <button disabled={busy} onClick={() => setConfirmId(undefined)}>Cancel</button>
        </div>
      </div>}
    </li>)}</ul> : search ? <div className="empty">
      <strong>No items match your search</strong><p>Try another word or clear the search to see the full queue.</p>
    </div> : <div className="empty"><strong>No work items yet</strong>
      <p>{isSales ? 'Add a lead-research task or a customer request. Sales does not depend on an Engineering project.' :
        'Add a task directly here, or accept a linked request from Sales.'}</p></div>}
  </section>;
}

function App() {
  const [view, setView] = useState(() => viewFromSearch(window.location.search));

  function openView(next: View) {
    if (next === view) return;
    window.history.pushState(null, '', workspaceViewPath(next));
    setView(next);
    window.scrollTo(0, 0);
  }

  useEffect(() => {
    const onPopState = () => setView(viewFromSearch(window.location.search));
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);
  const [items, setItems] = useState<WorkItem[]>([]);
  // Keep drafts and their pending request IDs in this tab across view changes, without local storage.
  const [intake, setIntake] = useState<Record<Department, IntakeState>>(() => ({
    sales: emptyIntake(), engineering: emptyIntake(),
  }));
  const activeSaves = useRef(new Set<Department>());
  const [loadError, setLoadError] = useState('');
  const [loading, setLoading] = useState(true);

  function recordSavedItem(item: WorkItem) {
    setItems(previous => [item, ...previous.filter(existing => existing.id !== item.id)]
      .sort((a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id)));
  }
  useEffect(() => {
    api<WorkItem[]>('/api/items').then(setItems).catch((e: Error) => setLoadError(e.message)).finally(() => setLoading(false));
  }, []);

  function editIntake(department: Department, change: Partial<IntakeState>) {
    setIntake(previous => ({ ...previous, [department]: { ...previous[department], ...change } }));
  }

  async function submitIntake(department: Department): Promise<boolean> {
    const draft = intake[department];
    if (!draft.open || activeSaves.current.has(department)) return false;
    const requestId = draft.reference ?? crypto.randomUUID();
    activeSaves.current.add(department);
    editIntake(department, { saving: true, reference: requestId, error: undefined, feedback: undefined });
    try {
      const receipt = await api<WorkItem>('/api/items/intake', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        signal: AbortSignal.timeout(15_000),
        body: JSON.stringify({ department, title: draft.title, detail: draft.detail, requestId }),
      });
      if (receipt?.id !== requestId || receipt.department !== department) throw new Error('Unexpected save response');
      recordSavedItem(receipt);
      editIntake(department, {
        ...emptyIntake(), reference: undefined,
        feedback: (department === 'sales' ? 'Sales' : 'Engineering') + ' work item saved.',
      });
      return true;
    } catch (e) {
      const rejected = e instanceof ApiFailure && e.status >= 400 && e.status < 500 && e.status !== 408;
      const uncertain = draft.uncertain || !rejected;
      const versionMismatch = e instanceof ApiFailure && (e.status === 404 || e.status === 405);
      const error = versionMismatch
        ? 'This page and the server are on different versions. After reloading, check the queue before entering the work again.'
        : uncertain
          ? 'This save could not be confirmed. Retry this draft to check the same save without adding a duplicate.'
          : e.message;
      editIntake(department, { saving: false, uncertain, reference: uncertain ? requestId : undefined, error });
      return false;
    } finally {
      activeSaves.current.delete(department);
    }
  }

  const title = { overview: 'Workspace overview', sales: 'Sales workspace', engineering: 'Engineering workspace', lab: 'Workflow lab', activity: 'Run activity', desks: 'Agent desks' }[view];
  const subtitle = {
    overview: 'Separate teams. A clear path from customer requests to product work.',
    sales: 'Run prospect research and customer work independently of the development queue.',
    engineering: 'Take work directly or receive an approved, linked request from Sales.',
    desks: 'See what each role has in its inbox, what it did last, and what it hands off.',
    activity: 'Review saved Browser QA evidence and approved team handoffs. This is not a live run monitor.',
    lab: 'Inspect example agent handoffs and release gates without using model credits.',
  }[view];

  return <div className="app">
    <aside className="sidebar">
      <div className="brand"><span className="brand-icon" aria-hidden="true">∴</span><div><strong>Agent Office</strong><small>{privateWorkspace ? 'PRIVATE WORKSPACE' : 'LOCAL WORKSPACE'}</small></div></div>
      <nav className="workspace-nav" aria-label="Workspace navigation"><span className="nav-label">WORKSPACE</span>{navigation.map(link =>
        <button key={link.id} aria-current={view === link.id ? 'page' : undefined} onClick={() => openView(link.id)}>
          <svg aria-hidden="true" className="nav-glyph" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round"><path d={link.path} /></svg>{link.name}</button>)}</nav>
      <div className="sidebar-footer"><span className="status-dot" /> {privateWorkspace ? 'Private pilot' : 'Local pilot'}</div>
      {linkWorkspace && <form action="/session/end" method="post"><button>Sign out</button></form>}
    </aside>
    <main id="main">
      <div className="topline"><span>WORKSPACE <span aria-hidden="true">/</span> {navigation.find(link => link.id === view)?.name.toUpperCase()}</span><span className="badge">PILOT</span></div>
      <header className="hero"><span className="eyebrow">AGENT OPERATIONS</span><h1>{title}</h1><p>{subtitle}</p></header>
      {navigation.map(({ id, name }) => {
          if ((id !== 'sales' && id !== 'engineering') || id === view) return null;
          const { saving, uncertain } = intake[id];
          if (!saving && !uncertain) return null;
          return <section key={id} className="engineering-archive save-reminder" aria-label={name + ' save'}>
            <div role="status"><strong>{name} {saving ? 'save in progress' : 'save needs confirmation'}</strong>
              <p>{saving ? 'You can keep using this workspace while the save runs.' : 'Return to the draft to retry safely without retyping it.'}</p></div>
            <button onClick={() => openView(id)}>Return to {name} save</button>
          </section>;
        })}
      {loadError && <p className="error" role="alert">{loadError}</p>}
      {loading && view !== 'lab' && view !== 'activity' && view !== 'desks' && <p role="status">Loading workspace…</p>}
      {!loading && !loadError && view === 'overview' && <>
        <div className="metrics">
          <section className="panel metric"><span>Sales work</span><strong>{items.filter(i => i.department === 'sales').length}</strong><button onClick={() => openView('sales')}>Open Sales <span aria-hidden="true">→</span></button></section>
          <section className="panel metric"><span>Engineering work</span><strong>{items.filter(i => i.department === 'engineering').length}</strong><button onClick={() => openView('engineering')}>Open Engineering <span aria-hidden="true">→</span></button></section>
          <section className="panel metric"><span>Approved handoffs</span><strong>{items.filter(i => i.sourceId).length}</strong><button onClick={() => openView('activity')}>Review handoffs and QA <span aria-hidden="true">→</span></button></section>
        </div>
        <section className="panel">
          <span className="eyebrow">GETTING STARTED</span>
          <h2>Find your next step</h2>
          <div className="steps"><div><span>01</span><strong>Capture work</strong><p>Open Sales for a customer request, or Engineering for a task that does not need Sales.</p></div>
            <div><span>02</span><strong>Approve a handoff</strong><p>In Sales, review the details and choose Request Engineering. This creates a linked item, not an agent run.</p></div>
            <div><span>03</span><strong>Find test evidence</strong><p>Open Run activity for archived QA reports and approved handoffs. Workflow lab runs simulations only.</p></div></div>
        </section>
      </>}
      {!loading && !loadError && (view === 'sales' || view === 'engineering') &&
        <DepartmentQueue key={view} department={view} items={items} onSave={recordSavedItem}
          intake={intake[view]} editIntake={change => editIntake(view, change)} submitIntake={() => submitIntake(view)}
          openRunActivity={() => openView('activity')} />}
      {view === 'lab' && <WorkflowLab />}
      {view === 'desks' && <AgentDesks items={items} loading={loading} loadError={loadError} open={openView} />}
      {view === 'activity' && <RunActivity items={items} loadError={loadError} />}
    </main>
  </div>;
}
createRoot(document.getElementById('root')!).render(<App />);
