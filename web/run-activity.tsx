import { useState } from 'react';
import type { WorkItem } from '../src/portfolio.ts';
import { FlowGraph, FlowStatus } from './flow-graph.tsx';
import { journeyColumns, type FlowColumn, type StepState } from './flow-model.ts';
import crawl from './evidence/agent-office.json' with { type: 'json' };
import healthy from './evidence/healthy.json' with { type: 'json' };
import regression from './evidence/persistence-regression.json' with { type: 'json' };
import unapproved from './evidence/unapproved-write.json' with { type: 'json' };

const qaSource = 'https://github.com/chappidivinod4444/Big-project-/tree/c7eeb29a3137c53262a24fc8897fec3ec0d6c3c6/examples/browser-qa';
const officeColumns: FlowColumn[] = [{
  label: 'Start',
  steps: [{ id: 'overview', actor: 'Browser QA', title: 'Overview', state: 'passed',
    description: 'Opened the Agent Office overview. The page returned HTTP 200, displayed a heading, and recorded no issues.' }],
}, {
  label: 'Views checked',
  steps: crawl.pages.slice(1).map((page, i) => ({
    id: 'view-' + i, actor: 'Browser QA', title: page.view ?? 'Workspace view', state: page.issues.length ? 'failed' : 'passed',
    description: 'Opened the named workspace view in the read-only crawl. HTTP ' + page.status +
      '; ' + (page.hasHeading ? 'heading found' : 'heading missing') + '; ' + page.issues.length + ' issue(s) recorded.',
  })),
}, {
  label: 'Result',
  steps: [{ id: 'report', actor: 'Browser QA', title: 'Report saved', state: 'observed',
    description: 'The archived report covers four views with no findings. The three view cards are coverage, not concurrent agents.' }],
}];

const runs = [
  {
    id: 'agent-office', title: 'Agent Office smoke test', kind: 'Read-only UI crawl',
    result: '4 views · 0 findings', state: 'passed' as StepState, columns: officeColumns, report: crawl,
  },
  {
    id: 'save-note', title: 'Note survives a reload', kind: 'Healthy demo app',
    result: '7 of 7 steps passed', state: 'passed' as StepState,
    columns: journeyColumns(healthy.steps, healthy.plannedSteps, false), report: healthy,
  },
  {
    id: 'persistence-regression', title: 'False save confirmation', kind: 'Intentional demo defect',
    result: 'Failed at step 7 as expected', state: 'failed' as StepState,
    columns: journeyColumns(regression.steps, regression.plannedSteps, false), report: regression,
  },
  {
    id: 'unapproved-write', title: 'Unapproved write stopped', kind: 'Intentional policy check',
    result: 'Blocked at step 4 as expected', state: 'blocked' as StepState,
    columns: journeyColumns(unapproved.steps, unapproved.plannedSteps, true), report: unapproved,
  },
] as const;
export const browserQaRunCount = runs.length;

function downloadEvidence(run: typeof runs[number]) {
  const blob = new Blob([JSON.stringify(run.report, null, 2) + '\n'], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = 'browser-qa-' + run.id + '.json';
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ArchivedReports() {
  const [selected, setSelected] = useState<string>(runs[0].id);
  const run = runs.find(row => row.id === selected) ?? runs[0];
  return <>
    <section className="panel" aria-label="Completed Browser QA runs">
      <span className="eyebrow">COMPLETED EVIDENCE</span>
      <h2>Browser QA archive</h2>
      <p className="muted">Actual browser results from Dec 9, 2026. Viewing a report doesn’t start a new run.</p>
      <div className="flow-run-list" aria-label="Choose a report">
        {runs.map(row => <button key={row.id} className="flow-run-choice" aria-pressed={row.id === run.id}
          onClick={() => setSelected(row.id)}>
          <span className="flow-actor">{row.kind}</span><strong>{row.title}</strong>
          <span className="muted">{row.result}</span>
        </button>)}
      </div>
      <div className="flow-actions">
        <button onClick={() => downloadEvidence(run)}>Download selected report (JSON)</button>
        <a href={qaSource} target="_blank" rel="noreferrer">Open the standalone Browser QA project</a>
      </div>
    </section>
    <FlowGraph key={run.id} title={run.title} description={run.kind + ' · ' + run.result}
      columns={run.columns} supplement={<FlowStatus state={run.state} />} />
  </>;
}

function Handoffs({ items }: { items: readonly WorkItem[] }) {
  const [value, setValue] = useState('');
  const index = new Map(items.map(item => [item.id, item]));
  const linked = items.filter(item => item.department === 'engineering' && item.sourceId && index.get(item.sourceId)?.department === 'sales');
  const active = linked.find(item => item.id === value) ?? linked[0];
  const source = active?.sourceId ? index.get(active.sourceId) : undefined;
  if (!source || !active) return <section className="panel" aria-label="Saved team handoffs">
    <h2>Saved team handoffs</h2><p className="muted">No approved Sales-to-Engineering handoffs yet. Approve one in Sales to see the link here.</p>
  </section>;
  return <>
    {linked.length > 1 && <section className="panel flow-handoff-picker">
      <label>Saved team handoff <select value={active.id} onChange={event => setValue(event.target.value)}>
        {linked.map(item => <option key={item.id} value={item.id}>{item.title}</option>)}
      </select></label>
    </section>}
    <FlowGraph key={active.id} title="Saved Sales-to-Engineering handoff"
      description="Real queue records. This shows the approved transfer, not an AI chat or a running task."
      columns={[
        { label: 'Intake', steps: [{ id: source.id, actor: 'Sales', title: source.title, state: 'observed',
          description: 'Request recorded on ' + new Date(source.createdAt).toLocaleString() + '.' }] },
        { label: 'Approval', steps: [{ id: 'approval', actor: 'Human approval', title: 'Handoff approved', state: 'observed',
          description: 'The saved Engineering item links to this Sales request. Repeating the handoff does not create a duplicate.' }] },
        { label: 'Delivery', steps: [{ id: active.id, actor: 'Engineering', title: active.title, state: 'observed',
          description: 'Copied into the Engineering queue on ' + new Date(active.createdAt).toLocaleString() + '. Execution is not implied.' }] },
      ]} />
  </>;
}

export function RunActivity({ items, loadError }: { items: readonly WorkItem[]; loadError: string }) {
  return <>
    <ArchivedReports />
    {loadError ? <section className="panel" aria-label="Saved team handoffs">
      <h2>Saved team handoffs</h2><p className="muted">The current queue could not be loaded. Archived Browser QA reports are still available.</p>
    </section> : <Handoffs items={items} />}
  </>;
}
