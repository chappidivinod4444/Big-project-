import assert from 'node:assert/strict';
import test from 'node:test';
import { DatabaseSync } from 'node:sqlite';
import { Portfolio } from './portfolio.ts';

test('each department accepts its own work without needing the other', () => {
  const db = new DatabaseSync(':memory:');
  try {
    const p = new Portfolio(db);
    assert.equal(p.add('sales', 'Qualify opportunity', '').sourceId, null);
    assert.equal(p.add('engineering', 'Improve exports', '').sourceId, null);
    assert.equal(p.list().length, 2);
  } finally { db.close(); }
});

test('approved sales handoff creates one linked engineering task, even on repeat', () => {
  const db = new DatabaseSync(':memory:');
  try {
    const p = new Portfolio(db);
    const sales = p.add('sales', 'Customer asked for a CSV export', 'Keep the approval history.');
    const request = p.handoff(sales.id);
    assert.ok(request);
    assert.equal(request.sourceId, sales.id);
    assert.equal(request.department, 'engineering');
    assert.equal(p.handoff(sales.id)?.id, request.id);
    assert.equal(p.list().length, 2);
    assert.equal(p.handoff(request.id), undefined);
  } finally { db.close(); }
});
