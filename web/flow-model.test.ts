import assert from 'node:assert/strict';
import test from 'node:test';
import { simulate } from '../src/workflow.ts';
import { journeyColumns, simulationColumns } from './flow-model.ts';

test('maps recorded workflow events, keeping the human release gate and blocked results', () => {
  for (const scenario of ['handoff', 'uncertain', 'failed-test'] as const) {
    const run = simulate(scenario);
    const flow = simulationColumns(run.events, run.qa).flatMap(column => column.steps);
    assert.deepEqual(flow.map(step => step.actor), run.events.map(event => event.role));
    assert.equal(flow.at(-1)?.state, scenario === 'handoff' ? 'waiting' : 'blocked');
    if (scenario === 'failed-test') assert.equal(flow.find(step => step.actor === 'QA')?.state, 'failed');
  }
});

test('separates policy blocks, regression failures, and steps not run', () => {
  const recorded = [
    { step: 1, label: 'Open /', status: 'passed', durationMs: 10 },
    { step: 2, label: 'Save', status: 'failed', reason: 'Stopped.', durationMs: 5 },
  ];
  assert.deepEqual(journeyColumns(recorded, 4, true).flatMap(column => column.steps.map(step => step.state)),
    ['passed', 'blocked', 'not-run']);
  const failed = journeyColumns(recorded, 2, false);
  assert.equal(failed[1].steps[0].state, 'failed');
  assert.equal(failed[1].steps[0].description, 'Stopped.');
});
