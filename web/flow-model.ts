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
