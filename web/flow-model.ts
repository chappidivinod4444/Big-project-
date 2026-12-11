export type StepState = 'observed' | 'passed' | 'failed' | 'blocked' | 'waiting' | 'not-run';
export type FlowStep = {
  id: string;
  actor: string;
  title: string;
  description: string;
  state: StepState;
  durationMs?: number;
};
export type FlowColumn = { label: string; steps: readonly FlowStep[] };

type Event = { role: string; message: string };
export function simulationColumns(events: readonly Event[], qa: string): FlowColumn[] {
  return events.map((event, index) => ({
    label: 'Step ' + String(index + 1).padStart(2, '0'),
    steps: [{
      id: 'event-' + index,
      actor: event.role,
      title: event.role === 'Release' ? 'Release decision' : event.role === 'QA' ? 'Check results' : 'Team event',
      state: event.role === 'Release'
        ? qa === 'passed' ? 'waiting' : 'blocked'
        : event.role === 'QA' ? qa === 'passed' ? 'passed' : 'failed' : 'observed',
      description: event.message,
    }],
  }));
}

type JourneyStep = { step: number; label: string; status: string; durationMs: number; reason?: string };
export function journeyColumns(steps: readonly JourneyStep[], planned: number, policyStopped: boolean): FlowColumn[] {
  const columns: FlowColumn[] = steps.map(step => {
    const blocked = step.status === 'failed' && policyStopped;
    return {
      label: 'Step ' + String(step.step).padStart(2, '0'),
      steps: [{
        id: 'step-' + step.step, actor: 'Browser QA', title: step.label,
        description: step.reason ?? 'The browser completed this step successfully.',
        state: step.status === 'passed' ? 'passed' : blocked ? 'blocked' : 'failed',
        durationMs: step.durationMs,
      }],
    };
  });
  if (steps.length < planned) {
    columns.push({
      label: 'Remaining',
      steps: [{
        id: 'remaining', actor: 'Browser QA', title: 'Journey stopped',
        state: 'not-run', description: (planned - steps.length) + ' remaining step(s) were not run.',
      }],
    });
  }
  return columns;
}

export type ArchiveOutcome = 'passed' | 'expected-failure' | 'expected-block';

export function archiveTimeline(columns: readonly FlowColumn[]) {
  const rows = columns.flatMap(column => column.steps.map(step => ({ group: column.label, step })));
  return {
    rows,
    stop: rows.find(row => row.step.state === 'failed' || row.step.state === 'blocked'),
  };
}

const workspaceViews = ['overview', 'sales', 'engineering', 'lab', 'activity', 'desks'] as const;
export type WorkspaceView = typeof workspaceViews[number];

export function viewFromSearch(search: string): WorkspaceView {
  const values = new URLSearchParams(search).getAll('view');
  return values.length === 1 ? workspaceViews.find(view => view === values[0]) ?? 'overview' : 'overview';
}

export function workspaceViewPath(view: WorkspaceView): string {
  return view === 'overview' ? '/' : '/?view=' + view;
}
