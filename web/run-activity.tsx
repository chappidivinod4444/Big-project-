import { useState } from 'react';
import type { WorkItem } from '../src/portfolio.ts';
import { FlowGraph, FlowStatus } from './flow-graph.tsx';
import { archiveTimeline, journeyColumns, type ArchiveOutcome, type FlowColumn } from './flow-model.ts';
import './qa-archive.css';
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
    description: 'The archived crawl recorded this named view. HTTP ' + page.status +
      '; ' + (page.hasHeading ? 'heading found' : 'heading missing') + '; ' + page.issues.length + ' issue(s) recorded.',
  })),
}, {
  label: 'Result',
  steps: [{ id: 'report', actor: 'Browser QA', title: 'Report saved', state: 'observed',
    description: 'Four views were recorded with zero findings. This report is independent of the current queue or any later release.' }],
}];

const runs = [
  {
    id: 'agent-office', title: 'Agent Office smoke test', kind: 'Read-only UI crawl',
    result: '4 views · 0 findings', outcome: 'passed', summary: 'The crawler reported no findings on its four recorded views of Agent Office. This is a past UI check, not a test of the current deployment.', columns: officeColumns, report: crawl,
  },
  {
    id: 'save-note', title: 'Note survives a reload', kind: 'Healthy demo app',
    result: '7 of 7 steps passed', outcome: 'passed', summary: 'The sample app saved the note. The browser reloaded the page and confirmed the note was still visible.',
    columns: journeyColumns(healthy.steps, healthy.plannedSteps, false), report: healthy,
  },
  {
    id: 'persistence-regression', title: 'False save confirmation', kind: 'Intentional demo defect',
    result: 'Failed at step 7 as expected', outcome: 'expected-failure', summary: 'The demo intentionally lost the note on reload. Browser QA caught that the screen said “saved” but the note did not survive.',
    columns: journeyColumns(regression.steps, regression.plannedSteps, false), report: regression,
  },
  {
    id: 'unapproved-write', title: 'Unapproved write stopped', kind: 'Intentional policy check',
    result: 'Blocked at step 4 as expected', outcome: 'expected-block', summary: 'Browser QA stopped an unapproved write in the demo. The remaining steps did not run.',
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

const outcomeLabels: Record<ArchiveOutcome, string> = {
  passed: 'Passed', 'expected-failure': 'Expected failure', 'expected-block': 'Expected block',
};

function OutcomeBadge({ outcome }: { outcome: ArchiveOutcome }) {
  return <span className={'qa-outcome qa-outcome-' + outcome}>
    <span aria-hidden="true" />{outcomeLabels[outcome]}
  </span>;
}

function ArchivedReports() {
  const [selected, setSelected] = useState<string>(runs[0].id);
  const run = runs.find(row => row.id === selected) ?? runs[0];
  const runNumber = runs.indexOf(run) + 1;
  const { rows, stop } = archiveTimeline(run.columns);
  const isCrawl = run.id === 'agent-office';
  return <section className="qa-archive" aria-label="Browser QA archive">
    <div className="qa-index">
      <header className="qa-index-head">
        <div className="qa-index-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
            <path d="M8 3h8m-6 0v7l-5 8a2 2 0 0 0 2 3h10a2 2 0 0 0 2-3l-5-8V3M8 15h8" />
          </svg>
        </div>
        <div><h2>Browser QA archive</h2><p>{runs.length} reports <span aria-hidden="true">·</span> Dec 9, 2026</p></div>
      </header>
      <ol className="qa-report-list" aria-label="Choose a report">
        {runs.map((row, index) => <li key={row.id}>
          <button type="button" className="qa-report-choice" aria-pressed={row.id === run.id}
            aria-controls="qa-report-detail" onClick={() => setSelected(row.id)}>
            <div className="qa-choice-top"><span className="qa-index-number">{String(index + 1).padStart(2, '0')}</span>
              <OutcomeBadge outcome={row.outcome} /></div>
            <strong>{row.title}</strong>
            <span className="qa-choice-type">{row.kind}</span>
          </button>
        </li>)}
      </ol>
      <div className="qa-index-foot">
        <p>Saved reports only. Nothing runs when you open one.</p>
        <a href={qaSource} target="_blank" rel="noreferrer">Standalone Browser QA project
          <svg className="qa-external" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true"><path d="M6 4H3v9h9v-3M7 3h6v6m-6 0 6-6" /></svg>
        </a>
      </div>
    </div>

    <article id="qa-report-detail" className="qa-report-detail" aria-labelledby="qa-report-title">
      <header className="qa-report-head">
        <div className="qa-report-heading">
          <span className="qa-report-kicker">ARCHIVED REPORT {String(runNumber).padStart(2, '0')}</span>
          <h2 id="qa-report-title">{run.title}</h2>
          <p>{run.kind}</p>
        </div>
        <button type="button" className="qa-download" onClick={() => downloadEvidence(run)}>
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            <path d="M12 4v12m-5-5 5 5 5-5M5 20h14" />
          </svg>
          Download JSON
        </button>
      </header>
      <div className={'qa-summary qa-summary-' + run.outcome} aria-live="polite">
        <div className="qa-summary-label"><OutcomeBadge outcome={run.outcome} /><strong>{run.result}</strong></div>
        <p>{run.summary}</p>
      </div>
      <section className="qa-timeline" aria-label="Recorded browser steps">
        <div className="qa-timeline-head">
          <div><h3>{isCrawl ? 'Recorded checks' : 'Step-by-step results'}</h3>
            <p>Expand a row for recorded details.</p></div>
          {stop && <span className="qa-stop">Stopped at {stop.group}</span>}
        </div>
        <ol className="qa-timeline-list" key={run.id}>
          {rows.map(({ step, group }, index) => <li key={step.id} className={'qa-step qa-step-' + step.state}>
            <details open={step.id === stop?.step.id}>
              <summary>
                <span className="qa-step-number">{step.state === 'not-run' ? '—' : String(index + 1).padStart(2, '0')}</span>
                <span className="qa-step-title">{step.title}</span>
                <FlowStatus state={step.state} /><span className="qa-step-toggle" aria-hidden="true" />
              </summary>
              <div className="qa-step-detail">
                <p>{step.description}</p>
                {step.durationMs !== undefined && <span className="qa-duration">Recorded duration · {step.durationMs.toLocaleString('en')} ms</span>}
              </div>
            </details>
          </li>)}
        </ol>
      </section>
    </article>
  </section>;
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
