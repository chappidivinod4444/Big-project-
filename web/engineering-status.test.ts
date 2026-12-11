import assert from 'node:assert/strict';
import test from 'node:test';
import type { EngineeringRun } from '../src/engineering-runner.ts';
import { engineeringWorkStatus, type EngineeringHistory } from './engineering-status.ts';

const run = (overrides: Partial<EngineeringRun> = {}): EngineeringRun => ({
  id: 'run', itemId: 'work-item', mode: 'verify', status: 'passed',
  commit: null, exitCode: 0, summary: 'Recorded result.', patchReady: false,
  workspaceRetained: false, finishedAt: '2026-12-11T13:00:00Z', ...overrides,
});
const ready = (runs: EngineeringRun[], enabled = true): EngineeringHistory =>
  ({ phase: 'ready', state: { enabled, canUseCodex: enabled, runs } });
const status = (history: EngineeringHistory, options: { requested?: boolean; hosted?: boolean } = {}) =>
  engineeringWorkStatus(history, 'work-item', !!options.requested, !!options.hosted);

test('hosted intake is visibly saved, not started here and not completed', () => {
  const card = status(ready([], false), { hosted: true });
  assert.equal(card.label, 'Not started here');
  assert.match(card.hint, /cannot start or track local runs/);
  assert.equal(card.run, undefined);
});

test('missing or unavailable history is never described as a run result', () => {
  assert.equal(status({ phase: 'loading' }).label, 'Checking run history');
  assert.equal(status({ phase: 'unavailable' }).label, 'Run status unavailable');
  assert.equal(status(ready([run({ itemId: 'other' })])).label, 'No run recorded');
});

test('a request from this tab is not evidence of completion', () => {
  const card = status(ready([run()]), { requested: true });
  assert.equal(card.label, 'Run requested');
  assert.equal(card.run, undefined);
});

test('only the newest result belonging to the item sets the status', () => {
  const newer = run({ id: 'newer', status: 'failed' });
  const card = status(ready([run({ itemId: 'other' }), newer, run({ id: 'older' })]));
  assert.equal(card.label, 'Repository checks failed');
  assert.equal(card.run, newer);
  assert.match(status(ready([run()])).hint, /does not mark the work item complete/);
});

test('a blocked run and an unreviewed proposal stay distinct from passing checks', () => {
  const card = status(ready([run({ mode: 'codex', status: 'needs_review', patchReady: true })]));
  assert.equal(card.label, 'Proposal needs review');
  assert.match(card.hint, /not evidence that the proposed code passed tests/);
  assert.equal(status(ready([run({ mode: 'codex', status: 'blocked' })])).label, 'Codex run blocked');
});
