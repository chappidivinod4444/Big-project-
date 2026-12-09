import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { canRelease, chooseBackup, simulate } from './workflow.ts';

test('quota warning never starts a backup', () => {
  assert.equal(chooseBackup('warning', false), 'stay');
  assert.equal(simulate('warning').backupStarted, false);
});

test('confirmed quota rejection switches only after the primary writer stops', () => {
  assert.equal(chooseBackup('quota-rejected', false), 'pause');
  assert.equal(chooseBackup('quota-rejected', true), 'switch');
  assert.equal(simulate('handoff').backupStarted, true);
});

test('unknown writer state pauses without handing off', () => {
  assert.equal(chooseBackup('unknown', false), 'pause');
  assert.equal(simulate('uncertain').backupStarted, false);
  assert.equal(simulate('uncertain').qa, 'pending');
});

test('release requires an actual passing gate and approval', () => {
  assert.equal(canRelease('failed', true), false);
  assert.equal(canRelease('pending', true), false);
  assert.equal(canRelease('passed', false), false);
  assert.equal(canRelease('passed', true), true);
  assert.equal(simulate('failed-test').releaseAllowed, false);
});
