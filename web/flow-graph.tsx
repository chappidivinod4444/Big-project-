import { useId, useState, type ReactNode } from 'react';
import type { FlowColumn, FlowStep, StepState } from './flow-model.ts';
import './flow-graph.css';

export const stateLabels: Record<StepState, string> = {
  observed: 'Recorded', passed: 'Passed', failed: 'Failed', blocked: 'Blocked', waiting: 'Awaiting approval', 'not-run': 'Not run',
};

export function FlowStatus({ state }: { state: StepState }) {
  return <span className={'flow-status flow-' + state}><i aria-hidden="true" />{stateLabels[state]}</span>;
}

export function FlowGraph({ title, description, columns, supplement }: {
  title: string;
  description: string;
  columns: readonly FlowColumn[];
  supplement?: ReactNode;
}) {
  const detailId = useId();
  const [selectedId, select] = useState<string>();
  const allSteps = columns.flatMap(column => column.steps);
  const step: FlowStep | undefined = allSteps.find(step => step.id === selectedId) ??
    allSteps.find(step => step.state === 'failed' || step.state === 'blocked') ?? allSteps[0];
  if (!step) return null;
  return <section className="panel flow-panel" aria-label={title}>
    <div className="flow-heading">
      <div><span className="eyebrow">VISUAL RUN RECORD</span><h2>{title}</h2><p className="muted">{description}</p></div>
      {supplement}
    </div>
    <div className="flow-viewport" role="region" aria-label="Run stages" tabIndex={0}>
      <ol className="flow-columns">{columns.map((column, i) =>
        <li className="flow-column" key={column.label + i}>
          <span className="flow-label">{column.label}</span>
          <ul className={column.steps.length > 1 ? 'flow-cards flow-cards-group' : 'flow-cards'}>
            {column.steps.map((node) => <li key={node.id}>
              <button type="button" className="flow-node" aria-pressed={step.id === node.id}
                aria-controls={detailId} onClick={() => select(node.id)}>
                <span className="flow-actor">{node.actor}</span>
                <strong>{node.title}</strong>
                <FlowStatus state={node.state} />
              </button>
            </li>)}
          </ul>
          {i + 1 < columns.length && <span className="flow-edge" aria-hidden="true">→</span>}
        </li>
      )}</ol>
    </div>
    <div className="flow-inspector" id={detailId} aria-live="polite">
      <div className="flow-inspector-header"><div><span className="flow-actor">{step.actor}</span><h3>{step.title}</h3></div>
        <FlowStatus state={step.state} /></div>
      <p>{step.description}</p>
      {step.durationMs !== undefined && <p className="flow-duration">Recorded browser step: {step.durationMs.toLocaleString('en')} ms</p>}
    </div>
  </section>;
}
